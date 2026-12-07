import { TOOLS, TOOL_MAP } from '../tools/index.js';

const SERVER_INFO = {
  name: 'rained-mcp',
  version: '1.0.0',
};

const SUPPORTED_PROTOCOL_VERSIONS = ['2025-03-26', '2024-11-05'];

/**
 * Pure-Node MCP JSON-RPC 2.0 stdio server.
 * Auto-detects both standard MCP newline-delimited JSON and LSP-style Content-Length framing,
 * replying in the same framing used by the client (defaulting to newline-delimited JSON).
 */
export function startMcpServer({ stdin = process.stdin, stdout = process.stdout, stderr = process.stderr } = {}) {
  let buffer = Buffer.alloc(0);
  let framingMode = 'ndjson'; // 'ndjson' | 'content-length'

  function sendRaw(obj) {
    const json = JSON.stringify(obj);
    if (framingMode === 'content-length') {
      const byteLen = Buffer.byteLength(json, 'utf8');
      stdout.write(`Content-Length: ${byteLen}\r\n\r\n${json}`);
    } else {
      stdout.write(`${json}\n`);
    }
  }

  function sendResult(id, result) {
    sendRaw({ jsonrpc: '2.0', id, result });
  }

  function sendError(id, code, message, data = undefined) {
    const err = { code, message };
    if (data !== undefined) err.data = data;
    sendRaw({ jsonrpc: '2.0', id: id ?? null, error: err });
  }

  async function handleMessage(msg) {
    if (!msg || typeof msg !== 'object') {
      sendError(null, -32600, 'Invalid Request');
      return;
    }

    const { id, method, params } = msg;
    const isNotification = id === undefined;

    try {
      if (method === 'initialize') {
        const clientVersion = params?.protocolVersion;
        const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(clientVersion)
          ? clientVersion
          : SUPPORTED_PROTOCOL_VERSIONS[0];

        sendResult(id, {
          protocolVersion,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: SERVER_INFO,
        });
        return;
      }

      if (method === 'notifications/initialized' || method === 'initialized') {
        return; // notification: no response
      }

      if (method === 'ping') {
        if (!isNotification) sendResult(id, {});
        return;
      }

      if (method === 'tools/list') {
        sendResult(id, {
          tools: TOOLS.map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
          })),
        });
        return;
      }

      if (method === 'tools/call') {
        const toolName = params?.name;
        const toolArgs = params?.arguments ?? {};
        const tool = TOOL_MAP.get(toolName);
        if (!tool) {
          sendError(id, -32602, `Unknown tool: ${toolName}`);
          return;
        }
        try {
          const result = await tool.execute(toolArgs);
          // For ASCII room views, surface the ASCII map directly in text plus JSON metadata
          let textOutput;
          if (toolName === 'rained_room_ascii' && result?.ascii) {
            textOutput = result.ascii;
          } else {
            textOutput = JSON.stringify(result, null, 2);
          }
          sendResult(id, {
            content: [{ type: 'text', text: textOutput }],
            structuredContent: result,
            isError: false,
          });
        } catch (toolErr) {
          sendResult(id, {
            content: [{ type: 'text', text: `Error: ${toolErr.message}` }],
            isError: true,
          });
        }
        return;
      }

      if (method === 'resources/list') {
        if (!isNotification) sendResult(id, { resources: [] });
        return;
      }

      if (method === 'prompts/list') {
        if (!isNotification) sendResult(id, { prompts: [] });
        return;
      }

      if (!isNotification) {
        sendError(id, -32601, `Method not found: ${method}`);
      }
    } catch (err) {
      if (!isNotification) {
        sendError(id, -32603, err.message || 'Internal error');
      } else {
        stderr.write(`[rained-mcp] Notification error (${method}): ${err.message}\n`);
      }
    }
  }

  function drainBuffer() {
    while (buffer.length > 0) {
      // Skip leading blank CR/LF
      let start = 0;
      while (start < buffer.length && (buffer[start] === 10 || buffer[start] === 13)) start++;
      if (start > 0) buffer = buffer.subarray(start);
      if (buffer.length === 0) break;

      // Check for Content-Length header framing
      const headPreview = buffer.subarray(0, Math.min(32, buffer.length)).toString('ascii');
      if (/^Content-Length\s*:/i.test(headPreview)) {
        const headerEnd = buffer.indexOf('\r\n\r\n');
        const altEnd = headerEnd === -1 ? buffer.indexOf('\n\n') : -1;
        const sepIdx = headerEnd !== -1 ? headerEnd : altEnd;
        const sepLen = headerEnd !== -1 ? 4 : 2;
        if (sepIdx === -1) break; // wait for complete header

        const headerText = buffer.subarray(0, sepIdx).toString('ascii');
        const match = headerText.match(/Content-Length\s*:\s*(\d+)/i);
        if (!match) {
          buffer = buffer.subarray(sepIdx + sepLen);
          continue;
        }
        const contentLen = Number.parseInt(match[1], 10);
        const bodyStart = sepIdx + sepLen;
        if (buffer.length < bodyStart + contentLen) break; // wait for full body

        framingMode = 'content-length';
        const bodyStr = buffer.subarray(bodyStart, bodyStart + contentLen).toString('utf8');
        buffer = buffer.subarray(bodyStart + contentLen);

        try {
          const msg = JSON.parse(bodyStr);
          void handleMessage(msg);
        } catch (parseErr) {
          sendError(null, -32700, `Parse error: ${parseErr.message}`);
        }
        continue;
      }

      // Otherwise parse newline-delimited JSON
      const nlIdx = buffer.indexOf(10); // '\n'
      if (nlIdx === -1) break;
      const lineStr = buffer.subarray(0, nlIdx).toString('utf8').trim();
      buffer = buffer.subarray(nlIdx + 1);
      if (!lineStr) continue;

      framingMode = 'ndjson';
      try {
        const msg = JSON.parse(lineStr);
        void handleMessage(msg);
      } catch (parseErr) {
        sendError(null, -32700, `Parse error: ${parseErr.message}`);
      }
    }
  }

  stdin.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8')]);
    drainBuffer();
  });

  stdin.on('end', () => {
    // Handle trailing JSON message without final newline
    const remaining = buffer.toString('utf8').trim();
    if (remaining && remaining.startsWith('{')) {
      try {
        void handleMessage(JSON.parse(remaining));
      } catch {
        // ignore
      }
    }
  });
}
