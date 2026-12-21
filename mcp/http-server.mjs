#!/usr/bin/env node
/* svgcase local Streamable HTTP MCP server for dev, testing, and self-hosting (MIT License)
 * Usage:
 *   node mcp/http-server.mjs [--port 8766] [--host 127.0.0.1] [--repo /path/to/svgcase]
 */
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSvgcaseMcpServer } from './core.mjs';
import { createStreamableHttpHandler, MAX_BODY_BYTES } from './http-handler.mjs';
import { createFsLoader } from './stdio.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  let port = Number(process.env.PORT || 8766);
  let host = process.env.HOST || '127.0.0.1';
  let repoDir = process.env.SVGCASE_REPO_DIR || path.resolve(__dirname, '..');
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--port' && argv[i + 1]) port = Number(argv[++i]);
    else if (argv[i] === '--host' && argv[i + 1]) host = argv[++i];
    else if (argv[i] === '--repo' && argv[i + 1]) repoDir = path.resolve(argv[++i]);
  }
  return { port, host, repoDir };
}

export function createNodeMcpServer(repoDir) {
  const mcpServer = createSvgcaseMcpServer(createFsLoader(repoDir));
  const handler = createStreamableHttpHandler(mcpServer);

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
      if (url.pathname !== '/mcp' && url.pathname !== '/mcp/' && url.pathname !== '/') {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Not found; use /mcp' }));
        return;
      }

      const chunks = [];
      let totalBytes = 0;
      for await (const chunk of req) {
        totalBytes += chunk.length;
        if (totalBytes > MAX_BODY_BYTES) {
          res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({
            jsonrpc: '2.0',
            id: null,
            error: { code: -32600, message: 'Request body exceeds 512 KB limit' }
          }));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      }
      const bodyBuf = Buffer.concat(chunks);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (Array.isArray(v)) headers.set(k, v.join(', '));
        else if (v !== undefined) headers.set(k, v);
      }

      const webReq = new Request(url.toString(), {
        method: req.method,
        headers,
        body: req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS' ? undefined : bodyBuf
      });
      const webRes = await handler(webReq);
      const resHeaders = {};
      webRes.headers.forEach((val, key) => { resHeaders[key] = val; });
      res.writeHead(webRes.status, resHeaders);
      const outBuf = Buffer.from(await webRes.arrayBuffer());
      res.end(outBuf);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message || String(err) }));
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { port, host, repoDir } = parseArgs(process.argv);
  const srv = createNodeMcpServer(repoDir);
  srv.listen(port, host, () => {
    process.stderr.write(`[svgcase-mcp] Streamable HTTP listening on http://${host}:${port}/mcp (repo: ${repoDir})\n`);
  });
}
