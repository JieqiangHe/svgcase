/* svgcase Streamable HTTP MCP handler & remote asset loader (MIT License)
 * Standard Fetch API (Request -> Response) handler compatible with:
 *   - Tencent EdgeOne Pages Edge Functions (edge-functions/mcp.js)
 *   - Cloudflare Workers
 *   - Node.js 22+ HTTP server (mcp/http-server.mjs)
 */
import { createSvgcaseMcpServer } from './core.mjs';

const ID_RE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
export const MAX_BODY_BYTES = 512 * 1024;
const UTF8_ENCODER = new TextEncoder();
const DEFAULT_TTL_MS = 10 * 60 * 1000;
const MAX_ITEM_CACHE = 240;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Authorization',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, MCP-Protocol-Version, Server-Timing',
  'Access-Control-Max-Age': '86400'
};

function makeLru(maxSize) {
  const map = new Map();
  return {
    get(key) {
      if (!map.has(key)) return undefined;
      const val = map.get(key);
      map.delete(key);
      map.set(key, val);
      return val;
    },
    set(key, val) {
      if (map.has(key)) map.delete(key);
      map.set(key, val);
      if (map.size > maxSize) {
        const oldest = map.keys().next().value;
        map.delete(oldest);
      }
    }
  };
}

export function createHttpAssetLoader(baseUrl, options = {}) {
  const primary = String(baseUrl || 'https://svgcase.svguest.online').replace(/\/+$/, '');
  const fallback = options.fallbackBaseUrl
    ? String(options.fallbackBaseUrl).replace(/\/+$/, '')
    : 'https://jieqianghe.github.io/svgcase';
  const fetchFn = options.fetch || globalThis.fetch;
  const ttlMs = options.ttlMs || DEFAULT_TTL_MS;

  const indexCache = new Map();
  const itemCache = makeLru(options.maxCacheItems || MAX_ITEM_CACHE);

  async function fetchText(relPath) {
    const urls = primary === fallback ? [`${primary}/${relPath}`] : [`${primary}/${relPath}`, `${fallback}/${relPath}`];
    let lastErr = null;
    for (const url of urls) {
      // Older edge runtimes may lack AbortSignal.timeout.
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3500);
      try {
        const resp = await fetchFn(url, { headers: { Accept: '*/*' }, signal: ctrl.signal });
        if (resp.ok) return await resp.text();
        if (resp.status === 404 && url === urls[urls.length - 1]) return null;
        lastErr = new Error(`HTTP ${resp.status} for ${url}`);
      } catch (err) {
        lastErr = err;
      } finally {
        clearTimeout(timer);
      }
    }
    if (lastErr) throw lastErr;
    return null;
  }

  async function getCachedIndex(relPath) {
    const hit = indexCache.get(relPath);
    if (hit && Date.now() - hit.at < ttlMs) return hit.data;
    const raw = await fetchText(relPath);
    if (!raw) throw new Error(`Failed to fetch ${relPath}`);
    const data = JSON.parse(raw);
    indexCache.set(relPath, { at: Date.now(), data });
    return data;
  }

  async function getCachedItem(key, relPath, asJson) {
    const hit = itemCache.get(key);
    if (hit && Date.now() - hit.at < ttlMs) return hit.data;
    const raw = await fetchText(relPath);
    if (raw === null) return null;
    const val = asJson ? JSON.parse(raw) : raw;
    itemCache.set(key, { at: Date.now(), data: val });
    return val;
  }

  return {
    getManifest: () => getCachedIndex('manifest.json'),
    getSearchIndex: () => options.searchIndex || getCachedIndex('search-index.json'),
    getMcpIndex: () => options.mcpIndex || getCachedIndex('mcp-index.json').catch(() => null),
    getMeta: id => (ID_RE.test(id) ? getCachedItem(`m:${id}`, `meta/${id}.json`, true) : Promise.resolve(null)),
    getGraySvg: id => (ID_RE.test(id) ? getCachedItem(`g:${id}`, `icons/${id}.svg`, false) : Promise.resolve(null)),
    getColorSvg: options.mcpIndex ? undefined : id => (ID_RE.test(id) ? getCachedItem(`c:${id}`, `icons-color/${id}.svg`, false) : Promise.resolve(null)),
    getDoc: name => (name === 'PROMPT.md' || name === 'DESIGN.md'
      ? getCachedItem(`d:${name}`, `skills/svgcase-mineral-plate/${name}`, false)
      : Promise.resolve(null))
  };
}

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'MCP-Protocol-Version': '2025-06-18',
      ...CORS_HEADERS,
      ...extraHeaders
    }
  });
}

function sseResponse(body, status = 200) {
  const payload = `event: message\ndata: ${JSON.stringify(body)}\n\n`;
  return new Response(payload, {
    status,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      'MCP-Protocol-Version': '2025-06-18',
      ...CORS_HEADERS
    }
  });
}

function getReqHeader(request, name) {
  const h = request && request.headers;
  if (!h) return '';
  if (typeof h.get === 'function') return h.get(name) || '';
  const low = name.toLowerCase();
  for (const k of Object.keys(h)) {
    if (k.toLowerCase() === low) return String(h[k] || '');
  }
  return '';
}

export function createStreamableHttpHandler(server) {
  async function respond(request) {
    try {
      const method = (request.method || 'GET').toUpperCase();

      if (method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }

      if (method === 'DELETE') {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }

      if (method === 'GET') {
        try {
          const card = await server.getServerCard();
          return jsonResponse(card, 200, { 'Cache-Control': 'public, max-age=300' });
        } catch (err) {
          return jsonResponse({ error: err.message || String(err) }, 500);
        }
      }

      if (method !== 'POST') {
        return jsonResponse(
          { jsonrpc: '2.0', id: null, error: { code: -32600, message: `Method ${method} not allowed` } },
          405,
          { Allow: 'GET, POST, DELETE, OPTIONS' }
        );
      }

      const contentLength = Number(getReqHeader(request, 'content-length') || 0);
      if (contentLength > MAX_BODY_BYTES) {
        return jsonResponse(
          { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request body exceeds 512 KB limit' } },
          413
        );
      }

      let rawText;
      try {
        if (typeof request.text === 'function') {
          rawText = await request.text();
        } else if (typeof request.body === 'string') {
          rawText = request.body;
        } else if (request.body && typeof request.body === 'object') {
          rawText = JSON.stringify(request.body);
        } else {
          rawText = '';
        }
      } catch (err) {
        return jsonResponse(
          { jsonrpc: '2.0', id: null, error: { code: -32700, message: `Failed to read body: ${err.message}` } },
          400
        );
      }

      if (UTF8_ENCODER.encode(rawText).byteLength > MAX_BODY_BYTES) {
        return jsonResponse(
          { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request body exceeds 512 KB limit' } },
          413
        );
      }

      let payload;
      try {
        payload = JSON.parse(rawText);
      } catch (err) {
        return jsonResponse(
          { jsonrpc: '2.0', id: null, error: { code: -32700, message: `Parse error: ${err.message}` } },
          400
        );
      }

      const { status, body } = await server.handleJsonRpc(payload);
      if (body === null) {
        return new Response(null, {
          status: 202,
          headers: { 'MCP-Protocol-Version': '2025-06-18', ...CORS_HEADERS }
        });
      }

      const accept = getReqHeader(request, 'accept').toLowerCase();
      const wantsSseOnly = accept.includes('text/event-stream') && !accept.includes('application/json') && !accept.includes('*/*');
      if (wantsSseOnly) {
        return sseResponse(body, status);
      }
      return jsonResponse(body, status);
    } catch (err) {
      return jsonResponse(
        { jsonrpc: '2.0', id: null, error: { code: -32603, message: err && err.message ? err.message : String(err) } },
        500
      );
    }
  }
  return async function handleRequest(request) {
    const clock = () => globalThis.performance?.now?.() ?? Date.now();
    const start = clock();
    const response = await respond(request);
    response.headers.set('Server-Timing', 'mcp;dur=' + Math.max(0, clock() - start).toFixed(2));
    return response;
  };
}

export function createRemoteMcpHandler(baseUrl, options = {}) {
  const loader = createHttpAssetLoader(baseUrl, options);
  const server = createSvgcaseMcpServer(loader, typeof options.ttlMs === 'number' ? { indexTtlMs: options.ttlMs } : {});
  return createStreamableHttpHandler(server);
}
