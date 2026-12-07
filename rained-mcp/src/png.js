/**
 * Pure-Node PNG codec (zero external dependencies, uses node:zlib).
 * Supports 8-bit Grayscale (colorType 0), RGB (colorType 2), and RGBA (colorType 6)
 * encoding & decoding with all 5 standard PNG scanline filters.
 */
import zlib from 'node:zlib';

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

export function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Decodes an 8-bit Grayscale (0), RGB (2), Grayscale+Alpha (4), or RGBA (6) PNG Buffer.
 * Also expands indexed PNG (colorType 3, 8-bit) when PLTE is present.
 * Returns { width, height, bitDepth, colorType, channels, data: Uint8Array }.
 */
export function decodePng(buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
  if (buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error('Invalid PNG signature');
  }

  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let plte = null;
  const idatChunks = [];

  while (pos + 12 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const dataStart = pos + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > buf.length) break;

    if (type === 'IHDR') {
      width = buf.readUInt32BE(dataStart);
      height = buf.readUInt32BE(dataStart + 4);
      bitDepth = buf[dataStart + 8];
      colorType = buf[dataStart + 9];
      interlace = buf[dataStart + 12];
    } else if (type === 'PLTE') {
      plte = buf.subarray(dataStart, dataEnd);
    } else if (type === 'IDAT') {
      idatChunks.push(buf.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    pos = dataEnd + 4;
  }

  if (width <= 0 || height <= 0) throw new Error('PNG missing valid IHDR');
  if (interlace !== 0) throw new Error('Interlaced PNG is not supported');
  if (bitDepth !== 8) throw new Error(`Unsupported PNG bit depth: ${bitDepth}`);

  const srcChannels = colorType === 0 ? 1
    : colorType === 2 ? 3
    : colorType === 3 ? 1
    : colorType === 4 ? 2
    : colorType === 6 ? 4
    : 0;
  if (!srcChannels) throw new Error(`Unsupported PNG colorType: ${colorType}`);

  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * srcChannels;
  const unpacked = new Uint8Array(width * height * srcChannels);

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const rowIn = y * (stride + 1) + 1;
    const rowOut = y * stride;

    for (let x = 0; x < stride; x++) {
      const a = x >= srcChannels ? unpacked[rowOut + x - srcChannels] : 0;
      const b = y > 0 ? unpacked[rowOut - stride + x] : 0;
      const c = (x >= srcChannels && y > 0) ? unpacked[rowOut - stride + x - srcChannels] : 0;
      let v = raw[rowIn + x];
      if (filter === 1) v = (v + a) & 0xff;
      else if (filter === 2) v = (v + b) & 0xff;
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) v = (v + paethPredictor(a, b, c)) & 0xff;
      unpacked[rowOut + x] = v;
    }
  }

  if (colorType === 3) {
    if (!plte) throw new Error('Indexed PNG missing PLTE chunk');
    const rgb = new Uint8Array(width * height * 3);
    for (let i = 0; i < width * height; i++) {
      const idx = unpacked[i] * 3;
      rgb[i * 3] = plte[idx] ?? 0;
      rgb[i * 3 + 1] = plte[idx + 1] ?? 0;
      rgb[i * 3 + 2] = plte[idx + 2] ?? 0;
    }
    return { width, height, bitDepth: 8, colorType: 2, channels: 3, data: rgb };
  }

  return { width, height, bitDepth, colorType, channels: srcChannels, data: unpacked };
}

/**
 * Encodes an 8-bit PNG Buffer from raw packed pixel bytes.
 * channels: 1 = Grayscale, 3 = RGB, 4 = RGBA.
 */
export function encodePng(width, height, channels, data) {
  const colorType = channels === 1 ? 0 : channels === 3 ? 2 : channels === 4 ? 6 : -1;
  if (colorType === -1) throw new Error(`Unsupported channel count: ${channels}`);

  const stride = width * channels;
  const rowLen = stride + 1;
  const raw = Buffer.allocUnsafe(rowLen * height);
  const srcBuf = Buffer.isBuffer(data) ? data : Buffer.from(data.buffer, data.byteOffset, data.byteLength);

  for (let y = 0; y < height; y++) {
    const dst = y * rowLen;
    raw[dst] = 0; // filter None
    srcBuf.copy(raw, dst + 1, y * stride, (y + 1) * stride);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idatData = zlib.deflateSync(raw, { level: 6 });

  return Buffer.concat([
    PNG_SIG,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idatData),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Generates an 8-bit grayscale lightmap PNG for a level of (levelWidth, levelHeight) cells.
 * Rained/Drizzle lightmap size = (levelWidth * 20 + 300) x (levelHeight * 20 + 300),
 * filled with fillValue (0 = shadow, 255 = sunlit) and magic black (0) corner pixels at (0,0) and (W-1, H-1).
 */
export function createDefaultLightMapPng(levelWidth, levelHeight, fillValue = 255) {
  const width = levelWidth * 20 + 300;
  const height = levelHeight * 20 + 300;
  return encodeGrayscalePng(width, height, fillValue, true);
}

/**
 * Encodes an 8-bit grayscale PNG filled with fillValue (0..255).
 * When addMagicBlackCorners is true, sets (0,0) and (width-1, height-1) to 0.
 */
export function encodeGrayscalePng(width, height, fillValue = 255, addMagicBlackCorners = true) {
  const pixels = new Uint8Array(width * height);
  pixels.fill(Math.max(0, Math.min(255, Math.round(fillValue))));
  if (addMagicBlackCorners && width > 0 && height > 0) {
    pixels[0] = 0;
    pixels[width * height - 1] = 0;
  }
  return encodePng(width, height, 1, pixels);
}

/**
 * Reads PNG header metadata from a Buffer.
 */
export function readPngHeader(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24 || !buf.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error('Invalid PNG signature');
  }
  const chunkType = buf.subarray(12, 16).toString('ascii');
  if (chunkType !== 'IHDR') {
    throw new Error(`Expected IHDR chunk, got ${chunkType}`);
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bitDepth: buf[24],
    colorType: buf[25],
    compression: buf[26],
    filter: buf[27],
    interlace: buf[28],
    byteLength: buf.length,
  };
}
