/* svgcase User Feedback & Diagnostic Log Relay Handler (MIT License)
 * Standard Fetch API (Request -> Response) handler compatible with:
 *   - Tencent EdgeOne Pages Edge Functions (edge-functions/report.js)
 *   - Cloudflare Workers
 *   - Node.js 22+ unit tests (report/report.test.mjs)
 *
 * Accepts structured user reports from svgcase (standalone or embedded inside svguest),
 * validates & sanitizes fields, applies lightweight anti-spam/rate-limit checks,
 * and creates a structured GitHub Issue on the configured repository.
 */

export const REPORT_TYPES = ['asset-request', 'asset-error', 'bug', 'other'];

export const SUBTYPES_BY_TYPE = {
  'asset-request': ['new-element', 'variant', 'tileable-strip', 'complex-assembly'],
  'asset-error': ['biology', 'metadata-part', 'visual-svg', 'palette-recolor', 'search-alias'],
  'bug': ['search', 'copy-download', 'embed-svguest', 'mcp-ai', 'layout-theme', 'other'],
  'other': ['search-alias', 'palette-request', 'tiling-ports', 'mcp-ai', 'license-credit', 'contribute-svg', 'general']
};

export const SUBTYPE_LABELS = {
  'new-element': 'New standalone element',
  'variant': 'Variant / state of existing element',
  'tileable-strip': 'Seamless tileable strip',
  'complex-assembly': 'Multi-part stable complex',
  'biology': 'Scientific / anatomical accuracy',
  'metadata-part': 'Part label / description / metadata',
  'visual-svg': 'Visual / SVG / export / tiling glitch',
  'palette-recolor': 'Palette / single-part recoloring',
  'search-alias': 'Search miss / EN-ZH alias',
  'search': 'Search & filtering',
  'copy-download': 'Copy / Download SVG',
  'embed-svguest': 'Embedded inside svguest / TBtools',
  'mcp-ai': 'MCP / AI figure integration',
  'layout-theme': 'UI layout / theme / mobile',
  'palette-request': 'Journal palette / colorblind scheme',
  'tiling-ports': 'Tiling / port-locking extension',
  'license-credit': 'License / CC BY 4.0 attribution',
  'contribute-svg': 'Contribute custom SVG asset',
  'general': 'General suggestion / other',
  'other': 'Other'
};

export const VALID_CATEGORIES = new Set([
  'plants-crops',
  'plant-anatomy',
  'cells-membranes',
  'nucleic-acids',
  'proteins',
  'molecules-marks',
  'labware',
  'omics-charts',
  'ai-ml',
  'unsure'
]);

const DEFAULT_ALLOWED_ORIGINS = [
  'https://svgcase.svguest.online',
  'https://jieqianghe.github.io',
  'https://www.svguest.online',
  'https://svguest.online'
];

const ID_RE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const PART_ID_RE = /^[a-zA-Z0-9._:-]{1,64}$/;
const DOI_RE = /^(?:doi:\s*)?(10\.\d{4,9}\/[^\s]+)$/i;
const MENTION_RE = /(^|[^a-zA-Z0-9_`])@([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?)/g;

export const MAX_BODY_BYTES = 16 * 1024;
const MAX_SUMMARY_CHARS = 120;
const MAX_DETAILS_CHARS = 3500;
const MAX_REF_CHARS = 400;
const MAX_CONTACT_CHARS = 64;
const MAX_LOG_EVENTS = 40;
const MAX_LOG_JSON_CHARS = 5500;
const MIN_DWELL_MS = 1200;

function stripControls(str) {
  return String(str || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
}

export function sanitizeInline(str, maxLen = 120) {
  return stripControls(str)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function sanitizeMarkdown(str, maxLen = MAX_DETAILS_CHARS) {
  const cleaned = stripControls(str).trim().slice(0, maxLen);
  if (!cleaned) return '';
  return cleaned
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(MENTION_RE, '$1`@$2`');
}

export function safeCodeBlock(text, maxLen = MAX_LOG_JSON_CHARS) {
  const s = stripControls(text).slice(0, maxLen);
  return s.replace(/`{3,}/g, '` ` `');
}

export function normalizeReference(raw) {
  const s = sanitizeInline(raw, MAX_REF_CHARS);
  if (!s) return '';
  const doi = s.match(DOI_RE);
  if (doi) return `https://doi.org/${doi[1]}`;
  if (/^https?:\/\/\S+$/i.test(s)) return s;
  // Plain descriptive citation (block javascript:/data: pseudo-protocols)
  if (/^(?:javascript|data|vbscript):/i.test(s)) return '';
  return sanitizeMarkdown(s, MAX_REF_CHARS);
}

export function sanitizeDiagnostics(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};

  if (raw.env && typeof raw.env === 'object' && !Array.isArray(raw.env)) {
    const e = raw.env;
    out.env = {
      version: sanitizeInline(e.version, 24),
      host: sanitizeInline(e.host, 80),
      mode: e.mode === 'embed' ? 'embed' : 'standalone',
      proto: e.proto ? Number(e.proto) || 1 : undefined,
      theme: e.theme === 'dark' ? 'dark' : 'light',
      viewport: sanitizeInline(e.viewport, 32),
      dpr: typeof e.dpr === 'number' && Number.isFinite(e.dpr) ? Math.round(e.dpr * 100) / 100 : undefined,
      lang: sanitizeInline(e.lang, 16),
      online: typeof e.online === 'boolean' ? e.online : undefined,
      ua: sanitizeInline(e.ua, 200)
    };
    for (const k of Object.keys(out.env)) {
      if (out.env[k] === undefined || out.env[k] === '') delete out.env[k];
    }
  }

  if (raw.state && typeof raw.state === 'object' && !Array.isArray(raw.state)) {
    const st = raw.state;
    out.state = {
      category: sanitizeInline(st.category, 32),
      query: sanitizeInline(st.query, 80),
      filteredCount: typeof st.filteredCount === 'number' && Number.isFinite(st.filteredCount) ? Math.max(0, Math.floor(st.filteredCount)) : undefined,
      manifestCount: typeof st.manifestCount === 'number' && Number.isFinite(st.manifestCount) ? Math.max(0, Math.floor(st.manifestCount)) : undefined,
      page: typeof st.page === 'number' && Number.isFinite(st.page) ? Math.max(1, Math.floor(st.page)) : undefined,
      edition: st.edition === 'color' ? 'color' : (st.edition === 'gray' ? 'gray' : undefined),
      selectedId: st.selectedId && ID_RE.test(String(st.selectedId)) ? String(st.selectedId) : undefined,
      paletteId: sanitizeInline(st.paletteId, 48),
      tiles: typeof st.tiles === 'number' && Number.isFinite(st.tiles) ? Math.max(1, Math.min(4, Math.floor(st.tiles))) : undefined
    };
    for (const k of Object.keys(out.state)) {
      if (out.state[k] === undefined || out.state[k] === '') delete out.state[k];
    }
  }

  if (Array.isArray(raw.events)) {
    out.events = raw.events.slice(-MAX_LOG_EVENTS).map(ev => {
      if (!ev || typeof ev !== 'object') return null;
      const clean = {
        t: sanitizeInline(ev.t, 16),
        kind: sanitizeInline(ev.kind, 24),
        msg: sanitizeInline(ev.msg, 220)
      };
      if (ev.detail) clean.detail = sanitizeInline(ev.detail, 260);
      return clean;
    }).filter(Boolean);
  }

  if (!out.env && !out.state && (!out.events || !out.events.length)) return null;
  return out;
}

export function validateAndBuildIssue(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, status: 400, code: 'INVALID_JSON', message: 'Expected a JSON object.' };
  }

  // Honeypot anti-spam trap
  if (payload.website && String(payload.website).trim() !== '') {
    return { ok: false, status: 400, code: 'SPAM_REJECTED', message: 'Submission rejected.' };
  }

  // Minimum dwell time check (when supplied by UI)
  if (typeof payload.openedMs === 'number' && Number.isFinite(payload.openedMs) && payload.openedMs < MIN_DWELL_MS) {
    return { ok: false, status: 429, code: 'TOO_FAST', message: 'Please take a moment to review your report before submitting.' };
  }

  const type = String(payload.type || '').trim();
  if (!REPORT_TYPES.includes(type)) {
    return { ok: false, status: 400, code: 'INVALID_TYPE', message: `Unsupported report type "${type}".` };
  }

  const allowedSubtypes = SUBTYPES_BY_TYPE[type] || [];
  const rawSubtype = String(payload.subtype || '').trim();
  const subtype = allowedSubtypes.includes(rawSubtype) ? rawSubtype : '';

  const summary = sanitizeInline(payload.summary, MAX_SUMMARY_CHARS);
  if (summary.length < 2) {
    return {
      ok: false,
      status: 400,
      code: 'MISSING_SUMMARY',
      message: type === 'asset-request'
        ? 'Please enter the requested element name (at least 2 characters).'
        : 'Please enter a short summary (at least 2 characters).'
    };
  }

  const details = sanitizeMarkdown(payload.details, MAX_DETAILS_CHARS);
  if (type !== 'asset-request' && details.length < 4) {
    return {
      ok: false,
      status: 400,
      code: 'MISSING_DETAILS',
      message: 'Please provide a brief description so we can reproduce or fix the issue.'
    };
  }

  const rawIconId = sanitizeInline(payload.iconId, 64).toLowerCase();
  let iconId = '';
  if (rawIconId) {
    if (!ID_RE.test(rawIconId)) {
      return { ok: false, status: 400, code: 'INVALID_ICON_ID', message: 'Icon ID must be lowercase kebab-case.' };
    }
    iconId = rawIconId;
  }

  const rawPartId = sanitizeInline(payload.partId, 64);
  const partId = rawPartId && PART_ID_RE.test(rawPartId) ? rawPartId : '';

  const rawCat = sanitizeInline(payload.category, 32).toLowerCase();
  const category = VALID_CATEGORIES.has(rawCat) ? rawCat : '';

  const reference = normalizeReference(payload.reference);
  const contact = sanitizeMarkdown(sanitizeInline(payload.contact, MAX_CONTACT_CHARS), MAX_CONTACT_CHARS);
  const searchQuery = sanitizeInline(payload.searchQuery, 80);
  const wantTiling = Boolean(payload.wantTiling);
  const pairsWith = sanitizeInline(payload.pairsWith, 64).toLowerCase();
  const safePairsWith = pairsWith && ID_RE.test(pairsWith) ? pairsWith : '';
  const edition = payload.edition === 'color' ? 'color' : (payload.edition === 'gray' ? 'gray' : '');
  const paletteId = sanitizeInline(payload.paletteId, 48);
  const tiles = typeof payload.tiles === 'number' && payload.tiles >= 1 && payload.tiles <= 4 ? Math.floor(payload.tiles) : 0;

  const includeDiagnostics = Boolean(payload.includeDiagnostics);
  const diagnostics = includeDiagnostics ? sanitizeDiagnostics(payload.diagnostics) : null;

  // Build title
  const prefixMap = {
    'asset-request': '[Asset Request]',
    'asset-error': '[Asset Error]',
    'bug': '[Bug]',
    'other': '[Feedback]'
  };
  const titleCore = type === 'asset-error' && iconId && !summary.toLowerCase().includes(iconId)
    ? `${iconId}: ${summary}`
    : summary;
  const title = `${prefixMap[type]} ${titleCore}`.slice(0, 145);

  // Build labels
  const labels = ['user-report'];
  if (type === 'asset-request') labels.push('asset-request');
  else if (type === 'asset-error') labels.push('asset-error');
  else if (type === 'bug') labels.push('bug');
  else labels.push('feedback');
  if (subtype === 'search-alias') labels.push('search-alias');

  // Build clean Markdown body
  const metaRows = [
    ['Report type', subtype ? `\`${type}\` — ${SUBTYPE_LABELS[subtype] || subtype}` : `\`${type}\``]
  ];
  if (category) metaRows.push(['Category', `\`${category}\``]);
  if (iconId) {
    const viewBits = [];
    if (edition) viewBits.push(edition);
    if (paletteId) viewBits.push(`palette: ${paletteId}`);
    if (tiles > 1) viewBits.push(`${tiles}x tiled`);
    const suffix = viewBits.length ? ` (${viewBits.join(', ')})` : '';
    metaRows.push(['Target element', `\`${iconId}\`${suffix}`]);
  }
  if (partId) metaRows.push(['Target `#id` part', `\`#${partId}\``]);
  if (searchQuery) metaRows.push(['Search query', `\`${safeCodeBlock(searchQuery, 80)}\``]);
  if (type === 'asset-request' && wantTiling) metaRows.push(['Seamless tiling', 'Requested']);
  if (type === 'asset-request' && safePairsWith) metaRows.push(['Pairs / docks with', `\`${safePairsWith}\``]);
  if (reference) metaRows.push(['Reference / DOI', reference]);
  if (contact) metaRows.push(['Reporter (optional)', contact]);

  const lines = [
    '### Summary',
    '',
    sanitizeMarkdown(summary, MAX_SUMMARY_CHARS),
    '',
    '### Metadata',
    '',
    '| Field | Value |',
    '|---|---|',
    ...metaRows.map(([k, v]) => `| ${k} | ${String(v).replace(/\|/g, '\\|')} |`)
  ];

  if (details) {
    lines.push('', '### Details', '', details);
  }

  if (diagnostics) {
    const evCount = Array.isArray(diagnostics.events) ? diagnostics.events.length : 0;
    const jsonStr = safeCodeBlock(JSON.stringify(diagnostics, null, 2), MAX_LOG_JSON_CHARS);
    lines.push(
      '',
      '<details>',
      `<summary>Diagnostic log (${evCount} event${evCount === 1 ? '' : 's'})</summary>`,
      '',
      '```json',
      jsonStr,
      '```',
      '',
      '</details>'
    );
  }

  lines.push('', '---', '_Submitted via the in-app svgcase feedback & diagnostic reporter._');

  return {
    ok: true,
    issue: {
      title,
      body: lines.join('\n'),
      labels
    }
  };
}

function parseAllowedOrigins(env, reqUrl) {
  const set = new Set(DEFAULT_ALLOWED_ORIGINS);
  if (env && env.REPORT_ALLOWED_ORIGINS) {
    for (const part of String(env.REPORT_ALLOWED_ORIGINS).split(',')) {
      const o = part.trim().replace(/\/+$/, '');
      if (o) set.add(o);
    }
  }
  if (reqUrl && (reqUrl.hostname === 'localhost' || reqUrl.hostname === '127.0.0.1')) {
    set.add(reqUrl.origin);
  }
  return set;
}

function corsHeaders(allowedOrigin) {
  const h = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
  if (allowedOrigin) h['Access-Control-Allow-Origin'] = allowedOrigin;
  return h;
}

function jsonResponse(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: Object.assign(
      {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      },
      extraHeaders
    )
  });
}

function getClientIp(request) {
  const eoIp = request && request.eo && request.eo.ip;
  if (eoIp) return String(eoIp).trim();
  const headers = request.headers;
  const direct = headers.get('eo-connecting-ip')
    || headers.get('cf-connecting-ip')
    || headers.get('x-real-ip');
  if (direct) return direct.trim();
  const xff = headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  return 'unknown';
}

export function createReportHandler(options = {}) {
  const fetchImpl = options.fetch || globalThis.fetch;
  const nowImpl = options.now || (() => Date.now());
  const rateLimitMax = Number.isFinite(options.rateLimitMax) ? options.rateLimitMax : 5;
  const rateLimitWindowMs = Number.isFinite(options.rateLimitWindowMs) ? options.rateLimitWindowMs : 10 * 60 * 1000;
  const ipBuckets = new Map();

  function checkRateLimit(ip) {
    if (rateLimitMax <= 0) return { ok: true };
    const now = nowImpl();
    const cutoff = now - rateLimitWindowMs;
    if (ipBuckets.size > 1000) {
      for (const [k, list] of ipBuckets) {
        const kept = list.filter(t => t > cutoff);
        if (kept.length) ipBuckets.set(k, kept);
        else ipBuckets.delete(k);
      }
    }
    const prev = (ipBuckets.get(ip) || []).filter(t => t > cutoff);
    if (prev.length >= rateLimitMax) {
      const oldest = prev[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + rateLimitWindowMs - now) / 1000));
      ipBuckets.set(ip, prev);
      return { ok: false, retryAfterSec };
    }
    prev.push(now);
    ipBuckets.set(ip, prev);
    return { ok: true };
  }

  return async function handleReportRequest(request, env = {}) {
    const reqUrl = new URL(request.url);
    const allowedOrigins = parseAllowedOrigins(env, reqUrl);
    const origin = (request.headers.get('origin') || '').replace(/\/+$/, '');
    const originAllowed = !origin || allowedOrigins.has(origin) || origin === reqUrl.origin;
    const cors = corsHeaders(origin && originAllowed ? origin : '');

    if (request.method === 'OPTIONS') {
      if (!originAllowed) {
        return jsonResponse(403, { ok: false, code: 'FORBIDDEN_ORIGIN', message: 'Origin is not allowed.' });
      }
      return new Response(null, { status: 204, headers: cors });
    }

    const token = String((env && env.GITHUB_REPORT_TOKEN) || '').trim();
    const repo = String((env && env.GITHUB_REPORT_REPO) || 'JieqiangHe/svgcase').trim();
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
      return jsonResponse(500, { ok: false, code: 'INVALID_REPO', message: 'Invalid target repository configuration.' }, cors);
    }

    if (request.method === 'GET') {
      return jsonResponse(200, {
        ok: true,
        service: 'svgcase-report',
        configured: Boolean(token),
        repo,
        maxBodyBytes: MAX_BODY_BYTES
      }, cors);
    }

    if (request.method !== 'POST') {
      return jsonResponse(405, { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Use POST to submit a report.' }, cors);
    }

    if (!originAllowed) {
      return jsonResponse(403, { ok: false, code: 'FORBIDDEN_ORIGIN', message: 'Origin is not allowed.' });
    }

    const contentLen = Number(request.headers.get('content-length') || 0);
    if (contentLen > MAX_BODY_BYTES) {
      return jsonResponse(413, { ok: false, code: 'PAYLOAD_TOO_LARGE', message: 'Report payload exceeds 16 KB limit.' }, cors);
    }

    let rawText = '';
    try {
      rawText = await request.text();
    } catch (_) {
      return jsonResponse(400, { ok: false, code: 'READ_ERROR', message: 'Failed to read request body.' }, cors);
    }

    if (new TextEncoder().encode(rawText).byteLength > MAX_BODY_BYTES) {
      return jsonResponse(413, { ok: false, code: 'PAYLOAD_TOO_LARGE', message: 'Report payload exceeds 16 KB limit.' }, cors);
    }

    let payload;
    try {
      payload = JSON.parse(rawText);
    } catch (_) {
      return jsonResponse(400, { ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' }, cors);
    }

    const built = validateAndBuildIssue(payload);
    if (!built.ok) {
      return jsonResponse(built.status, { ok: false, code: built.code, message: built.message }, cors);
    }

    if (!token) {
      return jsonResponse(503, {
        ok: false,
        code: 'NOT_CONFIGURED',
        message: 'Direct report relay is not yet configured on this server. Use Open on GitHub or Copy report instead.'
      }, cors);
    }

    const ip = getClientIp(request);
    const rl = checkRateLimit(ip);
    if (!rl.ok) {
      return jsonResponse(
        429,
        {
          ok: false,
          code: 'RATE_LIMITED',
          retryAfterSec: rl.retryAfterSec,
          message: `Too many reports from this network. Please wait ${rl.retryAfterSec}s or open an issue directly on GitHub.`
        },
        Object.assign({ 'Retry-After': String(rl.retryAfterSec) }, cors)
      );
    }

    const apiUrl = `https://api.github.com/repos/${repo}/issues`;
    let ghRes;
    try {
      ghRes = await fetchImpl(apiUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Accept': 'application/vnd.github+json',
          'Content-Type': 'application/json; charset=utf-8',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'svgcase-report-relay/1.0'
        },
        body: JSON.stringify(built.issue)
      });
    } catch (_) {
      return jsonResponse(502, {
        ok: false,
        code: 'UPSTREAM_NETWORK',
        message: 'Could not reach GitHub API from relay. Please use Open on GitHub or Copy report.'
      }, cors);
    }

    if (!ghRes.ok) {
      let detail = '';
      try {
        const errJson = await ghRes.json();
        if (errJson && errJson.message) detail = String(errJson.message);
      } catch (_) {}
      const status = ghRes.status === 401 || ghRes.status === 403 ? 502 : 502;
      return jsonResponse(status, {
        ok: false,
        code: 'UPSTREAM_ERROR',
        upstreamStatus: ghRes.status,
        message: detail
          ? `GitHub API rejected the submission (${ghRes.status}: ${detail}).`
          : `GitHub API returned HTTP ${ghRes.status}.`
      }, cors);
    }

    let created = null;
    try {
      created = await ghRes.json();
    } catch (_) {}

    return jsonResponse(201, {
      ok: true,
      issueNumber: created && created.number ? created.number : null,
      issueUrl: created && created.html_url ? created.html_url : `https://github.com/${repo}/issues`,
      title: built.issue.title,
      labels: built.issue.labels
    }, cors);
  };
}
