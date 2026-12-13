/* EdgeOne Pages Edge Function: https://svgcase.svguest.online/mcp (MIT License)
 * Exposes the stateless Streamable HTTP MCP server on the same origin as the
 * svgcase catalog, reading static JSON/SVG assets from origin with GitHub Pages fallback.
 */
import { createRemoteMcpHandler } from '../mcp/http-handler.mjs';

const handlersByBase = new Map();

function getHandler(baseUrl, fallbackUrl) {
  const key = `${baseUrl}|${fallbackUrl}`;
  if (!handlersByBase.has(key)) {
    handlersByBase.set(key, createRemoteMcpHandler(baseUrl, { fallbackBaseUrl: fallbackUrl }));
  }
  return handlersByBase.get(key);
}

export async function onRequest(context) {
  const reqUrl = new URL(context.request.url);
  const envBase = context.env && context.env.SVGCASE_ASSET_BASE;
  const baseUrl = (envBase || reqUrl.origin || 'https://svgcase.svguest.online').replace(/\/+$/, '');
  const fallbackUrl = (context.env && context.env.SVGCASE_FALLBACK_BASE) || 'https://jieqianghe.github.io/svgcase';
  const handler = getHandler(baseUrl, fallbackUrl);
  return handler(context.request);
}
