/* EdgeOne Pages Edge Function: https://svgcase.svguest.online/mcp (MIT License)
 * Exposes the stateless Streamable HTTP MCP server on the same origin as the
 * svgcase catalog, with bundled search indexes and on-demand icon blocks.
 */
import { createHttpAssetLoader, createStreamableHttpHandler } from './http-handler.mjs';
import { createSvgcaseMcpServer, prepareBundledIndex } from './core.mjs';
import { mcpIndex, searchIndex } from './edge-index.mjs';
import { blockOf, blocks } from './edge-assets.mjs';

// Share in-flight reads and a small set of decoded blocks across warm requests.
const hot = new Map();
async function unpack(n) {
  const raw = atob(blocks[n]);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  // A restored icon can exceed EdgeOne's 1 MB limit for Response.json().
  const stream = new Response(bytes.buffer).body.pipeThrough(new DecompressionStream('deflate'));
  const reader = stream.getReader(), decoder = new TextDecoder();
  let text = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return JSON.parse(text + decoder.decode());
    text += decoder.decode(value, { stream: true });
  }
}

async function icon(id) {
  const n = blockOf[id];
  if (!Number.isInteger(n)) return;
  let read = hot.get(n);
  if (!read) {
    if (hot.size >= 16) hot.delete(hot.keys().next().value);
    read = unpack(n).catch(() => {
      if (hot.get(n) === read) hot.delete(n);
      return null; // Use the existing HTTP loader and retry decoding next time.
    });
    hot.set(n, read);
  }
  return (await read)?.[id];
}

// Static catalog data belongs to the isolate, not a particular origin or
// request. Origin-specific handlers can share the immutable search documents.
const handlersByBase = new Map();
const MAX_CACHED_HANDLERS = 16;
prepareBundledIndex(mcpIndex, searchIndex);

function getHandler(baseUrl, fallbackUrl, customBase) {
  const key = `${baseUrl}|${fallbackUrl}|${customBase}`;
  if (!handlersByBase.has(key)) {
    if (handlersByBase.size >= MAX_CACHED_HANDLERS) {
      const oldestKey = handlersByBase.keys().next().value;
      if (oldestKey !== undefined) handlersByBase.delete(oldestKey);
    }
    const loader = createHttpAssetLoader(baseUrl, { fallbackBaseUrl: fallbackUrl, mcpIndex, searchIndex });
    if (!customBase && typeof DecompressionStream === 'function') {
      const { getGraySvg, getMeta } = loader;
      loader.getGraySvg = async id => (await icon(id))?.[0] ?? getGraySvg(id);
      loader.getMeta = async id => (await icon(id))?.[1] ?? getMeta(id);
    }
    handlersByBase.set(key, createStreamableHttpHandler(createSvgcaseMcpServer(loader)));
  }
  return handlersByBase.get(key);
}

export async function onRequest(context) {
  const start = Date.now();
  try {
    const reqUrl = new URL(context.request.url);
    const envBase = context.env && context.env.SVGCASE_ASSET_BASE;
    const baseUrl = (envBase || reqUrl.origin || 'https://svgcase.svguest.online').replace(/\/+$/, '');
    const fallbackUrl = (context.env && context.env.SVGCASE_FALLBACK_BASE) || 'https://jieqianghe.github.io/svgcase';
    const handler = getHandler(baseUrl, fallbackUrl, Boolean(envBase));
    return await handler(context.request);
  } catch (err) {
    return new Response(
      JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32603, message: err && err.message ? err.message : String(err) } }),
      {
        status: 500,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Expose-Headers': 'Server-Timing',
          'Server-Timing': 'mcp;dur=' + Math.max(0, Date.now() - start)
        }
      }
    );
  }
}
