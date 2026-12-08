/**
 * Rain World Creature SFX Studio Engine (`sfxManager.ts`).
 *
 * - Pure-Node organic bio-acoustic WAV synthesizer (Mono 1ch, 16-bit PCM, 44100 Hz):
 *   2nd-order digital biquad filters (LPF/HPF/BPF), glottal vocal-tract formants,
 *   pitch-swept sub-harmonics, inharmonic bone/chitin modal clacks, soft saturation,
 *   click-free 5ms/12ms fades, and -1.5 dBFS peak normalization.
 * - Strict WAV (`RIFF....WAVE`) & OGG (`OggS`) magic validation + duration extraction.
 * - Binary-verified Rain World v1.11.8 `mod/modify/soundeffects/sounds.txt` `[ADD]` generator.
 * - Non-destructive SFX sync into `workspace-mods/<modId>/mod/{soundeffects,modify/soundeffects}`.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  API_ROUTES,
  SFX_EVENT_SLOTS,
  SFX_SLOT_META,
  createDefaultSfxConfig,
} from '../../shared/constants.js';
import { sanitizeCSharpIdentifier } from '../../shared/schema.js';
import type {
  CreatureProject,
  CreatureSfxConfig,
  SfxEventSlot,
  SfxSynthPreset,
  SfxSynthRequest,
  SfxSynthResponse,
  SfxUploadRequest,
} from '../../shared/types.js';
import type { StudioPaths } from './env.js';
import type { ProjectStore } from './projectStore.js';
import { HttpError, assertPathInsideRoot, assertSafeProjectId } from './security.js';

export const SFX_SAMPLE_RATE = 44100;
const SAFE_SFX_FILENAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,115}\.(wav|ogg)$/i;
const SLOT_SUFFIX: Record<SfxEventSlot, string> = {
  idleVoice: 'Voice',
  hiss: 'Hiss',
  lunge: 'Lunge',
  bite: 'Bite',
  step: 'Step',
  hurt: 'Hurt',
  death: 'Death',
};

// ============================================================================
// Deterministic PRNG & 2nd-Order Digital Biquad Filters
// ============================================================================

function createRng(seed: number): () => number {
  let state = (seed >>> 0) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type BiquadType = 'lowpass' | 'highpass' | 'bandpass';

class BiquadFilter {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  constructor(type: BiquadType, freqHz: number, q: number, sampleRate = SFX_SAMPLE_RATE) {
    this.setParams(type, freqHz, q, sampleRate);
  }

  setParams(type: BiquadType, freqHz: number, q: number, sampleRate = SFX_SAMPLE_RATE): void {
    const f = Math.max(20, Math.min(sampleRate * 0.45, freqHz));
    const safeQ = Math.max(0.25, Math.min(24, q));
    const w0 = (2 * Math.PI * f) / sampleRate;
    const cosW0 = Math.cos(w0);
    const sinW0 = Math.sin(w0);
    const alpha = sinW0 / (2 * safeQ);

    let b0 = 1;
    let b1 = 0;
    let b2 = 0;
    const a0 = 1 + alpha;
    const a1 = -2 * cosW0;
    const a2 = 1 - alpha;

    if (type === 'lowpass') {
      b0 = (1 - cosW0) * 0.5;
      b1 = 1 - cosW0;
      b2 = (1 - cosW0) * 0.5;
    } else if (type === 'highpass') {
      b0 = (1 + cosW0) * 0.5;
      b1 = -(1 + cosW0);
      b2 = (1 + cosW0) * 0.5;
    } else {
      // Constant-skirt bandpass with normalized peak gain
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
    }

    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = a1 / a0;
    this.a2 = a2 / a0;
  }

  process(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

function expLerp(a: number, b: number, t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return a * Math.pow(b / Math.max(1, a), c);
}

/** Asymmetric glottal pulse (richer biological harmonics than pure sine). */
function glottalWave(phase: number): number {
  const p = phase - Math.floor(phase);
  // Rosenberg-inspired vocal-fold pulse + sub harmonic warmth
  const pulse = p < 0.42 ? Math.sin((p / 0.42) * Math.PI) : -0.35 * Math.sin(((p - 0.42) / 0.58) * Math.PI);
  return pulse + 0.28 * Math.sin(2 * Math.PI * p) + 0.14 * Math.sin(4 * Math.PI * p);
}

/** Adds an inharmonic hollow bone/chitin clack impulse into `buf` at `startSec`. */
function addBoneClick(
  buf: Float32Array,
  startSec: number,
  baseFreq: number,
  amp: number,
  decaySec: number,
  rng: () => number,
): void {
  const startIdx = Math.max(0, Math.floor(startSec * SFX_SAMPLE_RATE));
  const len = Math.min(buf.length - startIdx, Math.floor(decaySec * 5 * SFX_SAMPLE_RATE));
  if (len <= 0) return;

  // Hollow calcified bone modal ratios (organic, dry, non-metallic)
  const ratios = [1.0, 1.58, 2.67, 4.12];
  const weights = [1.0, 0.62, 0.36, 0.18];
  const ph = ratios.map(() => rng() * Math.PI * 2);
  const bp = new BiquadFilter('bandpass', baseFreq * 1.4, 2.2);

  for (let i = 0; i < len; i++) {
    const t = i / SFX_SAMPLE_RATE;
    const attack = Math.min(1, t / 0.0012);
    const env = attack * Math.exp(-t / decaySec);
    let s = 0;
    for (let m = 0; m < ratios.length; m++) {
      const mEnv = Math.exp(-t / (decaySec / (1 + m * 0.48)));
      s += weights[m] * mEnv * Math.sin(2 * Math.PI * baseFreq * ratios[m] * t + ph[m]);
    }
    const transientNoise = bp.process((rng() * 2 - 1) * Math.exp(-t / Math.max(0.004, decaySec * 0.32)));
    buf[startIdx + i] += amp * (s * env * 0.65 + transientNoise * 0.75);
  }
}

/** Adds a pitched sub-bass impact thump (`fStart -> fEnd` rapid exponential drop). */
function addSubThump(
  buf: Float32Array,
  startSec: number,
  fStart: number,
  fEnd: number,
  amp: number,
  decaySec: number,
): void {
  const startIdx = Math.max(0, Math.floor(startSec * SFX_SAMPLE_RATE));
  const len = Math.min(buf.length - startIdx, Math.floor(decaySec * 5 * SFX_SAMPLE_RATE));
  if (len <= 0) return;

  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SFX_SAMPLE_RATE;
    const freq = fEnd + (fStart - fEnd) * Math.exp(-t / Math.max(0.015, decaySec * 0.32));
    phase += (2 * Math.PI * freq) / SFX_SAMPLE_RATE;
    const attack = Math.min(1, t / 0.0025);
    const env = attack * Math.exp(-t / decaySec);
    buf[startIdx + i] += amp * env * (Math.sin(phase) * 0.85 + Math.sin(phase * 0.5) * 0.25);
  }
}

// ============================================================================
// Bio-Acoustic Preset Tuning Table (6 Presets x 7 Slots)
// ============================================================================

interface PresetAcousticProfile {
  /** Base glottal fundamental (Hz) */
  voiceHz: number;
  /** Primary & secondary vocal tract formants (Hz) */
  f1Hz: number;
  f2Hz: number;
  /** Throat rattle / stridulation modulation rate (Hz) */
  rattleHz: number;
  /** Resonant bone / chitin transient modal center (Hz) */
  boneHz: number;
  /** Scrape / sibilance center frequency (Hz) */
  scrapeHz: number;
  /** Sub-impact punch start/end (Hz) */
  subStartHz: number;
  subEndHz: number;
  /** Soft saturation drive */
  drive: number;
  /** Harmonic shimmer weight (ethereal/avian) */
  shimmerMix: number;
}

const PRESET_PROFILES: Record<SfxSynthPreset, PresetAcousticProfile> = {
  skullcrawler: {
    voiceHz: 74,
    f1Hz: 430,
    f2Hz: 1120,
    rattleHz: 33,
    boneHz: 710,
    scrapeHz: 3400,
    subStartHz: 132,
    subEndHz: 38,
    drive: 2.2,
    shimmerMix: 0.0,
  },
  reptilian: {
    voiceHz: 145,
    f1Hz: 680,
    f2Hz: 1950,
    rattleHz: 42,
    boneHz: 1180,
    scrapeHz: 4100,
    subStartHz: 155,
    subEndHz: 52,
    drive: 1.85,
    shimmerMix: 0.0,
  },
  insectoid: {
    voiceHz: 240,
    f1Hz: 1350,
    f2Hz: 3400,
    rattleHz: 68,
    boneHz: 2350,
    scrapeHz: 5200,
    subStartHz: 180,
    subEndHz: 72,
    drive: 1.65,
    shimmerMix: 0.08,
  },
  avian: {
    voiceHz: 460,
    f1Hz: 1220,
    f2Hz: 2850,
    rattleHz: 28,
    boneHz: 1850,
    scrapeHz: 3100,
    subStartHz: 140,
    subEndHz: 56,
    drive: 1.75,
    shimmerMix: 0.16,
  },
  ethereal: {
    voiceHz: 195,
    f1Hz: 760,
    f2Hz: 2150,
    rattleHz: 14,
    boneHz: 1480,
    scrapeHz: 4600,
    subStartHz: 96,
    subEndHz: 42,
    drive: 1.25,
    shimmerMix: 0.55,
  },
  'heavy-armored': {
    voiceHz: 52,
    f1Hz: 290,
    f2Hz: 780,
    rattleHz: 22,
    boneHz: 480,
    scrapeHz: 2200,
    subStartHz: 102,
    subEndHz: 29,
    drive: 2.5,
    shimmerMix: 0.0,
  },
};

function masterAndEncodeWav(samples: Float32Array, drive: number): Buffer {
  const n = samples.length;
  if (n === 0) return encodeMono16BitWav(new Float32Array(1));

  // 1. Remove DC offset
  let mean = 0;
  for (let i = 0; i < n; i++) mean += samples[i];
  mean /= n;

  // 2. Soft analog saturation for organic cohesion
  const denom = Math.tanh(drive);
  for (let i = 0; i < n; i++) {
    samples[i] = Math.tanh((samples[i] - mean) * drive) / denom;
  }

  // 3. Click-free fade-in (5ms) & fade-out (14ms)
  const fadeIn = Math.min(Math.floor(0.005 * SFX_SAMPLE_RATE), Math.floor(n * 0.25));
  const fadeOut = Math.min(Math.floor(0.014 * SFX_SAMPLE_RATE), Math.floor(n * 0.35));
  for (let i = 0; i < fadeIn; i++) {
    const w = 0.5 - 0.5 * Math.cos((Math.PI * i) / Math.max(1, fadeIn));
    samples[i] *= w;
  }
  for (let i = 0; i < fadeOut; i++) {
    const w = 0.5 - 0.5 * Math.cos((Math.PI * i) / Math.max(1, fadeOut));
    samples[n - 1 - i] *= w;
  }

  // 4. Peak normalize to -1.5 dBFS (~0.8414)
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
  }
  const targetPeak = Math.pow(10, -1.5 / 20);
  if (peak > 1e-6) {
    const gain = targetPeak / peak;
    for (let i = 0; i < n; i++) {
      samples[i] = Math.max(-0.99, Math.min(0.99, samples[i] * gain));
    }
  }

  return encodeMono16BitWav(samples);
}

/** Encodes normalized float [-1, 1] mono samples into a 44100 Hz 16-bit PCM WAV buffer. */
export function encodeMono16BitWav(samples: Float32Array, sampleRate = SFX_SAMPLE_RATE): Buffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples.length * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0, 4, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 4, 'ascii');

  buf.write('fmt ', 12, 4, 'ascii');
  buf.writeUInt32LE(16, 16); // PCM fmt chunk size
  buf.writeUInt16LE(1, 20); // PCM format = 1
  buf.writeUInt16LE(numChannels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(byteRate, 28);
  buf.writeUInt16LE(blockAlign, 32);
  buf.writeUInt16LE(bitsPerSample, 34);

  buf.write('data', 36, 4, 'ascii');
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, int16)), 44 + i * 2);
  }

  return buf;
}

/**
 * Synthesizes one organic Mono 16-bit 44100 Hz WAV for a given slot, preset, and seed.
 */
export function synthesizeBioAcousticWav(
  slot: SfxEventSlot,
  preset: SfxSynthPreset,
  seed: number,
  variantIndex = 0,
): { buffer: Buffer; durationMs: number } {
  const profile = PRESET_PROFILES[preset] ?? PRESET_PROFILES.skullcrawler;
  const slotIdx = SFX_EVENT_SLOTS.indexOf(slot);
  const rng = createRng((seed >>> 0) + (slotIdx + 1) * 7919 + variantIndex * 104729);
  const pitchJitter = 0.93 + rng() * 0.14; // organic A/B variation
  const durJitter = 0.94 + rng() * 0.12;

  const baseDurationSec: Record<SfxEventSlot, number> = {
    idleVoice: 0.46,
    hiss: 0.62,
    lunge: 0.42,
    bite: 0.28,
    step: 0.18,
    hurt: 0.40,
    death: 0.95,
  };

  const durationSec = baseDurationSec[slot] * durJitter;
  const totalSamples = Math.max(2048, Math.floor(durationSec * SFX_SAMPLE_RATE));
  const buf = new Float32Array(totalSamples);

  const vHz = profile.voiceHz * pitchJitter;
  const f1 = profile.f1Hz * pitchJitter;
  const f2 = profile.f2Hz * pitchJitter;
  const boneHz = profile.boneHz * pitchJitter;

  if (slot === 'idleVoice') {
    // Hollow subterranean guttural throat rasp + 2-3 dry resonant bone-plate clicks
    const bp1 = new BiquadFilter('bandpass', f1, 4.2);
    const bp2 = new BiquadFilter('bandpass', f2, 3.6);
    const breathBp = new BiquadFilter('bandpass', f2 * 1.15, 2.4);
    const lp = new BiquadFilter('lowpass', Math.min(5800, f2 * 2.6), 0.9);
    let phase = 0;
    let modPhase = rng() * Math.PI * 2;
    let shimPhase = 0;

    for (let i = 0; i < totalSamples; i++) {
      const t = i / SFX_SAMPLE_RATE;
      const u = t / durationSec;
      const env = Math.sin(Math.PI * Math.min(1, u)) * Math.pow(1 - u * 0.55, 0.7);
      const rattle = 0.52 + 0.48 * Math.sin(modPhase);
      modPhase += (2 * Math.PI * profile.rattleHz * (1 - u * 0.25)) / SFX_SAMPLE_RATE;
      const curHz = expLerp(vHz * 1.12, vHz * 0.74, u);
      phase += curHz / SFX_SAMPLE_RATE;
      shimPhase += (curHz * 3.01) / SFX_SAMPLE_RATE;

      const rawVoice = glottalWave(phase) * rattle + profile.shimmerMix * Math.sin(2 * Math.PI * shimPhase) * 0.4;
      const breath = breathBp.process(rng() * 2 - 1) * 0.45 * rattle;
      if ((i & 31) === 0) {
        bp1.setParams('bandpass', expLerp(f1 * 1.15, f1 * 0.78, u), 4.0);
        bp2.setParams('bandpass', expLerp(f2 * 1.05, f2 * 0.72, u), 3.4);
      }
      const voiced = bp1.process(rawVoice) * 0.9 + bp2.process(rawVoice) * 0.45;
      buf[i] = lp.process((voiced + breath) * env * 1.25);
    }

    // 2-3 dry hollow bone-plate / mandible clicks
    const clickCount = 2 + (rng() > 0.45 ? 1 : 0);
    for (let c = 0; c < clickCount; c++) {
      const ct = durationSec * (0.14 + c * 0.24 + rng() * 0.08);
      addBoneClick(buf, ct, boneHz * (0.9 + rng() * 0.3), 0.48 - c * 0.08, 0.022, rng);
    }
  } else if (slot === 'hiss') {
    // Raspy dual-formant Skullcrawler snarl-hiss + dry skull rattle
    const bp1 = new BiquadFilter('bandpass', f1 * 1.2, 3.0);
    const bp2 = new BiquadFilter('bandpass', f2 * 1.45, 2.6);
    const sibHp = new BiquadFilter('highpass', Math.max(1200, f2 * 1.1), 0.9);
    const lp = new BiquadFilter('lowpass', 7800, 0.8);
    let phase = 0;
    let rattlePh = rng() * Math.PI * 2;

    for (let i = 0; i < totalSamples; i++) {
      const t = i / SFX_SAMPLE_RATE;
      const u = t / durationSec;
      const attack = Math.min(1, t / 0.065);
      const decay = Math.pow(Math.max(0, 1 - Math.max(0, u - 0.22) / 0.78), 1.35);
      const env = attack * decay;

      const curRattle = profile.rattleHz * (1.25 - u * 0.45);
      rattlePh += (2 * Math.PI * curRattle) / SFX_SAMPLE_RATE;
      const rasp = 0.58 + 0.42 * Math.sin(rattlePh);

      const curHz = expLerp(vHz * 1.35, vHz * 0.82, u);
      phase += curHz / SFX_SAMPLE_RATE;

      const noise = rng() * 2 - 1;
      const vocal = glottalWave(phase) * (0.65 * rasp);
      if ((i & 31) === 0) {
        bp1.setParams('bandpass', expLerp(f1 * 1.05, f1 * 1.55, Math.min(1, u * 1.5)), 2.8);
        bp2.setParams('bandpass', expLerp(f2 * 1.75, f2 * 1.05, u), 2.3);
      }
      const exc = vocal + noise * (0.95 + 0.35 * rasp);
      const out = bp1.process(exc) * 0.85 + bp2.process(exc) * 1.05 + sibHp.process(noise) * 0.28;
      buf[i] = lp.process(out * env * 1.2);
    }

    // Dry rattling skull/carapace tremors inside the hiss
    for (let c = 0; c < 4; c++) {
      const ct = 0.04 + c * 0.095 + rng() * 0.03;
      addBoneClick(buf, ct, boneHz * (1.1 + rng() * 0.35), 0.32 * (1 - c * 0.16), 0.018, rng);
    }
  } else if (slot === 'lunge') {
    // Explosive low muscular launch thump + rushing filtered air whoosh + carapace clatter
    addSubThump(buf, 0.0, profile.subStartHz * pitchJitter, profile.subEndHz * pitchJitter, 1.0, 0.11);

    const whooshBp = new BiquadFilter('bandpass', 400, 1.8);
    const gritBp = new BiquadFilter('bandpass', f1 * 1.1, 3.2);
    let phase = 0;
    for (let i = 0; i < totalSamples; i++) {
      const t = i / SFX_SAMPLE_RATE;
      const u = t / durationSec;
      const whooshEnv = Math.sin(Math.PI * Math.pow(u, 0.65)) * Math.exp(-t / 0.24);
      const gruntEnv = Math.exp(-t / 0.11);
      const curHz = expLerp(vHz * 1.45, vHz * 0.68, Math.min(1, u * 1.8));
      phase += curHz / SFX_SAMPLE_RATE;

      if ((i & 31) === 0) {
        // Rising burst then falling air sweep
        const sweep = u < 0.32 ? expLerp(280, 1850, u / 0.32) : expLerp(1850, 380, (u - 0.32) / 0.68);
        whooshBp.setParams('bandpass', sweep * pitchJitter, 1.7);
      }
      const n = rng() * 2 - 1;
      const whoosh = whooshBp.process(n) * whooshEnv * 1.35;
      const grunt = gritBp.process(glottalWave(phase)) * gruntEnv * 0.72;
      buf[i] += whoosh + grunt;
    }

    // Trailing overlapping bone carapace clatter on launch
    addBoneClick(buf, 0.025, boneHz * 1.2, 0.55, 0.022, rng);
    addBoneClick(buf, 0.085, boneHz * 0.95, 0.42, 0.026, rng);
    addBoneClick(buf, 0.165, boneHz * 1.35, 0.28, 0.020, rng);
  } else if (slot === 'bite') {
    // Visceral hollow skull jaw-SNAP: 2.2kHz clack + 680Hz bone crack + 130->38Hz sub-impact
    addSubThump(buf, 0.002, profile.subStartHz * 1.05 * pitchJitter, profile.subEndHz * pitchJitter, 0.95, 0.068);
    addBoneClick(buf, 0.0, 2150 * pitchJitter, 0.95, 0.011, rng);
    addBoneClick(buf, 0.004, boneHz, 0.92, 0.028, rng);
    addBoneClick(buf, 0.016, boneHz * 1.68, 0.52, 0.019, rng);

    const crackBp = new BiquadFilter('bandpass', Math.min(4800, boneHz * 2.4), 1.9);
    const bodyLp = new BiquadFilter('lowpass', 3200, 0.85);
    for (let i = 0; i < totalSamples; i++) {
      const t = i / SFX_SAMPLE_RATE;
      const snapBurst = Math.exp(-t / 0.018);
      const crunchTail = Math.exp(-t / 0.065) * (0.55 + 0.45 * Math.sin(t * 240));
      const n = rng() * 2 - 1;
      const crack = crackBp.process(n) * (snapBurst * 1.15 + crunchTail * 0.35);
      buf[i] = bodyLp.process(buf[i] + crack);
    }
  } else if (slot === 'step') {
    // Hooked-claw scrape on wet concrete (2.8-5.5kHz burst) + heavy dull forelimb plant thud
    const scrapeBp = new BiquadFilter('bandpass', profile.scrapeHz * pitchJitter, 2.8);
    const scrapeHp = new BiquadFilter('highpass', 1800, 0.8);
    for (let i = 0; i < totalSamples; i++) {
      const t = i / SFX_SAMPLE_RATE;
      const scrapeEnv = Math.min(1, t / 0.004) * Math.exp(-t / 0.022);
      const gritEnv = t > 0.018 ? Math.exp(-(t - 0.018) / 0.032) : 0;
      const n = rng() * 2 - 1;
      if ((i & 31) === 0) {
        scrapeBp.setParams('bandpass', expLerp(profile.scrapeHz * 1.25, profile.scrapeHz * 0.72, Math.min(1, t / 0.06)), 2.6);
      }
      buf[i] += scrapeHp.process(scrapeBp.process(n)) * (scrapeEnv * 0.72 + gritEnv * 0.25);
    }
    // Claw tap + heavy dull forelimb plant thud 16ms after claw scrape engages
    addBoneClick(buf, 0.005, profile.scrapeHz * 0.55 * pitchJitter, 0.36, 0.009, rng);
    addSubThump(buf, 0.018, profile.subStartHz * 0.88 * pitchJitter, profile.subEndHz * 1.05 * pitchJitter, 0.92, 0.048);
  } else if (slot === 'hurt') {
    // Sharp hollow bone-armor crack + raspy downward-sweeping pain shriek
    addBoneClick(buf, 0.0, boneHz * 1.38, 0.95, 0.024, rng);
    addBoneClick(buf, 0.012, boneHz * 2.45, 0.65, 0.014, rng);
    addSubThump(buf, 0.0, profile.subStartHz * 1.1, profile.subEndHz * 1.1, 0.55, 0.055);

    const bp1 = new BiquadFilter('bandpass', f1 * 1.7, 3.2);
    const bp2 = new BiquadFilter('bandpass', f2 * 1.5, 2.6);
    let phase = 0;
    let modPh = 0;
    for (let i = 0; i < totalSamples; i++) {
      const t = i / SFX_SAMPLE_RATE;
      const u = t / durationSec;
      const vEnv = Math.min(1, t / 0.018) * Math.pow(Math.max(0, 1 - u), 1.25);
      const curHz = expLerp(vHz * 2.45, vHz * 0.92, Math.pow(u, 0.7));
      phase += curHz / SFX_SAMPLE_RATE;
      modPh += (2 * Math.PI * (profile.rattleHz * 1.5)) / SFX_SAMPLE_RATE;
      const rasp = 0.65 + 0.35 * Math.sin(modPh);

      if ((i & 31) === 0) {
        bp1.setParams('bandpass', expLerp(f1 * 1.85, f1 * 0.95, u), 3.0);
        bp2.setParams('bandpass', expLerp(f2 * 1.65, f2 * 0.85, u), 2.5);
      }
      const exc = glottalWave(phase) * rasp + (rng() * 2 - 1) * 0.55;
      buf[i] += (bp1.process(exc) * 0.85 + bp2.process(exc) * 0.75) * vEnv * 1.1;
    }
  } else {
    // death (~0.95s): descending hollow exhaled rattle + 4 staggered collapsing bone-plate clatters
    const bp1 = new BiquadFilter('bandpass', f1, 3.8);
    const bp2 = new BiquadFilter('bandpass', f2 * 0.9, 3.0);
    const lp = new BiquadFilter('lowpass', 4200, 0.85);
    let phase = 0;
    let rattlePh = 0;
    for (let i = 0; i < totalSamples; i++) {
      const t = i / SFX_SAMPLE_RATE;
      const u = t / durationSec;
      const env = Math.min(1, t / 0.04) * Math.pow(Math.max(0, 1 - u), 1.15);
      const curHz = expLerp(vHz * 1.65, Math.max(28, vHz * 0.45), Math.pow(u, 0.85));
      phase += curHz / SFX_SAMPLE_RATE;
      const curRattle = expLerp(profile.rattleHz * 1.15, Math.max(8, profile.rattleHz * 0.32), u);
      rattlePh += (2 * Math.PI * curRattle) / SFX_SAMPLE_RATE;
      const rasp = 0.42 + 0.58 * Math.sin(rattlePh);

      if ((i & 31) === 0) {
        bp1.setParams('bandpass', expLerp(f1 * 1.25, f1 * 0.52, u), 3.5);
        bp2.setParams('bandpass', expLerp(f2 * 1.1, f2 * 0.48, u), 2.8);
      }
      const exc = glottalWave(phase) * rasp + (rng() * 2 - 1) * 0.65 * (0.6 + 0.4 * rasp);
      buf[i] = lp.process((bp1.process(exc) * 0.85 + bp2.process(exc) * 0.55) * env * 1.15);
    }

    // 4 staggered collapsing bone-plate clatters + body thud
    const clatterTimes = [0.22, 0.39, 0.57, 0.74];
    for (let c = 0; c < clatterTimes.length; c++) {
      const ct = durationSec * clatterTimes[c] + (rng() - 0.5) * 0.03;
      const cFreq = boneHz * (1.18 - c * 0.14 + (rng() - 0.5) * 0.1);
      addBoneClick(buf, ct, cFreq, 0.72 - c * 0.13, 0.030 - c * 0.003, rng);
    }
    addSubThump(buf, durationSec * 0.24, profile.subStartHz * 0.85, profile.subEndHz * 0.85, 0.75, 0.13);
  }

  const wavBuf = masterAndEncodeWav(buf, profile.drive);
  return {
    buffer: wavBuf,
    durationMs: Math.round((totalSamples / SFX_SAMPLE_RATE) * 1000),
  };
}

// ============================================================================
// Audio Validation, Safe Paths & Binary-Verified `sounds.txt` Builder
// ============================================================================

export function assertSafeSfxFilename(raw: string): string {
  const filename = String(raw ?? '').trim();
  if (
    !filename ||
    filename.includes('..') ||
    filename.includes('/') ||
    filename.includes('\\') ||
    filename.includes(':') ||
    !SAFE_SFX_FILENAME_RE.test(filename)
  ) {
    throw new HttpError(
      400,
      `Invalid SFX filename "${raw}". Must be a safe .wav or .ogg filename.`,
    );
  }
  return filename;
}

export interface ValidatedAudioMeta {
  format: 'wav' | 'ogg';
  durationMs: number;
  sampleRate?: number;
  channels?: number;
  bitsPerSample?: number;
}

/**
 * Validates WAV (`RIFF....WAVE`) or OGG (`OggS`) magic headers and extracts WAV duration.
 */
export function validateAudioBuffer(buf: Buffer): ValidatedAudioMeta {
  if (!Buffer.isBuffer(buf) || buf.length < 16) {
    throw new HttpError(400, 'Invalid audio file: payload is empty or too short.');
  }

  // OGG container: "OggS" magic header
  if (buf.subarray(0, 4).toString('ascii') === 'OggS') {
    return { format: 'ogg', durationMs: 0 };
  }

  // WAV container: "RIFF" + size + "WAVE"
  if (
    buf.length >= 44 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WAVE'
  ) {
    let offset = 12;
    let channels = 0;
    let sampleRate = 0;
    let byteRate = 0;
    let bitsPerSample = 0;
    let dataSize = 0;

    while (offset + 8 <= buf.length) {
      const chunkId = buf.subarray(offset, offset + 4).toString('ascii');
      const chunkSize = buf.readUInt32LE(offset + 4);
      const dataStart = offset + 8;
      if (dataStart > buf.length) break;

      if (chunkId === 'fmt ' && dataStart + 16 <= buf.length) {
        channels = buf.readUInt16LE(dataStart + 2);
        sampleRate = buf.readUInt32LE(dataStart + 4);
        byteRate = buf.readUInt32LE(dataStart + 8);
        bitsPerSample = buf.readUInt16LE(dataStart + 14);
      } else if (chunkId === 'data') {
        dataSize = Math.min(chunkSize, buf.length - dataStart);
      }

      offset = dataStart + chunkSize + (chunkSize % 2);
    }

    if (sampleRate <= 0 || byteRate <= 0 || channels <= 0) {
      throw new HttpError(400, 'Malformed WAV file: missing or invalid fmt chunk.');
    }

    const durationMs = Math.round((dataSize / byteRate) * 1000);
    return { format: 'wav', durationMs, sampleRate, channels, bitsPerSample };
  }

  throw new HttpError(
    400,
    'Unsupported audio file format: expected valid WAV (RIFF....WAVE) or OGG (OggS) magic header.',
  );
}

export function decodeSfxDataUrl(dataUrl: string): { buffer: Buffer; meta: ValidatedAudioMeta } {
  const match =
    /^data:audio\/(wav|x-wav|wave|vnd\.wave|ogg|octet-stream);base64,([A-Za-z0-9+/=]+)$/i.exec(
      String(dataUrl ?? '').trim(),
    );
  if (!match) {
    throw new HttpError(400, 'Expected a valid base64 WAV or OGG data URL.');
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 6 * 1024 * 1024) {
    throw new HttpError(413, 'Audio file exceeds maximum size limit (6 MB).');
  }
  const meta = validateAudioBuffer(buffer);
  return { buffer, meta };
}

export function resolveProjectSfxDir(projectId: string, paths: StudioPaths): string {
  const safeId = assertSafeProjectId(projectId);
  return assertPathInsideRoot(
    path.join(paths.dataDir, 'projects', safeId, 'sfx'),
    paths.dataDir,
    'project sfx directory',
  );
}

export function getProjectSfxFilePath(
  projectId: string,
  filename: string,
  paths: StudioPaths,
): string {
  const safeName = assertSafeSfxFilename(filename);
  const sfxDir = resolveProjectSfxDir(projectId, paths);
  const fullPath = assertPathInsideRoot(path.join(sfxDir, safeName), sfxDir, safeName);
  if (!fs.existsSync(fullPath)) {
    throw new HttpError(404, `SFX file "${safeName}" not found for project "${projectId}".`);
  }
  return fullPath;
}

export function getDefaultCustomSoundId(project: CreatureProject, slot: SfxEventSlot): string {
  const rawBase =
    project.tier === 'fisobs-creature'
      ? project.fisobsCreature.critobId
      : project.tier === 'fisobs-item'
        ? project.fisobsItem.fisobId
        : project.cwtVariant.variantName || project.name;
  const prefix = sanitizeCSharpIdentifier(rawBase, 'Creature');
  return `${prefix}_${SLOT_SUFFIX[slot]}`;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function stripAudioExtension(fileName: string): string {
  return fileName.replace(/\.(wav|ogg)$/i, '');
}

/**
 * Generates exact binary-verified Rain World v1.11.8 `mod/modify/soundeffects/sounds.txt`
 * lines using `[ADD]<SoundID>/dopplerFac=... : <clip1>/vol=.../minPitch=.../maxPitch=...`.
 * Clip names omit file extensions (Rain World's SoundLoader loads `soundeffects/<clip>.wav|.ogg`).
 */
export function buildSoundsTxt(project: CreatureProject): string {
  const sfx = project.sfx;
  if (!sfx || !sfx.enabled) {
    return '';
  }

  const lines: string[] = [];
  for (const slot of SFX_EVENT_SLOTS) {
    const cfg = sfx.slots?.[slot];
    if (!cfg || cfg.mode !== 'custom') continue;

    const rawClips =
      Array.isArray(cfg.customVariantFiles) && cfg.customVariantFiles.length > 0
        ? cfg.customVariantFiles
        : cfg.customFileName
          ? [cfg.customFileName]
          : [];

    const clips = rawClips
      .map((f) => stripAudioExtension(String(f).trim()))
      .filter((c) => c.length > 0 && !c.includes('/') && !c.includes('\\') && !c.includes('..'));
    if (clips.length === 0) continue;

    const soundId = sanitizeCSharpIdentifier(
      cfg.customSoundId ?? getDefaultCustomSoundId(project, slot),
      getDefaultCustomSoundId(project, slot),
    );
    const vol = clamp(cfg.volume ?? SFX_SLOT_META[slot].defaultVolume, 0.05, 2.0).toFixed(2);
    const basePitch = clamp(cfg.pitch ?? SFX_SLOT_META[slot].defaultPitch, 0.25, 3.0);
    const pitchVar = clamp(cfg.pitchVariation ?? SFX_SLOT_META[slot].defaultPitchVariation, 0, 0.8);
    const minPitch = clamp(basePitch - pitchVar, 0.25, 3.0).toFixed(2);
    const maxPitch = clamp(basePitch + pitchVar, 0.25, 3.0).toFixed(2);
    const doppler = clamp(cfg.doppler ?? SFX_SLOT_META[slot].defaultDoppler, 0, 1.5).toFixed(2);

    const rhs = clips
      .map((clip) => `${clip}/vol=${vol}/minPitch=${minPitch}/maxPitch=${maxPitch}`)
      .join(', ');
    lines.push(`[ADD]${soundId}/dopplerFac=${doppler} : ${rhs}`);
  }

  return lines.length > 0 ? `${lines.join('\n')}\n` : '';
}

/**
 * Non-destructively syncs all project SFX files (`.wav`/`.ogg`) from `projectSfxDir` into
 * `<modDir>/soundeffects/` and writes `<modDir>/modify/soundeffects/sounds.txt` whenever
 * custom SFX slots are enabled. Safe to run even when `customSourceLock: true`.
 */
export function syncProjectSfxToModDir(
  project: CreatureProject,
  projectSfxDir: string,
  modDir: string,
): string[] {
  const written: string[] = [];

  if (fs.existsSync(projectSfxDir)) {
    const soundEffectsDir = assertPathInsideRoot(
      path.join(modDir, 'soundeffects'),
      modDir,
      'mod/soundeffects',
    );
    for (const entry of fs.readdirSync(projectSfxDir, { withFileTypes: true })) {
      if (!entry.isFile() || !SAFE_SFX_FILENAME_RE.test(entry.name)) continue;
      fs.mkdirSync(soundEffectsDir, { recursive: true });
      const src = assertPathInsideRoot(path.join(projectSfxDir, entry.name), projectSfxDir, entry.name);
      const dst = assertPathInsideRoot(
        path.join(soundEffectsDir, entry.name),
        soundEffectsDir,
        entry.name,
      );
      fs.copyFileSync(src, dst);
      written.push(`mod/soundeffects/${entry.name}`);
    }
  }

  const soundsTxt = buildSoundsTxt(project);
  if (soundsTxt.length > 0) {
    const soundsTxtPath = assertPathInsideRoot(
      path.join(modDir, 'modify', 'soundeffects', 'sounds.txt'),
      modDir,
      'mod/modify/soundeffects/sounds.txt',
    );
    fs.mkdirSync(path.dirname(soundsTxtPath), { recursive: true });
    fs.writeFileSync(soundsTxtPath, soundsTxt, 'utf8');
    written.push('mod/modify/soundeffects/sounds.txt');
  }

  return written;
}

// ============================================================================
// High-Level Project SFX Operations (Upload & Bio-Acoustic Synthesis)
// ============================================================================

function ensureProjectSfxConfig(project: CreatureProject): CreatureSfxConfig {
  if (project.sfx && project.sfx.slots) {
    return structuredClone(project.sfx);
  }
  return createDefaultSfxConfig(project.tier);
}

export function uploadProjectSfx(
  projectId: string,
  req: SfxUploadRequest,
  paths: StudioPaths,
  store: ProjectStore,
  workspaceModDir?: string,
): {
  ok: true;
  slot: SfxEventSlot;
  fileName: string;
  url: string;
  soundId: string;
  durationMs: number;
  sizeBytes: number;
  soundsTxtPreview: string;
  project: CreatureProject;
} {
  const project = store.getProject(projectId);
  const safeName = assertSafeSfxFilename(req.fileName);
  const { buffer, meta } = decodeSfxDataUrl(req.dataUrl);

  const sfxDir = resolveProjectSfxDir(project.id, paths);
  fs.mkdirSync(sfxDir, { recursive: true });
  const dstPath = assertPathInsideRoot(path.join(sfxDir, safeName), sfxDir, safeName);
  fs.writeFileSync(dstPath, buffer);

  const sfxCfg = ensureProjectSfxConfig(project);
  sfxCfg.enabled = true;
  const curSlot = sfxCfg.slots[req.slot];
  const soundId = sanitizeCSharpIdentifier(
    req.customSoundId ?? curSlot.customSoundId ?? getDefaultCustomSoundId(project, req.slot),
    getDefaultCustomSoundId(project, req.slot),
  );

  sfxCfg.slots[req.slot] = {
    ...curSlot,
    mode: 'custom',
    customSoundId: soundId,
    customFileName: safeName,
    customVariantFiles: [safeName],
  };

  const updated = store.updateProject(project.id, {
    ...project,
    sfx: sfxCfg,
  });

  if (workspaceModDir && fs.existsSync(workspaceModDir)) {
    syncProjectSfxToModDir(updated, sfxDir, workspaceModDir);
  }

  return {
    ok: true,
    slot: req.slot,
    fileName: safeName,
    url: API_ROUTES.PROJECT_SFX_FILE(updated.id, safeName),
    soundId,
    durationMs: meta.durationMs,
    sizeBytes: buffer.length,
    soundsTxtPreview: buildSoundsTxt(updated),
    project: updated,
  };
}

export function synthesizeProjectSfx(
  projectId: string,
  req: SfxSynthRequest,
  paths: StudioPaths,
  store: ProjectStore,
  workspaceModDir?: string,
): SfxSynthResponse {
  const project = store.getProject(projectId);
  const sfxCfg = ensureProjectSfxConfig(project);
  sfxCfg.enabled = true;

  const targetSlots: SfxEventSlot[] = req.slot ? [req.slot] : [...SFX_EVENT_SLOTS];
  const variants = Math.max(1, Math.min(4, Math.trunc(req.variants ?? 2)));
  const baseSeed = req.seed ?? (Date.now() & 0x7fffffff);

  const sfxDir = resolveProjectSfxDir(project.id, paths);
  fs.mkdirSync(sfxDir, { recursive: true });

  const generatedFiles: SfxSynthResponse['generatedFiles'] = [];

  for (const slot of targetSlots) {
    const curSlot = sfxCfg.slots[slot];
    const soundId = sanitizeCSharpIdentifier(
      curSlot.customSoundId ?? getDefaultCustomSoundId(project, slot),
      getDefaultCustomSoundId(project, slot),
    );
    const clipSlug = soundId.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || slot;

    const variantFiles: string[] = [];
    let firstDurationMs = 0;
    let totalBytes = 0;

    for (let v = 0; v < variants; v++) {
      const fileName = assertSafeSfxFilename(`${clipSlug}-${v + 1}.wav`);
      const { buffer, durationMs } = synthesizeBioAcousticWav(slot, req.preset, baseSeed, v);
      const dstPath = assertPathInsideRoot(path.join(sfxDir, fileName), sfxDir, fileName);
      fs.writeFileSync(dstPath, buffer);
      variantFiles.push(fileName);
      if (v === 0) firstDurationMs = durationMs;
      totalBytes += buffer.length;
    }

    sfxCfg.slots[slot] = {
      ...curSlot,
      mode: 'custom',
      customSoundId: soundId,
      customFileName: variantFiles[0],
      customVariantFiles: variantFiles,
      synthPreset: req.preset,
    };

    generatedFiles.push({
      slot,
      fileName: variantFiles[0],
      variantFiles,
      soundId,
      durationMs: firstDurationMs,
      sizeBytes: totalBytes,
    });
  }

  const updated = store.updateProject(project.id, {
    ...project,
    sfx: sfxCfg,
  });

  if (workspaceModDir && fs.existsSync(workspaceModDir)) {
    syncProjectSfxToModDir(updated, sfxDir, workspaceModDir);
  }

  return {
    ok: true,
    generatedFiles,
    soundsTxtPreview: buildSoundsTxt(updated),
    project: updated,
  };
}
