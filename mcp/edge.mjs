/* EdgeOne Pages Edge Function: https://svgcase.svguest.online/mcp (MIT License)
 * Exposes the stateless Streamable HTTP MCP server on the same origin as the
 * svgcase catalog, with bundled indexes and an origin fallback for individual assets.
 */
import { createRemoteMcpHandler } from './http-handler.mjs';
import { mcpIndex, searchIndex } from './edge-index.mjs';

const handlersByBase = new Map();

function getHandler(baseUrl, fallbackUrl) {
  const key = `${baseUrl}|${fallbackUrl}`;
  if (!handlersByBase.has(key)) {
    handlersByBase.set(key, createRemoteMcpHandler(baseUrl, { fallbackBaseUrl: fallbackUrl, mcpIndex, searchIndex }));
  }
  return handlersByBase.get(key);
}

export async function onRequest(context) {
  try {
    const reqUrl = new URL(context.request.url);
    const envBase = context.env && context.env.SVGCASE_ASSET_BASE;
    const baseUrl = (envBase || reqUrl.origin || 'https://svgcase.svguest.online').replace(/\/+$/, '');
    const fallbackUrl = (context.env && context.env.SVGCASE_FALLBACK_BASE) || 'https://jieqianghe.github.io/svgcase';
    const handler = getHandler(baseUrl, fallbackUrl);
    return await handler(context.request);
  } catch (err) {
    return new Response(
      JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32603, message: err && err.message ? err.message : String(err) } }),
      {
        status: 500,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Access-Control-Allow-Origin': '*'
        }
      }
    );
  }
}
