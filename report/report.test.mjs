import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createReportHandler,
  validateAndBuildIssue,
  normalizeReference,
  sanitizeMarkdown,
  safeCodeBlock
} from './handler.mjs';

function makeReq(method, body, headers = {}, url = 'https://svgcase.svguest.online/report') {
  const init = {
    method,
    headers: Object.assign({ Origin: 'https://svgcase.svguest.online' }, headers)
  };
  if (body !== undefined) {
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
    if (!init.headers['Content-Type']) init.headers['Content-Type'] = 'application/json';
  }
  return new Request(url, init);
}

test('normalizeReference converts bare DOI and blocks javascript: URLs', () => {
  assert.equal(normalizeReference('10.1038/s41477-024-01234-5'), 'https://doi.org/10.1038/s41477-024-01234-5');
  assert.equal(normalizeReference('doi:10.1105/tpc.20.00123'), 'https://doi.org/10.1105/tpc.20.00123');
  assert.equal(normalizeReference('https://example.org/fig1'), 'https://example.org/fig1');
  assert.equal(normalizeReference('javascript:alert(1)'), '');
  assert.equal(normalizeReference('data:text/html,hi'), '');
});

test('sanitizeMarkdown escapes HTML and neutralizes @mentions', () => {
  const out = sanitizeMarkdown('Hi @octocat and <script>alert(1)</script> email a@b.com');
  assert.match(out, /`@octocat`/);
  assert.doesNotMatch(out, /<script>/);
  assert.match(out, /&lt;script&gt;/);
  assert.match(out, /a@b\.com/);
});

test('safeCodeBlock prevents triple-backtick fence breakout', () => {
  const out = safeCodeBlock('{"msg":"```\\n# injected"}');
  assert.doesNotMatch(out, /```/);
});

test('validateAndBuildIssue builds structured asset-request issue', () => {
  const res = validateAndBuildIssue({
    type: 'asset-request',
    subtype: 'tileable-strip',
    summary: '拟南芥花药横切面 / Arabidopsis anther cross-section',
    category: 'plant-anatomy',
    details: 'Need editable tapetum, epidermis, and pollen mother cells.',
    reference: '10.1038/s41477-024-01234-5',
    wantTiling: true,
    pairsWith: 'arabidopsis-flower',
    searchQuery: '拟南芥花药',
    openedMs: 5000
  });
  assert.equal(res.ok, true);
  assert.equal(res.issue.title, '[Asset Request] 拟南芥花药横切面 / Arabidopsis anther cross-section');
  assert.deepEqual(res.issue.labels, ['user-report', 'asset-request']);
  assert.match(res.issue.body, /`plant-anatomy`/);
  assert.match(res.issue.body, /https:\/\/doi\.org\/10\.1038\/s41477-024-01234-5/);
  assert.match(res.issue.body, /`arabidopsis-flower`/);
  assert.match(res.issue.body, /`拟南芥花药`/);
});

test('validateAndBuildIssue builds asset-error issue with icon + part + search-alias label', () => {
  const res = validateAndBuildIssue({
    type: 'asset-error',
    subtype: 'search-alias',
    summary: 'Missing Chinese alias for thylakoid',
    iconId: 'chloroplast',
    partId: 'thylakoid-stack-1',
    edition: 'color',
    paletteId: 'herbarium',
    tiles: 1,
    details: 'Searching 类囊体堆叠 does not highlight this part.',
    openedMs: 4000
  });
  assert.equal(res.ok, true);
  assert.equal(res.issue.title, '[Asset Error] chloroplast: Missing Chinese alias for thylakoid');
  assert.deepEqual(res.issue.labels, ['user-report', 'asset-error', 'search-alias']);
  assert.match(res.issue.body, /`chloroplast` \(color, palette: herbarium\)/);
  assert.match(res.issue.body, /`#thylakoid-stack-1`/);
});

test('validateAndBuildIssue builds bug issue with collapsible diagnostics', () => {
  const res = validateAndBuildIssue({
    type: 'bug',
    subtype: 'embed-svguest',
    summary: 'Drag drop stalls in narrow sidebar',
    details: 'Dragging chloroplast from embed sidebar does not place it.',
    includeDiagnostics: true,
    diagnostics: {
      env: { version: '1.2.4', host: 'svgcase.svguest.online', mode: 'embed', theme: 'dark', viewport: '360x720', dpr: 2 },
      state: { category: 'cells-membranes', query: 'chloro', selectedId: 'chloroplast', edition: 'color', page: 1 },
      events: [{ t: '+1.2s', kind: 'error', msg: 'Pointer capture failed ```breakout' }]
    },
    openedMs: 4500
  });
  assert.equal(res.ok, true);
  assert.deepEqual(res.issue.labels, ['user-report', 'bug']);
  assert.match(res.issue.body, /<summary>Diagnostic log \(1 event\)<\/summary>/);
  assert.match(res.issue.body, /Pointer capture failed ` ` `breakout/);
});

test('validateAndBuildIssue rejects honeypot, fast submit, and invalid iconId', () => {
  assert.equal(validateAndBuildIssue({ type: 'bug', summary: 'hi', details: 'desc here', website: 'http://spam.invalid' }).code, 'SPAM_REJECTED');
  assert.equal(validateAndBuildIssue({ type: 'bug', summary: 'hi', details: 'desc here', openedMs: 200 }).code, 'TOO_FAST');
  assert.equal(validateAndBuildIssue({ type: 'asset-error', summary: 'err', details: 'desc here', iconId: '../etc/passwd', openedMs: 3000 }).code, 'INVALID_ICON_ID');
});

test('createReportHandler handles CORS, health check, unconfigured relay, GitHub creation, and rate limiting', async () => {
  let captured = null;
  let clock = 1_700_000_000_000;
  const mockFetch = async (url, init) => {
    captured = { url, init };
    return new Response(JSON.stringify({ number: 42, html_url: 'https://github.com/JieqiangHe/svgcase/issues/42' }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' }
    });
  };
  const handler = createReportHandler({ fetch: mockFetch, now: () => clock, rateLimitMax: 2, rateLimitWindowMs: 60_000 });

  // OPTIONS allowed origin (GitHub Pages cross-origin)
  const optOk = await handler(makeReq('OPTIONS', undefined, { Origin: 'https://jieqianghe.github.io' }), {});
  assert.equal(optOk.status, 204);
  assert.equal(optOk.headers.get('Access-Control-Allow-Origin'), 'https://jieqianghe.github.io');

  // OPTIONS blocked unknown origin
  const optBad = await handler(makeReq('OPTIONS', undefined, { Origin: 'https://evil.example' }), {});
  assert.equal(optBad.status, 403);

  // GET health check
  const health = await handler(makeReq('GET'), { GITHUB_REPORT_TOKEN: 'ghp_test' });
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), {
    ok: true,
    service: 'svgcase-report',
    configured: true,
    repo: 'JieqiangHe/svgcase',
    maxBodyBytes: 16384
  });

  // POST without token -> 503 NOT_CONFIGURED
  const noTok = await handler(makeReq('POST', {
    type: 'asset-request',
    summary: 'Arabidopsis silique',
    openedMs: 3000
  }), {});
  assert.equal(noTok.status, 503);
  assert.equal((await noTok.json()).code, 'NOT_CONFIGURED');

  // POST with token -> 201 Created
  const ok1 = await handler(makeReq('POST', {
    type: 'asset-request',
    summary: 'Arabidopsis silique',
    openedMs: 3000
  }, { 'eo-connecting-ip': '1.2.3.4' }), { GITHUB_REPORT_TOKEN: 'ghp_test_token' });
  assert.equal(ok1.status, 201);
  const body1 = await ok1.json();
  assert.equal(body1.issueNumber, 42);
  assert.equal(body1.issueUrl, 'https://github.com/JieqiangHe/svgcase/issues/42');
  assert.equal(captured.url, 'https://api.github.com/repos/JieqiangHe/svgcase/issues');
  assert.equal(captured.init.headers.Authorization, 'Bearer ghp_test_token');

  // Second request allowed, third rate-limited
  const ok2 = await handler(makeReq('POST', {
    type: 'other',
    subtype: 'general',
    summary: 'Great library',
    details: 'Would love more crop roots.',
    openedMs: 3000
  }, { 'eo-connecting-ip': '1.2.3.4' }), { GITHUB_REPORT_TOKEN: 'ghp_test_token' });
  assert.equal(ok2.status, 201);

  const rl3 = await handler(makeReq('POST', {
    type: 'other',
    subtype: 'general',
    summary: 'Third request',
    details: 'Should be throttled.',
    openedMs: 3000
  }, { 'eo-connecting-ip': '1.2.3.4' }), { GITHUB_REPORT_TOKEN: 'ghp_test_token' });
  assert.equal(rl3.status, 429);
  assert.equal((await rl3.json()).code, 'RATE_LIMITED');

  // After window expires, allowed again
  clock += 61_000;
  const ok4 = await handler(makeReq('POST', {
    type: 'other',
    subtype: 'general',
    summary: 'After cooldown',
    details: 'Should succeed now.',
    openedMs: 3000
  }, { 'eo-connecting-ip': '1.2.3.4' }), { GITHUB_REPORT_TOKEN: 'ghp_test_token' });
  assert.equal(ok4.status, 201);
});

test('createReportHandler rejects oversized body', async () => {
  const handler = createReportHandler();
  const huge = JSON.stringify({ type: 'bug', summary: 'x', details: 'a'.repeat(20000), openedMs: 3000 });
  const res = await handler(makeReq('POST', huge), { GITHUB_REPORT_TOKEN: 'tok' });
  assert.equal(res.status, 413);
  assert.equal((await res.json()).code, 'PAYLOAD_TOO_LARGE');
});

test('validateAndBuildIssue accepts ai-ml category for asset requests', () => {
  const res = validateAndBuildIssue({
    type: 'asset-request',
    summary: 'Speculative decoding draft-target schematic',
    category: 'ai-ml',
    searchQuery: 'speculative decoding',
    openedMs: 3500
  });
  assert.equal(res.ok, true);
  assert.match(res.issue.body, /\| Category \| `ai-ml` \|/);
});
