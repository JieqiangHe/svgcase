import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync, constants } from 'node:zlib';

import '../../catalog-core.js';
import { createSvgcaseMcpServer, prepareBundledIndex } from '../core.mjs';
import { createHttpAssetLoader, createStreamableHttpHandler } from '../http-handler.mjs';
import { hydrateFigureSvg } from '../hydrate.mjs';
import { createNodeMcpServer } from '../http-server.mjs';
import { unpackLeafBoxes, unpackSearch } from '../postings.mjs';
import { decodeAssetBytes, unpackBytes, unpackAssetBlock } from '../unpack-assets.mjs';
import { blockOf, blocks, blockSizes } from '../edge-assets.mjs';
import { mcpIndex as bundledCatalog } from '../edge-catalog.mjs';
import { createFsLoader } from '../stdio.mjs';
// Load the actual EdgeOne .js entry as ESM, including under Node without syntax detection.
const entry = new URL('../../edge-functions/mcp.js', import.meta.url);
const source = fs.readFileSync(entry, 'utf8').replace('../mcp/edge.mjs', new URL('../mcp/edge.mjs', entry).href);
const { onRequest: edgeOnRequest } = await import('data:text/javascript,' + encodeURIComponent(source));

const CORE = globalThis.SVGCASE_CORE;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_DIR = path.resolve(__dirname, '..', '..');

const server = createSvgcaseMcpServer(createFsLoader(REPO_DIR));
const ICON_COUNT = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'manifest.json'), 'utf8')).length;

test('isomorphic catalog-core matches every icons-color/*.svg byte-for-byte', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'manifest.json'), 'utf8'));
  assert.ok(manifest.length >= 546);
  const catalog = new Map(bundledCatalog.icons.map(icon => [icon.id, icon]));
  const packed = blocks.map((s, i) => unpackAssetBlock(s, blockSizes[i], catalog));
  for (const [i, block] of packed.entries()) {
    if (Object.keys(block).length > 1) assert.ok(blockSizes[i] <= 524288, 'Oversized shared asset block ' + i);
  }
  assert.equal(Object.keys(blockOf).length, manifest.length);
  // Part order breaks ties in the catalog. Palette maps can use a different order.
  const partOrders = m => [m.description.parts, ...m.palettes.map(p => p.fills)].map(Object.keys);
  for (const item of manifest) {
    const gray = fs.readFileSync(path.join(REPO_DIR, 'icons', `${item.id}.svg`), 'utf8');
    const col = fs.readFileSync(path.join(REPO_DIR, 'icons-color', `${item.id}.svg`), 'utf8');
    const meta = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'meta', `${item.id}.json`), 'utf8'));
    const decoded = packed[blockOf[item.id]][item.id];
    assert.deepEqual(decoded, [gray, meta], item.id);
    assert.notEqual(decoded[1].aliases, catalog.get(item.id).aliases);
    assert.deepEqual(partOrders(decoded[1]), partOrders(meta), item.id);
    const rendered = CORE.applyPaletteToSvg(gray, meta.palettes[0].fills);
    assert.equal(rendered, col, `Color render mismatch on ${item.id}`);
    const flat = CORE.flattenSvgClassesToInline(rendered, { idPrefix: 'p_' });
    assert.ok(!flat.includes('<style'), `Leftover <style> on ${item.id}`);
    assert.ok(!flat.includes(' class="'), `Leftover class attr on ${item.id}`);
    assert.ok(flat.includes(`id="p_${item.id}"`), `Missing prefixed root id on ${item.id}`);
  }
});

test('SVG Case tonal outline and color conversion match DESIGN.md', () => {
  assert.equal(CORE.tonalOutline('#c1dcc9'), '#38764a');
  assert.equal(CORE.tonalOutline('#e3caba'), '#834d2a');
  assert.equal(CORE.tonalOutline('#c0cedd'), '#365678');
  assert.equal(CORE.tonalOutline('#ebedef'), '#4c5c6c');

  const exact = CORE.remapToMineralToken('#c1dcc9');
  assert.equal(exact.exactToken, true);
  assert.equal(exact.tokenName, 'green-2');

  const snapped = CORE.remapToMineralToken('#f97316');
  assert.equal(snapped.exactToken, false);
  assert.equal(snapped.family, 'orange');
  assert.ok(CORE.MINERAL_TOKEN_SET.has(snapped.token));
});

test('MCP initialize, notifications, ping, batch, and errors follow JSON-RPC 2.0', async () => {
  const init = await server.handleJsonRpc({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-06-18', clientInfo: { name: 'test', version: '1.0' } }
  });
  assert.equal(init.status, 200);
  assert.equal(init.body.result.protocolVersion, '2025-06-18');
  assert.equal(init.body.result.serverInfo.name, 'svgcase');
  assert.ok(init.body.result.instructions.includes('data-svgcase-ref'));

  const notif = await server.handleJsonRpc({ jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.equal(notif.status, 202);
  assert.equal(notif.body, null);

  const ping = await server.handleJsonRpc({ jsonrpc: '2.0', id: 2, method: 'ping' });
  assert.deepEqual(ping.body.result, {});

  const missing = await server.handleJsonRpc({ jsonrpc: '2.0', id: 3, method: 'unknown/method' });
  assert.equal(missing.body.error.code, -32601);

  const batch = await server.handleJsonRpc([
    { jsonrpc: '2.0', id: 10, method: 'ping' },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 11, method: 'tools/list' }
  ]);
  assert.equal(batch.status, 200);
  assert.equal(batch.body.length, 2);
  assert.equal(batch.body[1].result.tools.length, 7);
});

test('search_icons and batch_search_icons handle EN, ZH, #part, and tileable filters', async () => {
  const zh = await server.callTool('search_icons', { query: '叶绿体', limit: 5 });
  assert.ok(!zh.isError);
  assert.equal(zh.structuredContent.results[0].id, 'chloroplast');
  assert.equal(zh.structuredContent.results[0].bbox.length, 4);
  assert.ok(zh.structuredContent.results[0].aspect > 1);

  const part = await server.callTool('search_icons', { query: '#granum', limit: 5 });
  assert.ok(part.structuredContent.results.some(r => r.id === 'chloroplast'));
  assert.ok(part.structuredContent.results[0].matched_parts.length > 0);

  const tile = await server.callTool('search_icons', { tileable_only: true, limit: 25 });
  assert.equal(tile.structuredContent.total, 15);
  assert.ok(tile.structuredContent.results.every(r => r.tileable));
  assert.ok(tile.structuredContent.results.some(r => r.id === 'membrane-bilayer'));
  assert.ok(tile.structuredContent.results.some(r => r.id === 'cell-wall-pm-track'));

  const batch = await server.callTool('batch_search_icons', {
    queries: ['chloroplast', '盐碱土', '质子泵', 'vacuole'],
    limit_per_query: 2
  });
  assert.equal(batch.structuredContent.count, 4);
  assert.equal(batch.structuredContent.results_by_query['chloroplast'].hits[0].id, 'chloroplast');
  assert.ok(batch.structuredContent.results_by_query['盐碱土'].hits.length > 0);
});

test('get_icon_details returns full parts/palettes and fuzzy did_you_mean for unknown IDs', async () => {
  const res = await server.callTool('get_icon_details', { ids: ['chloroplast', 'soil-saline', 'chloroplst-typo'] });
  assert.ok(!res.isError);
  assert.equal(res.structuredContent.icons.length, 2);
  assert.ok(res.structuredContent.icons[0].parts['outer-envelope']);
  assert.equal(res.structuredContent.icons[1].tiling.step, 216);
  assert.equal(res.structuredContent.not_found.length, 1);
  assert.equal(res.structuredContent.not_found[0].id, 'chloroplst-typo');
});

test('render_icon_svg handles mono, overrides, tiling, inline CSS, and strip_outer_svg', async () => {
  const res = await server.callTool('render_icon_svg', {
    id: 'soil-saline',
    edition: 'color',
    palette: 'coastal-saline-soil',
    overrides: { 'crust-body': '#f7f2e3' },
    tiles: 3,
    css_mode: 'inline',
    id_prefix: 'figA_',
    strip_outer_svg: true
  });
  assert.ok(!res.isError);
  const data = res.structuredContent;
  assert.equal(data.tiles, 3);
  assert.equal(data.viewBox, '18 74 652 144');
  assert.ok(data.svg.startsWith('<g '));
  assert.ok(!data.svg.includes('<style'));
  assert.ok(data.svg.includes('data-svgcase="soil-saline"'));
  assert.ok(data.svg.includes('data-svgcase-tiles="3"'));
  assert.ok(data.svg.includes('id="figA_soil-saline-tiled-3x"'));
  assert.ok(data.svg.includes('fill="#f7f2e3"'));

  const cp = await server.callTool('render_icon_svg', {
    id: 'chloroplast',
    edition: 'color',
    overrides: { 'outer-envelope': '#c1dcc9' },
    css_mode: 'inline'
  });
  assert.ok(!cp.isError);
  assert.ok(cp.structuredContent.svg.includes('fill="#c1dcc9"'));
  assert.ok(cp.structuredContent.svg.includes(`stroke="${CORE.tonalOutline('#c1dcc9')}"`));
});

test('hydrate_figure_svg assembles multi-icon composite figure with zero ID/CSS collisions and optical stroke guard', async () => {
  const inputSvg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="180mm" height="120mm" viewBox="0 0 1800 1200">',
    '  <rect id="bg" x="0" y="0" width="1800" height="1200" fill="#ffffff" />',
    '  <g id="slot_cp1" data-svgcase-ref="chloroplast" data-box="100 100 320 220" data-overrides=\'{"starch-granule":"#f7f2e3"}\' />',
    '  <g id="slot_cp2" data-svgcase-ref="chloroplast" data-edition="mono" data-box="500 100 320 220" data-flip="x" />',
    '  <g id="slot_soil" data-svgcase-ref="soil-saline" data-tiles="3" data-box="100 850 1200 220" />',
    '  <g id="slot_prom" data-svgcase-ref="promoter" data-fit="canvas" data-box="100 500 200 200" />',
    '  <g id="slot_exon" data-svgcase-ref="exon" data-fit="canvas" data-box="300 500 200 200" />',
    '  <g id="slot_tiny" data-svgcase-ref="mark-methyl" data-box="900 150 36 36" />',
    '  <g id="slot_alias" data-svgcase-ref="DNA" data-box="1050 100 140 280" />',
    '  <g id="slot_miss" data-svgcase-ref="totally-nonexistent-organelle-xyz" data-box="1300 100 180 180" />',
    '</svg>'
  ].join('\n');

  const res = await server.callTool('hydrate_figure_svg', { svg: inputSvg });
  assert.ok(!res.isError);
  const out = res.structuredContent;
  assert.equal(out.resolved.length, 7);
  assert.deepEqual(out.missing, ['totally-nonexistent-organelle-xyz']);
  assert.ok(out.warnings.some(w => w.includes('Auto-resolved')));
  assert.ok(out.credits && out.credits.count === 6);
  assert.ok(!out.svg.includes('<style'));
  assert.ok(!out.svg.includes('data-svgcase-ref='));
  assert.ok(out.svg.includes('data-svgcase="chloroplast"'));
  assert.ok(out.svg.includes('data-svgcase-missing="totally-nonexistent-organelle-xyz"'));

  // Tiny mark-methyl (36 units = 3.6mm) must trigger optical stroke boost (> 1)
  const tinySlot = out.resolved.find(r => r.slotId === 'slot_tiny');
  assert.ok(tinySlot.strokeScale > 1.5, `Expected optical strokeScale > 1.5, got ${tinySlot.strokeScale}`);

  // Verify zero duplicate IDs across entire hydrated composite SVG
  const ids = [...out.svg.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(ids.length, new Set(ids).size, 'Duplicate IDs detected in hydrated composite SVG');
});

test('MCP advertises SVG Case names and accepts earlier requests', async () => {
  const listed = await server.handleJsonRpc(['tools/list', 'prompts/list', 'resources/list'].map(
    (method, id) => ({ jsonrpc: '2.0', method, id })
  ));
  const [{ tools }, { prompts }, { resources }] = listed.body.map(r => r.result);
  assert.doesNotMatch(JSON.stringify([tools, prompts, resources]), /mineral|herbarium/i);
  assert.ok(tools.some(t => t.name === 'validate_svg'));
  assert.ok(prompts.some(p => p.name === 'draw_svgcase_element'));
  const validation = { mode: 'tonal_outline', colors: ['#c1dcc9'] };
  assert.deepEqual(await server.callTool('validate_svg', validation),
    await server.callTool('validate_mineral_plate_svg', validation));
  const brief = { entity: 'leaf' };
  const prompt = await server.getPrompt('draw_svgcase_element', brief);
  assert.deepEqual(prompt, await server.getPrompt('draw_mineral_plate_element', brief));
  assert.match(prompt.messages[0].content.text, /Use validate_svg/);
  for (const [current, old] of [['drawing-prompt', 'mineral-plate-prompt'], ['design', 'mineral-plate-design']]) {
    const uri = 'svgcase://guide/' + current;
    assert.ok(resources.some(r => r.uri === uri));
    const doc = (await server.readResource(uri)).contents[0];
    assert.equal(doc.uri, uri);
    assert.equal(doc.text, (await server.readResource('svgcase://guide/' + old)).contents[0].text);
    assert.doesNotMatch(doc.text, /Mineral Plate|Herbarium/i);
  }
  const overview = async section => (await server.callTool('list_catalog_overview', { section })).structuredContent;
  const colors = await overview('color_tokens');
  assert.equal(colors.paletteName, 'SVG Case');
  assert.deepEqual(colors.tokens, (await overview('mineral_tokens')).tokens);
});

test('catalog overview, SVG validation, resources and prompts work', async () => {
  for (const section of ['categories', 'tileable', 'port_families', 'color_tokens', 'mineral_tokens', 'stats']) {
    const res = await server.callTool('list_catalog_overview', { section });
    assert.ok(!res.isError);
    assert.equal(res.structuredContent.section, section);
  }

  const goodMono = fs.readFileSync(path.join(REPO_DIR, 'icons', 'chloroplast.svg'), 'utf8');
  const valOk = await server.callTool('validate_svg', { mode: 'validate', svg: goodMono, edition: 'mono' });
  assert.equal(valOk.structuredContent.valid, true);

  const badSvg = '<svg viewBox="0 0 256 256"><g id="bad"><linearGradient id="g1"/><path id="p1" transform="scale(2)" d="M10.555 20 L30 40"/></g></svg>';
  const valBad = await server.callTool('validate_mineral_plate_svg', { mode: 'validate', svg: badSvg });
  assert.equal(valBad.structuredContent.valid, false);
  assert.ok(valBad.structuredContent.errors.length >= 3);

  const tonal = await server.callTool('validate_mineral_plate_svg', { mode: 'tonal_outline', colors: ['#c1dcc9', '#c0cedd'] });
  assert.equal(tonal.structuredContent.results[0].tonalOutline, '#38764a');

  const promptDoc = await server.readResource('svgcase://guide/mineral-plate-prompt');
  assert.ok(promptDoc.contents[0].text.startsWith('# SVG Case drawing prompt'));
  const iconRes = await server.readResource('svgcase://icon/chloroplast/meta');
  assert.equal(JSON.parse(iconRes.contents[0].text).id, 'chloroplast');

  const prompt = await server.getPrompt('compose_scientific_figure', { topic: 'salt stress in rice' });
  assert.ok(prompt.messages[0].content.text.includes('batch_search_icons'));
});

test('stdio CLI responds over real stdin/stdout JSON-RPC', async () => {
  const child = spawn(process.execPath, [path.join(REPO_DIR, 'mcp', 'stdio.mjs')], {
    stdio: ['pipe', 'pipe', 'pipe']
  });
  let stderr = '';
  child.stderr.on('data', chunk => { stderr += chunk.toString(); });

  const responses = [];
  const done = new Promise((resolve, reject) => {
    let buf = '';
    child.stdout.on('data', chunk => {
      buf += chunk.toString();
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const line of lines) {
        if (line.trim()) responses.push(JSON.parse(line));
      }
      if (responses.length >= 2) resolve();
    });
    child.on('error', reject);
    setTimeout(() => reject(new Error('stdio timeout')), 5000);
  });

  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }) + '\n');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'search_icons', arguments: { query: '水稻', limit: 3 } } }) + '\n');
  child.stdin.end();

  await done;
  child.kill();
  assert.equal(stderr, '');
  assert.equal(responses[0].id, 1);
  assert.equal(responses[0].result.serverInfo.name, 'svgcase');
  assert.equal(responses[1].id, 2);
  assert.ok(responses[1].result.structuredContent.results.some(r => r.id.includes('rice')));
});

test('Streamable HTTP server & EdgeOne Function handle CORS, GET card, POST JSON/SSE, and 202 notifications', async () => {
  const httpSrv = createNodeMcpServer(REPO_DIR);
  await new Promise(resolve => httpSrv.listen(0, '127.0.0.1', resolve));
  const { port } = httpSrv.address();
  const baseUrl = `http://127.0.0.1:${port}/mcp`;

  try {
    const opt = await fetch(baseUrl, { method: 'OPTIONS' });
    assert.equal(opt.status, 204);
    assert.equal(opt.headers.get('access-control-allow-origin'), '*');

    const card = await fetch(baseUrl, { method: 'GET' });
    assert.equal(card.status, 200);
    const cardJson = await card.json();
    assert.equal(cardJson.name, 'svgcase');
    assert.equal(cardJson.stateless, true);

    const notif = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })
    });
    assert.equal(notif.status, 202);

    const callRes = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 7,
        method: 'tools/call',
        params: { name: 'search_icons', arguments: { query: 'mitochondrion', limit: 2 } }
      })
    });
    assert.equal(callRes.status, 200);
    const callJson = await callRes.json();
    assert.equal(callJson.result.structuredContent.results[0].id, 'mitochondrion');

    const sseRes = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 8, method: 'ping' })
    });
    assert.equal(sseRes.status, 200);
    assert.ok(sseRes.headers.get('content-type').includes('text/event-stream'));
    const sseText = await sseRes.text();
    assert.ok(sseText.includes('event: message') && sseText.includes('"id":8'));

    const badJson = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-json'
    });
    assert.equal(badJson.status, 400);
  } finally {
    await new Promise(resolve => httpSrv.close(resolve));
  }

  // Test EdgeOne Function wrapper with mocked fetch serving repo files
  const origFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push(url);
    assert.ok(options.signal instanceof AbortSignal);
    const rel = new URL(url).pathname.replace(/^\/+/, '');
    const full = path.join(REPO_DIR, rel);
    if (!fs.existsSync(full)) return new Response('Not Found', { status: 404 });
    return new Response(fs.readFileSync(full, 'utf8'), { status: 200 });
  };
  try {
    const edgeReq = new Request('https://svgcase.svguest.online/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 99,
        method: 'tools/call',
        params: { name: 'list_catalog_overview', arguments: { section: 'stats' } }
      })
    });
    const edgeRes = await edgeOnRequest({ request: edgeReq, env: {} });
    assert.equal(edgeRes.status, 200);
    const edgeBody = await edgeRes.json();
    assert.equal(edgeBody.result.structuredContent.totalIcons, ICON_COUNT);
    const tool = async (name, args, env = {}) => {
      const request = new Request(edgeReq.url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
      const result = await (await edgeOnRequest({ request, env })).json();
      return result.result.structuredContent;
    };
    assert.equal((await tool('search_icons', { query: '#granum' })).results[0].id, 'chloroplast');
    const seedling = await tool('search_icons', { series: 'broadleaf-plant', stage: 'seedling', detail: 'detailed' });
    assert.deepEqual(seedling.results.map(item => item.id), ['plant-seedling-detailed']);
    const transcript = await tool('render_icon_svg', { id: 'mrna-mobile', fit: 'bbox' });
    assert.equal(transcript.viewBox, '18 104 220 49');
    const research = await tool('batch_search_icons', { queries: ['多组学整合', 'RNA 结合蛋白', 'deep learning'] });
    assert.equal(research.results_by_query['多组学整合'].hits[0].id, 'multiomics-integration');
    assert.equal(research.results_by_query['RNA 结合蛋白'].hits[0].id, 'rna-binding-rrm');
    assert.equal(research.results_by_query['deep learning'].hits[0].id, 'neural-network-deep');
    const batch = await tool('batch_search_icons', { queries: ['CAX1', 'RNA-seq'] });
    assert.equal(batch.results_by_query['RNA-seq'].hits[0].id, 'strand-specific-rnaseq');
    assert.equal(batch.missing_guidance[0].archetype.id, batch.results_by_query.CAX1.missing_guidance.archetype.id);
    assert.deepEqual(requests, []);
    // A configured asset base still selects the HTTP path, even for the same URL.
    const env = { SVGCASE_ASSET_BASE: new URL(edgeReq.url).origin };
    assert.ok((await tool('render_icon_svg', { id: 'chloroplast' }, env)).svg);
    assert.equal(requests.length, 2);
    assert.ok(requests.every(url => /\/(icons|meta)\/chloroplast\./.test(url)));
  } finally {
    globalThis.fetch = origFetch;
  }
});

// Count reads of the lazy blocks independently of their text encoding.
function watchAssetReads(t) {
  const read = t.mock.fn();
  const original = Object.getOwnPropertyDescriptors(blocks);
  blocks.forEach((value, index) => {
    Object.defineProperty(blocks, index, {
      configurable: true, enumerable: true,
      get() { read(index); return value; },
      set(next) { value = next; }
    });
  });
  t.after(() => Object.defineProperties(blocks, original));
  return read;
}

test('EdgeOne serves SVG Chat from the bundle when both HTTP origins return 504', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 504 }));
  const read = watchAssetReads(t);
  const url = 'https://offline.test/mcp';
  const call = (id, name, args) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });
  async function post(payload, env = {}) {
    const request = new Request(url, { method: 'POST', body: JSON.stringify(payload) });
    const response = await edgeOnRequest({ request, env });
    assert.equal(response.status, 200);
    return response.json();
  }
  const stats = await post(call(1, 'list_catalog_overview', { section: 'stats' }));
  assert.equal(stats.result.structuredContent.totalIcons, ICON_COUNT);
  const query = await post(call(2, 'batch_search_icons', { queries: ['chloroplast'], limit_per_query: 3 }));
  assert.equal(query.result.structuredContent.results_by_query.chloroplast.hits[0].id, 'chloroplast');
  assert.equal(read.mock.callCount(), 0);

  const render = (id, i) => call(i + 1, 'render_icon_svg', {
    id, edition: 'color', harmonize_tokens: true, tiles: 1,
    css_mode: 'inline', strip_outer_svg: false, include_attribution: true
  });
  const ids = ['chloroplast', 'nucleus', 'soil-saline', 'prc1-canonical'];
  const batch = ids.map(render);
  Object.assign(batch[2].params.arguments, { tiles: 3, overrides: { 'crust-body': '#f7f2e3' } });
  Object.assign(batch[3].params.arguments, { edition: 'mono', harmonize_tokens: false });
  const expected = (await server.handleJsonRpc(batch)).body;
  assert.ok(expected[3].result.structuredContent.attribution.length);
  assert.deepEqual(await post(batch), expected);
  assert.deepEqual(await post(batch), expected);
  assert.deepEqual(read.mock.calls.map(c => c.arguments[0]).sort(), [...new Set(ids.map(id => blockOf[id]))].sort());

  // Check all icons with the four-item batch size and defaults used by svguest.
  const all = Object.keys(blockOf);
  for (let i = 0; i < all.length; i += 4) {
    const group = all.slice(i, i + 4);
    const renders = group.map(render);
    const result = await post(renders);
    for (const r of result) assert.ok(!r.result.isError && r.result.structuredContent.svg);
    assert.deepEqual(result, (await server.handleJsonRpc(renders)).body);
    const detail = call(5, 'get_icon_details', { ids: group });
    assert.deepEqual(await post(detail), (await server.handleJsonRpc(detail)).body);
  }
  assert.equal(fetch.mock.callCount(), 0);

  // Reproduce two per-item failures with the original loader at HTTP 200.
  fetch.mock.mockImplementation(async url => {
    const pathName = new URL(url).pathname.replace(/^\/svgcase\//, '/');
    if (pathName === '/icons/chloroplast.svg' || pathName === '/meta/nucleus.json') {
      return new Response('', { status: 504 });
    }
    return new Response(fs.readFileSync(path.join(REPO_DIR, pathName)));
  });
  const remote = await post(batch, { SVGCASE_ASSET_BASE: new URL(url).origin });
  assert.deepEqual(remote.filter(r => r.result.isError).map(r => r.id), [1, 2]);
  assert.match(remote[0].result.structuredContent.error, /HTTP 504 .*icons\/chloroplast\.svg/);
  assert.match(remote[1].result.structuredContent.error, /HTTP 504 .*meta\/nucleus\.json/);
});

test('EdgeOne works without Web Streams and retries corrupt asset blocks after HTTP fallback', async t => {
  const { onRequest } = await import('../edge.mjs?fallback');
  const fetch = t.mock.method(globalThis, 'fetch', async url =>
    new Response(fs.readFileSync(path.join(REPO_DIR, new URL(url).pathname))));
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call',
    params: { name: 'render_icon_svg', arguments: { id: 'nucleus' } } });
  async function render(host) {
    const request = new Request('https://' + host + '.test/mcp', { method: 'POST', body });
    const res = await (await onRequest({ request })).json();
    assert.ok(res.result.structuredContent.svg);
  }
  const original = globalThis.DecompressionStream;
  const n = blockOf.nucleus;
  const saved = blocks[n];
  try {
    globalThis.DecompressionStream = undefined;
    blocks[n] = 'AAAA';
    await render('broken');
    assert.equal(fetch.mock.callCount(), 2);
    blocks[n] = saved;
    const read = watchAssetReads(t);
    await render('broken');
    assert.equal(read.mock.callCount(), 1);
    await render('warm');
    assert.equal(read.mock.callCount(), 1);
    assert.equal(fetch.mock.callCount(), 2);
  } finally {
    blocks[n] = saved;
    globalThis.DecompressionStream = original;
  }
});

test('Edge discovery records survive compression within the combined data budget', async () => {
  const { mcpIndex } = await import('../edge-index.mjs');
  assert.deepEqual(mcpIndex, JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'mcp-index.json'), 'utf8')));
  const modules = ['edge-catalog', 'edge-index', 'edge-assets', 'geometry'];
  const sizes = modules.map(name => fs.statSync(path.join(REPO_DIR, 'mcp', name + '.mjs')).size);
  assert.ok(sizes.reduce((sum, size) => sum + size, 0) <= 4_500_000);
});

test('Edge prefix rows retain every part ID and support repeated and out-of-order lookups', async () => {
  const { searchIndex } = await import('../edge-index.mjs');
  const original = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'search-index.json'), 'utf8'));
  for (const [i, icon] of bundledCatalog.icons.entries()) {
    const parts = Object.keys(original[icon.id].p || {});
    assert.deepEqual(searchIndex._postings.parts[i], parts, icon.id);
    assert.equal(searchIndex._postings.rows[i], parts.join(' '), icon.id);
  }
  const rows = Object.freeze(['!leaf-1 (2', '']);
  const alphabet = '!#$%&()*+,-./:';
  // Prefix lengths 0 and 5 in the ID row, 0 and 1 in the suffix row.
  const lexicon = ['bud lea', '!\n!f #y', 'prefix'];
  const index = unpackSearch([{ id: 'a' }, { id: 'b' }], lexicon, rows, '\n ', '!\n$ %', alphabet);
  assert.deepEqual(index._postings.parts, [['leaf-1', 'leaf-2'], []]);
  for (const word of ['leafy', 'bud', 'leaf', 'leafy']) {
    const hits = [];
    index._postings.lookup(word, (...hit) => hits.push(hit));
    assert.equal(hits.filter(hit => hit[3]).length, 1, word);
  }
});

test('Base85 asset blocks decode full and partial groups and reject malformed data', () => {
  for (const [text, raw] of [['', ''], ['VE', 'a'], ['VPX', 'ab'], ['VPaz', 'abc'],
    ['VPa!s', 'abcd'], ['VPa!sWd', 'abcde']]) {
    assert.deepEqual(Buffer.from(decodeAssetBytes(text)), Buffer.from(raw));
  }
  assert.deepEqual([...decodeAssetBytes('|NsC0')], [255, 255, 255, 255]);
  for (const data of ['0', '00 00', '00π00', '~~~~~']) assert.throws(() => decodeAssetBytes(data));
});

test('asset decoder matches Node for every catalog block and handles stored and fixed blocks', () => {
  for (const [n, block] of blocks.entries()) {
    const bytes = decodeAssetBytes(block);
    assert.ok(inflateSync(bytes).equals(unpackBytes(bytes, blockSizes[n])));
  }
  const raw = Buffer.from('abcπabcπ'.repeat(18000));
  for (const options of [{level: 0}, {strategy: constants.Z_FIXED}, {level: 9}]) {
    const bytes = deflateSync(raw, options);
    assert.ok(raw.equals(unpackBytes(bytes, raw.length)));
    assert.throws(() => unpackBytes(bytes, 10));
    assert.throws(() => unpackBytes(bytes.subarray(0, bytes.length - 5), raw.length));
  }
});

test('leaf geometry decodes only on access and preserves repeated and zero-size boxes', () => {
  const alphabet = Array.from({ length: 94 }, (_, i) => String.fromCharCode(i + 33))
    .filter(c => c !== '"' && c !== '\\').join('');
  // Fixed pack_leaf_boxes vectors with runs of 3, 2, 1 and 50, including negative deltas.
  const reads = [];
  const leaves = unpackLeafBoxes({
    get lines() { reads.push('lines'); return ')!%V-#+V-Z-!!]8x.!x.'; },
    get band() { reads.push('band'); return '#!V-!R#'; },
    get wide() { reads.push('wide'); return 'fw`bgsdWSI!Z{oX[yqki5!!wops}gx_Vq#!dw`bgsdWSI!'; }
  }, alphabet);
  assert.equal(Object.getPrototypeOf(leaves), null);
  assert.deepEqual(Object.keys(leaves), ['lines', 'band', 'wide']);
  assert.deepEqual(reads, []);
  const lines = leaves.lines;
  assert.deepEqual(lines, [
    [-2, 0, -2, 256], [-2, 0, -2, 256], [-2, 0, -2, 256],
    [0, 256, 256, 256], [0, 256, 256, 256], [256, -40, 256, -40]
  ]);
  assert.notEqual(lines[0], lines[1]);
  assert.equal(leaves.lines, lines);
  assert.deepEqual(reads, ['lines']);
  assert.deepEqual(leaves.band, Array(50).fill([0, 0, 256, 0]));
  const max = Number.MAX_SAFE_INTEGER;
  assert.deepEqual(leaves.wide, [[max, 0, max, 0], [max, 0, max, 0], [-max, 0, -max, 0]]);
  assert.deepEqual(reads, ['lines', 'band', 'wide']);
});

test('the catalog recognizes full Chinese anatomy names without a partial-match fallback', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'manifest.json'), 'utf8'));
  const index = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'search-index.json'), 'utf8'));
  const examples = [
    ['拟南芥根尖纵切面', 'root-tip-longitudinal'],
    ['小孢子四分体', 'pollen-tetrad-tapetum'],
    ['禾本科哑铃型气孔', 'stoma-grass-dumbbell'],
    ['叶片横切面', 'leaf-cross-section'],
    ['C4 叶片横切面', 'leaf-cross-section-c4'],
    ['双子叶植物茎横切面', 'stem-cross-section-dicot'],
    ['单子叶植物茎横切面', 'stem-cross-section-monocot'],
    ['直根系', 'root-system-taproot'],
    ['须根系', 'root-system-fibrous']
  ];
  for (const source of [null, index]) {
    const docs = CORE.buildSearchDocs(manifest, source, { lazy: true });
    for (const [query, id] of examples) {
      assert.equal(CORE.filterSearchItems(manifest, docs, query, 'all').items[0]?.id, id, query);
    }
  }
});

test('lazy catalog search matches eager results and scores before and after index load', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'manifest.json'), 'utf8'));
  const searchIndex = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'search-index.json'), 'utf8'));
  const queries = [
    '', 'chloroplast', '叶绿体', '盐碱土', '拟南芥', '质膜', '液泡', '离子通道', '线粒体',
    '#granum', '#starch', '#cristae', 'stomata', 'fungi', '5p', "5'", '3p', "3'",
    'dna double helix', 'CRISPR', 'tileable soil', 'mitochondria', 'nucleosome',
    'promoter', 'exon', 'Na+', 'atp synthase', 'rubisco', 'rna-hairpin', 'single-cell',
    'volcano plot', 'heatmap', 'western blot', 'microscope', 'doublehelix', 'h3k27me3',
    'saline soil', 'transmembrane', 'chloroplast envelope'
  ];

  for (const index of [null, searchIndex]) {
    const eagerDocs = CORE.buildSearchDocs(manifest, index);
    const t0 = performance.now();
    const lazyDocs = CORE.buildSearchDocs(manifest, index, { lazy: true });
    const buildMs = performance.now() - t0;
    assert.ok(buildMs < 50, `Lazy build should be < 50ms, got ${buildMs.toFixed(1)}ms`);
    for (const q of queries) {
      const eager = CORE.filterSearchItems(manifest, eagerDocs, q, 'all');
      const lazy = CORE.filterSearchItems(manifest, lazyDocs, q, 'all');
      const context = `query "${q}" ${index ? 'with' : 'without'} search index`;
      assert.deepEqual(lazy.items, eager.items, `Item order mismatch for ${context}`);
      assert.deepEqual(lazy.matchById, eager.matchById, `Scores or match metadata mismatch for ${context}`);
    }
  }
});

test('EdgeOne tiered loader avoids search-index.json for card/init/tokens/batch-render', async () => {
  const fetched = [];
  const loader = {
    getManifest: async () => { fetched.push('manifest.json'); return JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'manifest.json'), 'utf8')); },
    getSearchIndex: async () => { fetched.push('search-index.json'); return JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'search-index.json'), 'utf8')); },
    getMcpIndex: async () => { fetched.push('mcp-index.json'); return JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'mcp-index.json'), 'utf8')); },
    getMeta: async id => { fetched.push(`meta/${id}.json`); return JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'meta', `${id}.json`), 'utf8')); },
    getGraySvg: async id => { fetched.push(`icons/${id}.svg`); return fs.readFileSync(path.join(REPO_DIR, 'icons', `${id}.svg`), 'utf8'); },
    getColorSvg: async id => { fetched.push(`icons-color/${id}.svg`); return fs.readFileSync(path.join(REPO_DIR, 'icons-color', `${id}.svg`), 'utf8'); },
    getDoc: async () => null
  };
  const srv = createSvgcaseMcpServer(loader);

  // mineral_tokens requires zero fetches
  const tokRes = await srv.callTool('list_catalog_overview', { section: 'mineral_tokens' });
  assert.equal(fetched.length, 0, 'mineral_tokens must not trigger any fetch');
  assert.equal(Object.keys(tokRes.structuredContent.tokens).length, 9);

  // getServerCard + initialize + batch render only need mcp-index.json (never manifest.json or search-index.json)
  const card = await srv.getServerCard();
  assert.equal(card.iconsCount, ICON_COUNT);
  const batch = await srv.handleJsonRpc([
    { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'render_icon_svg', arguments: { id: 'chloroplast', edition: 'color', css_mode: 'inline', strip_outer_svg: false } } },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'render_icon_svg', arguments: { id: 'soil-saline', edition: 'color', tiles: 3, css_mode: 'inline' } } },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'render_icon_svg', arguments: { id: 'promoter', edition: 'color', css_mode: 'inline' } } }
  ]);
  assert.equal(batch.status, 200);
  assert.equal(batch.body.length, 3);
  assert.equal(batch.body[1].result.structuredContent.tiles, 3);
  assert.equal(batch.body[1].result.structuredContent.portFamily, 'soil-strip');
  assert.equal(batch.body[2].result.structuredContent.portFamily, 'genomic-track');
  assert.ok(!fetched.includes('search-index.json'), 'non-search requests must not fetch search-index.json');
  assert.ok(!fetched.includes('manifest.json'), 'mcp-index.json should satisfy manifest without extra fetch');
});

test('bundled search docs are built on first search and shared only for the matching index', async () => {
  const index = { icons: [{ id: 'demo', name: 'Demo', category: 'proteins', aliases: [] }] };
  let reads = 0;
  const search = { get demo() { reads++; return { b: 'example' }; } };
  prepareBundledIndex(index, search);
  const loader = { getMcpIndex: () => index, getSearchIndex: () => search };
  const a = createSvgcaseMcpServer(loader);
  const b = createSvgcaseMcpServer(loader);
  await a.getServerCard();
  await a.callTool('search_icons', { query: '' });
  assert.equal(reads, 0);
  const [first, second] = await Promise.all([a.ensureIndex(), b.ensureIndex()]);
  assert.equal(reads, 1);
  assert.equal(first.searchDocs, second.searchDocs);
  const other = createSvgcaseMcpServer({ ...loader, getSearchIndex: () => ({}) });
  assert.notEqual((await other.ensureIndex()).searchDocs, first.searchDocs);
});

test('details overlap distinct reads, coalesce duplicate IDs, preserve order and retry failures', async () => {
  const fsLoader = createFsLoader(REPO_DIR);
  const calls = [];
  let active = 0, peak = 0;
  const srv = createSvgcaseMcpServer({
    ...fsLoader,
    async getMeta(id) {
      calls.push(id);
      peak = Math.max(peak, ++active);
      await new Promise(resolve => setImmediate(resolve));
      active--;
      if (id === 'promoter' && calls.length === 1) throw new Error('temporarily unavailable');
      return fsLoader.getMeta(id);
    }
  });
  const first = await srv.callTool('get_icon_details', { ids: ['promoter', 'promoter'] });
  assert.equal(first.isError, true);
  const ids = ['promoter', 'chloroplast', 'promoter'];
  const result = await srv.callTool('get_icon_details', { ids });
  assert.deepEqual(result.structuredContent.icons.map(item => item.id), ids);
  assert.deepEqual(calls, ['promoter', 'promoter', 'chloroplast']);
  assert.equal(peak, 2);
});

test('mono renders and catalog summaries work with only manifest and gray assets', async () => {
  const fsLoader = createFsLoader(REPO_DIR);
  const srv = createSvgcaseMcpServer({
    getMcpIndex: () => null, getManifest: fsLoader.getManifest, getGraySvg: fsLoader.getGraySvg
  });
  const overview = async section => (await srv.callTool('list_catalog_overview', { section })).structuredContent;
  const stats = await overview('stats');
  assert.equal(Object.values(stats.byKind).reduce((sum, n) => sum + n, 0), ICON_COUNT);
  assert.equal((await overview('categories')).categories.reduce((sum, cat) => sum + cat.count, 0), ICON_COUNT);
  assert.ok(stats.tileableCount > 0);
  assert.equal((await overview('tileable')).count, stats.tileableCount);
  const args = { id: 'soil-saline', edition: 'mono', tiles: 2, overrides: { 'crust-body': '#f7f2e3' } };
  const { structuredContent: mono } = await srv.callTool('render_icon_svg', args);
  assert.equal(mono.tiles, 2);
  assert.equal(mono.svg, (await server.callTool('render_icon_svg', args)).structuredContent.svg);
});

test('repeated figure slots reuse only identical artwork and keep independent IDs and labels', async () => {
  const svg = `<svg viewBox="0 0 500 100">
    <g data-svgcase-ref="ion-channel-gated" data-box="0 0 100 100"/>
    <g data-svgcase-ref="ion-channel-gated" data-box="100 0 100 100" data-flip="x"/>
    <g data-svgcase-ref="ion-channel-gated" data-box="200 0 100 100" data-text='{"label-ion":"Ca2+"}'/>
    <g data-svgcase-ref="ion-channel-gated" data-box="300 0 100 100" data-hide="label-ion"/>
    <g data-svgcase-ref="ion-channel-gated" data-box="400 0 100 100" data-edition="mono"/>
  </svg>`;
  const index = await server.ensureCatalogIndex();
  let renders = 0;
  const provider = {
    getIndexEntry: id => index.mcpById.get(id),
    renderIcon: async args => {
      renders++;
      return (await server.callTool('render_icon_svg', args)).structuredContent;
    }
  };
  const expected = await hydrateFigureSvg(svg, provider);
  assert.equal(renders, 5);
  renders = 0;
  const actual = await hydrateFigureSvg(svg, provider, { reuseTemplates: true });
  assert.equal(renders, 4);
  assert.deepEqual(actual, expected);
  assert.match(actual.svg, /id="sc1__label-ion"/);
  assert.match(actual.svg, /id="sc2__label-ion"/);
  assert.doesNotMatch(actual.svg, /id="sc4__label-ion"/);
  assert.equal(actual.svg.split('>Ca2+</text>').length - 1, 1);
});

test('concurrent remote renders share reads and refresh assets after TTL', async t => {
  let now = 1000;
  t.mock.method(Date, 'now', () => now);
  const reads = [];
  const loader = createHttpAssetLoader('https://assets.test', {
    mcpIndex: await createFsLoader(REPO_DIR).getMcpIndex(), ttlMs: 100,
    fetch: async url => {
      const rel = new URL(url).pathname.slice(1);
      reads.push(rel);
      return new Response(fs.readFileSync(path.join(REPO_DIR, rel)));
    }
  });
  const srv = createSvgcaseMcpServer(loader);
  const render = async () => {
    const result = await srv.callTool('render_icon_svg', { id: 'chloroplast' });
    assert.ok(result.structuredContent.svg);
  };
  await Promise.all([render(), render(), render()]);
  const paths = ['icons/chloroplast.svg', 'meta/chloroplast.json'];
  assert.deepEqual(reads, paths);
  now += 99;
  await render();
  assert.deepEqual(reads, paths);
  now++;
  await render();
  assert.deepEqual(reads, paths.concat(paths));
});

test('indexTtlMs automatically hot-reloads newly added catalog icons without restarting MCP server', async () => {
  let rev = 1;
  const baseMcp = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'mcp-index.json'), 'utf8'));
  const baseSearch = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'search-index.json'), 'utf8'));
  const loader = {
    getManifest: async () => null,
    getMcpIndex: async () => {
      if (rev === 1) return baseMcp;
      return {
        ...baseMcp,
        count: baseMcp.icons.length + 1,
        icons: [
          ...baseMcp.icons,
          {
            id: 'suberin-lamella-demo',
            name: 'Suberin Lamella Demo',
            kind: 'base',
            category: 'plant-anatomy',
            aliases: ['periderm barrier demo'],
            bbox: [24, 24, 232, 232],
            aspect: 1,
            palettes: [{ id: 'mineral-default', name: 'Default' }]
          }
        ]
      };
    },
    getSearchIndex: async () => {
      if (rev === 1) return baseSearch;
      return {
        ...baseSearch,
        'suberin-lamella-demo': {
          p: { 'suberin-band': 'Suberin lamella demo band' },
          b: 'Synthetic hot-reload suberin lamella demo fixture',
          s: 'Single cross-section element',
          l: ['Default']
        }
      };
    },
    getMeta: async () => null,
    getGraySvg: async () => null,
    getColorSvg: async () => null,
    getDoc: async () => null
  };

  const srv = createSvgcaseMcpServer(loader, { indexTtlMs: 25 });
  const r1 = await srv.callTool('search_icons', { query: 'suberin lamella demo', limit: 3 });
  assert.equal(r1.structuredContent.results.length, 0);

  rev = 2;
  await new Promise(resolve => setTimeout(resolve, 40));

  const r2 = await srv.callTool('search_icons', { query: 'suberin lamella demo', limit: 3 });
  assert.equal(r2.structuredContent.results.length, 1);
  assert.equal(r2.structuredContent.results[0].id, 'suberin-lamella-demo');
});

test('MCP search & details expose built-in texts, spatial docking hints, and smart CJK clause fallback', async () => {
  const vac = await server.callTool('search_icons', { query: 'vacuole', limit: 3 });
  const vacHit = vac.structuredContent.results.find(r => r.id === 'vacuole');
  assert.ok(vacHit, 'expected vacuole hit');
  assert.ok(Array.isArray(vacHit.texts) && vacHit.texts.includes('pH 5.5') && vacHit.texts.includes('H+'));

  const soil = await server.callTool('search_icons', { query: 'soil-saline', limit: 3 });
  const soilHit = soil.structuredContent.results.find(r => r.id === 'soil-saline');
  assert.ok(soilHit?.texts?.includes('Na⁺') && soilHit.texts.includes('Cl⁻'));
  assert.ok(soilHit.dock && soilHit.dock.includes('overlap vertical plant root zone'));
  assert.ok(soilHit.tiledAspects && soilHit.tiledAspects['3'] > 4);

  const det = await server.callTool('get_icon_details', { ids: ['arabidopsis-bolting', 'arabidopsis-rosette', 'proton-pump-atpase', 'vacuole'] });
  const byId = Object.fromEntries(det.structuredContent.icons.map(x => [x.id, x]));
  assert.ok(byId['arabidopsis-fruiting-detailed'].dock && byId['arabidopsis-fruiting-detailed'].dock.includes('roots'));
  assert.equal(byId['arabidopsis-rosette'].view, 'top-down');
  assert.ok(byId['arabidopsis-rosette'].dock && byId['arabidopsis-rosette'].dock.includes('do NOT embed'));
  assert.ok(byId['proton-pump-atpase'].dock && byId['proton-pump-atpase'].dock.includes('data-strip-membrane="1"'));
  assert.equal(byId['proton-pump-atpase'].hasMembraneStubs, true);
  assert.ok(byId['proton-pump-atpase'].textIds && byId['proton-pump-atpase'].textIds['label-atp'] === 'ATP');
  assert.ok(Array.isArray(byId['proton-pump-atpase'].texts) && byId['proton-pump-atpase'].texts.includes('ATP'));
  assert.ok(Array.isArray(byId['vacuole'].texts) && byId['vacuole'].texts.includes('pH 5.5'));

  // Smart CJK clause fallback handles verbs/glue chars and compound multi-entity phrases without false positives
  const ar = await server.callTool('search_icons', { query: '拟南芥长', limit: 3 });
  assert.ok(ar.structuredContent.results.some(r => r.id.startsWith('arabidopsis-')));

  const sto = await server.callTool('search_icons', { query: '气孔关闭', limit: 3 });
  assert.equal(sto.structuredContent.results[0].id, 'stoma-kidney-closed');

  const comp = await server.callTool('search_icons', { query: '水稻干旱胁迫', limit: 6 });
  assert.ok(comp.structuredContent.results.some(r => r.id.startsWith('rice-plant-')));
  assert.ok(comp.structuredContent.results.some(r => r.id.includes('drought')));

  const none = await server.callTool('search_icons', { query: '恐龙化石', limit: 3 });
  assert.equal(none.structuredContent.results.length, 0);
  assert.ok(none.structuredContent.missing_guidance && none.structuredContent.missing_guidance.custom_mineral_plate);
});

test('batch_search_icons missing_guidance and hydrate_figure_svg strip-membrane, text overrides, and anchor snapping', async () => {
  const batch = await server.callTool('batch_search_icons', {
    queries: ['chloroplast', 'SOS1 antiporter', 'CAX1', 'MdNAC1', 'Fe2+ ion'],
    limit_per_query: 2
  });
  assert.ok(!batch.isError);
  const res = batch.structuredContent;
  assert.equal(res.results_by_query['chloroplast'].match_quality, 'exact');
  assert.equal(res.results_by_query['SOS1 antiporter'].hits[0].id, 'sos1-na-antiporter');
  assert.ok(Array.isArray(res.unmatched_queries) && res.unmatched_queries.includes('CAX1') && res.unmatched_queries.includes('MdNAC1'));
  const caxGuide = res.results_by_query['CAX1'].missing_guidance;
  assert.ok(caxGuide && caxGuide.archetype && caxGuide.archetype.id === 'cotransporter-symport-antiport');
  const nacGuide = res.results_by_query['MdNAC1'].missing_guidance;
  assert.ok(nacGuide && nacGuide.archetype && nacGuide.archetype.id === 'transcription-factor');
  assert.equal(res.results_by_query['Fe2+ ion'].hits[0].id, 'ion-cation-bead');

  const compSvg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="140mm" height="90mm" viewBox="0 0 1400 900">',
    '  <g id="mem" data-svgcase-ref="membrane-bilayer" data-tiles="3" data-box="100 320 900 100" />',
    '  <g id="pump" data-svgcase-ref="proton-pump-atpase" data-strip-membrane="1" data-box="300 220 180 200" />',
    '  <g id="chan" data-svgcase-ref="ion-channel-gated" data-strip-membrane="1" data-keep-flux="1" data-text=\'{"label-ion":"Ca2+"}\' data-box="600 220 180 200" data-align="left bottom" />',
    '  <g id="p_mark" data-svgcase-ref="mark-phospho" data-anchor="390 420" data-size="40" />',
    '</svg>'
  ].join('\n');

  const hy = await server.callTool('hydrate_figure_svg', { svg: compSvg });
  assert.ok(!hy.isError);
  const out = hy.structuredContent;
  assert.equal(out.resolved.length, 4);
  assert.equal(out.missing.length, 0);
  assert.equal(out.resolved[0].tiles, 3);
  assert.ok(Array.isArray(out.resolved[0].renderedBox) && out.resolved[0].renderedBox.length === 4);
  assert.ok(!out.svg.includes('pm-left'), 'strip-membrane should remove pm-left');
  assert.ok(!out.svg.includes('pm-right'), 'strip-membrane should remove pm-right');
  assert.ok(out.svg.includes('>Ca2+</text>'), 'data-text should relabel built-in ion text to Ca2+');
  assert.ok(!out.svg.includes('>K+</text>'), 'old K+ label should be replaced');
  assert.ok(out.svg.includes('translate(390 420)'), 'data-anchor should translate pin tip to (390, 420)');
});

test('primary concepts outrank aliases and partial CJK matches are discounted', async () => {
  const expected = {
    'V-ATPase': 'v-atpase-vacuolar-pump', 'ATAC-seq': 'atac-seq-tn5-chromatin',
    'RNA-seq': 'strand-specific-rnaseq', 'plasma membrane': 'membrane-bilayer',
    'lipid bilayer': 'membrane-bilayer', 'cell membrane': 'membrane-bilayer',
    '质膜': 'membrane-bilayer', 'stomatal opening': 'stoma-kidney-open',
    'stomatal closure': 'stoma-kidney-closed', 'target gene': 'cds-arrow',
    gene: 'cds-arrow', 'graft junction': 'graft-union-reconnected', 'guard cell': 'stoma-kidney-open'
  };
  for (const [query, id] of Object.entries(expected)) {
    const hit = await server.callTool('search_icons', { query, limit: 1 });
    assert.equal(hit.structuredContent.results[0]?.id, id, query);
  }
  const mixed = await server.callTool('search_icons', { query: '液泡膜CAX1区室化' });
  assert.ok(mixed.structuredContent.results.every(hit => hit.score < 500));
  assert.equal(mixed.structuredContent.missing_guidance.archetype.id, 'cotransporter-symport-antiport');
});

test('stripped bounds, hidden parts, token opt-in and recoverable palette errors', async () => {
  const id = 'v-atpase-vacuolar-pump';
  const info = (await server.callTool('get_icon_details', { id })).structuredContent.icons[0];
  assert.equal(info.membraneY, 84);
  assert.equal(info.strippedAspect, 0.92);
  const render = async args => (await server.callTool('render_icon_svg', args)).structuredContent;
  const clean = await render({ id, strip_membrane: true });
  assert.deepEqual(clean.bbox, info.strippedBbox);
  assert.ok(!clean.svg.includes('tonoplast-left'));
  const hidden = await render({ id, strip_membrane: true, hide_parts: ['stator-left'] });
  assert.ok(hidden.bbox[0] > clean.bbox[0]);
  const fallback = await render({ id: 'chloroplast', palette: 'default', harmonize_tokens: true });
  assert.match(fallback.warning, /fell back/);
  const mapped = CORE.remapToMineralToken('#93c5fd');
  assert.ok(fallback.svg.includes(mapped.token));
  assert.ok(!fallback.svg.includes('#93c5fd'));
  const svg = '<svg><g data-svgcase-ref="promoter" data-box="0 0 80 80"/><g data-svgcase-ref="cds-arrow" data-box="65 0 80 80"/></svg>';
  const figure = (await server.callTool('hydrate_figure_svg', { svg })).structuredContent;
  assert.deepEqual(figure.resolved.map(r => r.fit), ['canvas', 'canvas']);
});

test('mechanism exclusions apply before pagination and do not leak across cached searches', async () => {
  const exclude_categories = ['omics-charts', 'labware'];
  const queries = ['methylation', 'promoter', 'TSS', 'DNA methylation reader', 'DNA 5mC reader', 'binding'];
  const single = async args => (await server.callTool('search_icons', args)).structuredContent;
  const open = await single({ query: 'methylation', limit: 3 });
  assert.ok(open.results.some(h => h.category === 'omics-charts'));
  const result = (await server.callTool('batch_search_icons', { queries, exclude_categories })).structuredContent;
  const rows = result.results_by_query;
  assert.equal(result.count, queries.length);
  for (const q of queries) {
    for (const hit of rows[q].hits) assert.ok(!exclude_categories.includes(hit.category), hit.id);
    assert.ok(!JSON.stringify(rows[q]).includes('rna-m6a-reader'));
  }
  assert.equal(rows.methylation.hits.length, 3);
  assert.ok(rows.methylation.hits.some(h => h.id === 'mark-methyl'));
  assert.equal(rows.TSS.hits[0].id, 'promoter');
  assert.equal(rows['DNA methylation reader'].missing_guidance.archetype.id, 'dna-5mc-site');
  assert.deepEqual((await single({ query: 'methylation', limit: 3 })).results, open.results);
  const page = await single({ query: 'methylation', limit: 1, offset: 1, exclude_categories });
  assert.equal(page.results[0].id, rows.methylation.hits[1].id);
  assert.equal((await single({ category: 'labware', exclude_categories })).total, 0);
  assert.equal((await single({ query: 'rna-m6a-reader' })).results[0].id, 'rna-m6a-reader');
});

test('protein guidance and organelle and root docking respect actual roles', async () => {
  const queries = ['MdSUVH1', 'MdDNAJ1', 'HSP40', 'HSP70', 'FNR', 'CAT', 'SOD', 'APX', 'POD', 'vacuole', 'arabidopsis-bolting', 'soil-saline'];
  const { results_by_query: rows } = (await server.callTool('batch_search_icons', { queries })).structuredContent;
  assert.equal(rows.MdSUVH1.missing_guidance.archetype.id, 'dna-5mc-site');
  for (const q of queries.slice(1, 9)) {
    const guide = rows[q].missing_guidance;
    assert.ok(!guide.archetype);
    assert.match(guide.custom_mineral_plate.note, q.startsWith('HSP') || q === 'MdDNAJ1' ? /co-chaperone/ : /rx=22/);
  }
  assert.equal(rows.vacuole.hits[0].usageRole, 'context-organelle');
  assert.match(rows['arabidopsis-bolting'].hits[0].dock, /stem base.*roots below/);
  assert.match(rows['soil-saline'].hits[0].dock, /0\.78 .*0\.28/);
  const details = (await server.callTool('get_icon_details', { ids: ['vacuole', 'nucleus', 'plant-cell-overview', 'animal-cell-overview'] })).structuredContent;
  assert.equal(details.icons.length, 4);
  for (const icon of details.icons) {
    assert.equal(icon.usageRole, 'context-organelle');
    assert.match(icon.dock, /Compact overview organelle/);
  }
});

test('clean membrane geometry and topology are consistent across search, detail and render', async () => {
  const { stubIds, schematicIds } = await import('../geometry.mjs');
  const index = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'mcp-index.json'))).icons;
  const symmetric = new Set(['carrier-uniporter', 'carrier-antiporter', 'carrier-symporter', 'organelle-translocon', 'cotransporter-symport-antiport', 'light-harvesting-complex',
    'nanopore-protein-pore', 'nanopore-adaptive-sampling', 'protein-nanopore-seq']);
  let count = 0;
  for (const icon of index) {
    const { id } = icon;
    const src = fs.readFileSync(path.join(REPO_DIR, 'icons', id + '.svg'), 'utf8');
    if (!stubIds.some(part => src.includes('id="' + part + '"'))) continue;
    count++;
    const info = (await server.callTool('get_icon_details', { id })).structuredContent.icons[0];
    const clean = (await server.callTool('render_icon_svg', { id, strip_membrane: true })).structuredContent;
    assert.equal(info.nativeCytosolSide, symmetric.has(id) ? 'both' : id === 'srp-translocon-targeting' ? 'up' : 'down', id);
    assert.equal(clean.nativeCytosolSide, info.nativeCytosolSide);
    assert.equal(clean.membraneY, info.membraneY);
    assert.equal(clean.bandPctFlipY, info.bandPctFlipY);
    assert.ok(Math.abs(info.bandPct + info.bandPctFlipY - 100) < 1e-6);
    assert.deepEqual(clean.bbox, info.strippedBbox);
    const [, y, , bottom] = clean.bbox;
    assert.ok(Math.abs(info.bandPct - 100 * (info.membraneY - y) / (bottom - y)) < 0.006);
    for (const part of [...stubIds, ...schematicIds]) assert.ok(!clean.svg.includes('id="' + part + '"'), id + '/' + part);
    assert.doesNotMatch(clean.svg, /<text\b|id="[^"]*(?:arrow|badge)/);
    assert.match(info.dock, /data-membrane-y=.*data-cytosol=.*bandPct=.*bandPctFlipY=/);
  }
  assert.equal(count, 42);
  const rows = (await server.callTool('batch_search_icons', { queries: ['V-ATPase', 'proton-pump-atpase', 'cotransporter-symport-antiport'] })).structuredContent.results_by_query;
  const v = rows['V-ATPase'].hits[0];
  assert.deepEqual(v.strippedBbox, [60, 58, 196, 206]);
  assert.equal(v.bandPctFlipY, 82.43);
  assert.equal(rows['proton-pump-atpase'].hits[0].membraneY, 128);
  assert.deepEqual(rows['cotransporter-symport-antiport'].hits[0].strippedBbox, [66, 78, 190, 178]);
});

test('CBL and CIPK queries prefer custom protein geometry while explicit CaM is available', async () => {
  const queries = ['SOS3 calcium sensor','SOS2','CBL1','CBL4','CBL9','CBL10','CIPK24','SOS3–SOS2 complex','CBL4 CIPK24', 'CaM','calmodulin'];
  const { results_by_query: rows } = (await server.callTool('batch_search_icons', { queries })).structuredContent;
  for (const q of queries.slice(0, -2)) {
    assert.ok(!rows[q].hits.some(h => h.id === 'calmodulin-ca2'));
    assert.match(rows[q].missing_guidance.custom_mineral_plate.note, /interlocking/);
    assert.ok(!rows[q].missing_guidance.archetype);
  }
  for (const q of queries.slice(-2)) assert.equal(rows[q].hits[0].id, 'calmodulin-ca2');
});

test('vacuolar proton pump cannot bind the plasma membrane ATPase', async () => {
  const queries = ['vacuole proton pump', 'tonoplast H⁺-ATPase', '液泡质子泵', 'proton pump'];
  const { results_by_query: rows } = (await server.callTool('batch_search_icons', { queries })).structuredContent;
  for (const q of queries.slice(0, 3)) {
    assert.equal(rows[q].hits[0].id, 'v-atpase-vacuolar-pump');
    assert.ok(!rows[q].hits.some(hit => hit.id === 'proton-pump-atpase'));
  }
  assert.equal(rows['proton pump'].hits[0].id, 'proton-pump-atpase');
});

test('optional provenance metadata: validation, get_icon_details, and hydrate thirdParty credits', async () => {
  const good = [{
    title: 'Example CC BY review', doi: '10.1038/s41580-021-00398-y', rightsHolder: 'A. Author',
    license: 'CC-BY-4.0', handling: 'traced-adapted', figure: 'Figure 1A'
  }];
  const ok = (await server.callTool('validate_mineral_plate_svg', { mode: 'provenance', provenance: good })).structuredContent;
  assert.equal(ok.mode, 'provenance');
  assert.equal(ok.valid, true, JSON.stringify(ok.errors));
  const bad = [
    { ...good[0], license: 'CC-BY-NC-4.0' },
    { title: 'No link', rightsHolder: 'X', license: 'Unknown', handling: 'copied', figure: 'Fig 2' },
    { ...good[0], extra: 'nope' }
  ];
  const ko = (await server.callTool('validate_mineral_plate_svg', { mode: 'provenance', provenance: bad })).structuredContent;
  assert.equal(ko.valid, false);
  assert.ok(ko.errors.length >= 4, JSON.stringify(ko.errors));
  const restored = [{ ...good[0], handling: 'faithful-restoration' }];
  assert.equal((await server.callTool('validate_mineral_plate_svg', { mode: 'provenance', provenance: restored })).structuredContent.valid, true);
  const restoredNc = [{ ...good[0], handling: 'faithful-restoration', license: 'CC-BY-NC-4.0' }];
  assert.equal((await server.callTool('validate_mineral_plate_svg', { mode: 'provenance', provenance: restoredNc })).structuredContent.valid, false);
  const redraw = [{ ...good[0], license: 'All-rights-reserved', handling: 'redrawn-from-reference' }];
  assert.equal((await server.callTool('validate_mineral_plate_svg', { mode: 'provenance', provenance: redraw })).structuredContent.valid, true);

  // Every meta file that declares provenance must pass the MCP validator too (mirrors scripts/sync_repo.py).
  const manifest = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'manifest.json'), 'utf8'));
  let traced = null;
  for (const { id } of manifest) {
    const meta = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'meta', id + '.json'), 'utf8'));
    if (!meta.provenance) continue;
    const v = (await server.callTool('validate_mineral_plate_svg', { mode: 'provenance', provenance: meta.provenance })).structuredContent;
    assert.equal(v.valid, true, id + ': ' + JSON.stringify(v.errors));
    if (!traced && meta.provenance.some(p => p.handling === 'traced-adapted' || p.handling === 'faithful-restoration')) traced = id;
  }
  if (!traced) return;
  const det = (await server.callTool('get_icon_details', { id: traced })).structuredContent.icons[0];
  assert.ok(Array.isArray(det.provenance) && det.provenance.length > 0);
  assert.ok(Array.isArray(det.attribution) && /^(Adapted|Restored) from /.test(det.attribution[0]));
  const plain = (await server.callTool('get_icon_details', { id: 'chloroplast' })).structuredContent.icons[0];
  assert.equal(plain.provenance, undefined);
  const fig = (await server.callTool('hydrate_figure_svg', { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 300"><g id="a" data-svgcase-ref="' + traced + '" data-box="0 0 256 256" /><g id="b" data-svgcase-ref="chloroplast" data-box="300 0 256 256" /></svg>' })).structuredContent;
  assert.equal(fig.credits.count, 2);
  assert.deepEqual(fig.credits.thirdParty.map(r => r.id), [traced]);
  assert.ok(fig.credits.thirdParty[0].attribution[0].includes('CC-BY-4.0'));
});

test('SC-01: render, details and hydrate carry the same complete source credits', async () => {
  const id = 'prc1-canonical';
  const call = async (name, args) => (await server.callTool(name, args)).structuredContent;
  const details = (await call('get_icon_details', { id })).icons[0];
  const render = await call('render_icon_svg', { id });
  const slot = '<g data-svgcase-ref="prc1-canonical" data-box="0 0 100 100"/>';
  const fig = await call('hydrate_figure_svg', { svg: `<svg>${slot}${slot}</svg>` });
  assert.equal(render.credit, CORE.CREDIT_STANDARD);
  assert.deepEqual(render.attribution, details.attribution);
  assert.deepEqual(fig.credits.thirdParty, [{ id, attribution: details.attribution }]);
  for (const key of ['rightsHolder', 'figure', 'doi', 'license', 'version']) {
    assert.ok(render.attribution[0].includes(details.provenance[0][key]), key);
  }
  const plain = await call('render_icon_svg', { id: 'chloroplast' });
  assert.deepEqual(plain.attribution, []);
  const off = await call('render_icon_svg', { id, include_attribution: false });
  assert.equal(off.credit, undefined);
  assert.equal(off.attribution, undefined);
  assert.equal(off.svg, render.svg);
  const loader = createFsLoader(REPO_DIR);
  const index = structuredClone(await loader.getMcpIndex());
  index.icons.find(icon => icon.id === id).attribution = ['source A', 'source B', 'source A'];
  const fixture = createSvgcaseMcpServer({ ...loader, getMcpIndex: async () => index });
  const multi = await fixture.callTool('render_icon_svg', { id, edition: 'mono' });
  assert.deepEqual(multi.structuredContent.attribution, ['source A', 'source B']);
});

test('SC-02: protect input wrappers, part IDs and references across repeated hydration', async () => {
  const slot = '<g data-svgcase-ref="chloroplast" data-box="0 0 100 100"/>';
  const input = '<svg><rect id="sc1__outer-envelope"/><use href="#sc1__outer-envelope"/><g id="sc2"/>' +
    slot + slot + '<g id="named" data-svgcase-ref="prc1-canonical" data-box="0 0 200 200"/></svg>';
  const hydrate = async svg => (await server.callTool('hydrate_figure_svg', { svg })).structuredContent;
  const encoded = await hydrate('<svg><rect id = "sc&#49;__outer-envelope"/>' + slot + '</svg>');
  assert.equal(encoded.resolved[0].slotId, 'sc2');
  const first = await hydrate(input);
  assert.deepEqual(first.resolved.map(x => x.slotId), ['sc3', 'sc4', 'named']);
  assert.ok(first.credits.thirdParty[0].attribution.length);
  assert.match(first.svg, /<rect id="sc1__outer-envelope" \/><use href="#sc1__outer-envelope"/);
  assert.match(first.svg, /id="sc3__outer-envelope"[^>]*fill="#/);
  const second = await hydrate(first.svg.replace('</svg>', slot + '</svg>'));
  const ids = [...second.svg.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(ids.length, new Set(ids).size);
  assert.equal(second.resolved[0].slotId, 'sc6');
  await assert.rejects(hydrateFigureSvg('<svg><g id="dup"/><rect id="dup"/></svg>', {}), /Duplicate input ID "dup"/);
});

test('SC-02: local href, paint URLs and style selectors track cloned part IDs', async () => {
  const slot = '<g data-svgcase-ref="fixture"/>';
  const provider = {
    getIndexEntry: () => ({ id: 'fixture', bbox: [0, 0, 20, 20] }),
    renderIcon: () => ({ svg: '<g id="icon"><defs><linearGradient id="paint"/></defs>' +
      '<style>#part {fill:url(#paint);stroke:#abc}</style><rect id="part" style="fill:url(#paint)"/>' +
      '<use href="#part"/><use xlink:href="#icon"/></g>' })
  };
  for (const reuseTemplates of [false, true]) {
    const { svg } = await hydrateFigureSvg('<svg xmlns:xlink="http://www.w3.org/1999/xlink">' + slot + slot + '</svg>', provider, { reuseTemplates });
    for (const ns of ['sc1', 'sc2']) {
      assert.ok(svg.includes(`#${ns}__part {fill:url(#${ns}__paint);stroke:#abc}`));
      assert.ok(svg.includes(`style="fill:url(#${ns}__paint)"`));
      assert.ok(svg.includes(`href="#${ns}__part"`));
      assert.ok(svg.includes(`xlink:href="#${ns}"`));
    }
  }
});

test('SC-03: unknown, mixed, valid internal, same-value and malformed overrides', async () => {
  const id = 'chloroplast';
  const render = async overrides => (await server.callTool('render_icon_svg', { id, overrides })).structuredContent;
  const base = await render();
  const unknown = await render({ 'nonexistent-review-part': '#ff0000' });
  assert.deepEqual(unknown.unknown_parts, ['nonexistent-review-part']);
  assert.equal(unknown.svg, base.svg);
  assert.equal(unknown.credit, base.credit);
  const mixed = await render({ 'outer-envelope': '#ff0000', missing: '#123456', 'lamella-1': '#ff00ff' });
  assert.deepEqual(mixed.matched_parts, ['outer-envelope', 'lamella-1']);
  assert.deepEqual(mixed.unknown_parts, ['missing']);
  assert.match(mixed.svg, /id="outer-envelope"[^>]*fill="#ff0000"/);
  assert.match(mixed.svg, /id="lamella-1"[^>]*fill="#ff00ff"/);
  const meta = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'meta/chloroplast.json')));
  const same = await render({ 'outer-envelope': meta.palettes[0].fills['outer-envelope'] });
  assert.deepEqual(same.unknown_parts, []);
  assert.deepEqual(same.matched_parts, ['outer-envelope']);
  assert.equal(same.svg, base.svg);
  const bad = await server.callTool('render_icon_svg', { id, overrides: { missing: 'invalid' } });
  assert.ok(bad.isError);
  assert.match(bad.content[0].text, /Invalid hex override/);
});

test('assembly metadata and clean placement are consistent across MCP tools', async () => {
  const call = async (tool, args) => (await server.callTool(tool, args)).structuredContent;
  for (const id of ['proteasome-26s', 'receptor-kinase-lrr', 'autophagosome-double-membrane']) {
    const info = (await call('get_icon_details', { id })).icons[0];
    const clean = await call('render_icon_svg', { id, strip_schematic: true });
    const kept = await call('render_icon_svg', { id, strip_schematic: true, keep_flux: true });
    const figure = await call('hydrate_figure_svg', {
      svg: '<svg><g data-svgcase-ref="' + id + '" data-strip-schematic="1" data-box="0 0 128 128"/></svg>'
    });
    assert.equal(figure.resolved.length, 1);
    assert.deepEqual(clean.assembly, info.assembly);
    for (const part of info.assembly.schematicParts) {
      assert.ok(kept.svg.includes('id="' + part + '"'), part);
      assert.ok(!clean.svg.includes('id="' + part + '"'), part);
      assert.ok(!figure.svg.includes(part), part);
    }
    if (id === 'receptor-kinase-lrr') assert.match(clean.svg, /id="pm-left"/);
    else assert.equal(info.membraneY, undefined);
    if (id === 'proteasome-26s') assert.ok(clean.bbox[1] > kept.bbox[1]);
    if (id.startsWith('autophagosome')) assert.deepEqual(info.assembly.lumenBox, [74, 74, 182, 182]);
  }
});

test('Chinese archetype queries carry usage roles in single and batch results', async () => {
  const cases = [['双叶激酶', 'kinase-bilobed', 'soluble'], ['同向转运', 'carrier-symporter', 'structural'],
    ['空腔自噬体', 'autophagosome-empty', 'container']];
  const rows = (await server.callTool('batch_search_icons', { queries: cases.map(c => c[0]) })).structuredContent.results_by_query;
  for (const [query, id, role] of cases) {
    const hit = (await server.callTool('search_icons', { query })).structuredContent.results[0];
    assert.equal(hit.id, id);
    assert.equal(hit.usageRole, role + '-archetype');
    assert.equal(hit.assembly.role, hit.usageRole);
    assert.deepEqual(rows[query].hits[0].assembly, hit.assembly);
  }
});

test('ai-ml category exposes its schematic icons with EN/ZH search and exclusion support', async () => {
  const overview = (await server.callTool('list_catalog_overview', { section: 'categories' })).structuredContent;
  assert.equal(overview.categories.length, 9);
  const aiCat = overview.categories.find(c => c.slug === 'ai-ml');
  assert.ok(aiCat);
  assert.equal(aiCat.label, 'AI & Machine Learning');
  const manifest = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'manifest.json'), 'utf8'));
  assert.equal(aiCat.count, manifest.filter(item => item.categories[0] === 'ai-ml').length);
  assert.ok(aiCat.count >= 61);

  const zhCases = [
    ['多层感知机', 'mlp-feedforward-network'],
    ['多头注意力', 'multi-head-attention'],
    ['混淆矩阵', 'confusion-matrix-grid'],
    ['蛋白语言模型', 'protein-language-model'],
    ['主动学习', 'active-learning-wetlab-loop'],
    ['检索增强', 'rag-retrieval-pipeline'],
    ['残差', 'residual-skip-block'],
    ['蛋白折叠', 'protein-structure-prediction'],
    ['分子对接', 'drug-target-interaction-ml']
  ];
  for (const [query, expectedId] of zhCases) {
    const res = (await server.callTool('search_icons', { query, category: 'ai-ml', limit: 3 })).structuredContent;
    assert.ok(res.results.length > 0, query);
    assert.equal(res.results[0].id, expectedId, query);
    assert.equal(res.results[0].category, 'ai-ml');
  }
  const llmRes = (await server.callTool('search_icons', { query: '大模型', category: 'ai-ml', limit: 5 })).structuredContent;
  assert.ok(llmRes.results.some(r => r.id === 'transformer-encoder-block'), '大模型 should surface transformer-encoder-block');

  const excluded = (await server.callTool('search_icons', {
    query: 'transformer',
    exclude_categories: ['ai-ml'],
    limit: 10
  })).structuredContent;
  assert.ok(excluded.results.every(r => r.category !== 'ai-ml'));
});

test('get_icon_details summarizes huge faithful-restoration palettes while preserving full render', async () => {
  const det = (await server.callTool('get_icon_details', {
    ids: ['polycomb-chromatin-domain', 'prc2-cpg-island', 'chloroplast']
  })).structuredContent;
  const bytes = Buffer.byteLength(JSON.stringify(det), 'utf8');
  assert.ok(bytes < 20_000, `Expected compact details payload, got ${bytes} bytes`);

  const poly = det.icons.find(i => i.id === 'polycomb-chromatin-domain');
  assert.equal(poly.palettes[0].fillsTruncated, true);
  assert.ok(poly.palettes[0].fillCount > 5000);
  assert.ok(poly.palettes[0].uniqueColorCount > 10);
  assert.ok(Array.isArray(poly.palettes[0].sampleColors) && poly.palettes[0].sampleColors.length > 0);

  const prc2 = det.icons.find(i => i.id === 'prc2-cpg-island');
  assert.equal(prc2.palettes[0].fillsTruncated, true);
  assert.ok(prc2.palettes[0].fillCount > 4000);

  const chloro = det.icons.find(i => i.id === 'chloroplast');
  assert.equal(chloro.palettes[0].fillsTruncated, undefined);
  assert.ok(Object.keys(chloro.palettes[0].fills).length > 3);

  const rendered = (await server.callTool('render_icon_svg', { id: 'polycomb-chromatin-domain', edition: 'color' })).structuredContent;
  assert.ok(rendered.svg.includes('polycomb-chromatin-domain'));
});

test('Streamable HTTP handler enforces UTF-8 byte cap on multibyte payloads', async () => {
  const handler = createStreamableHttpHandler(server);
  // 200,000 CJK chars = 200,000 UTF-16 code units (< 512 KiB) but 600,000 UTF-8 bytes (> 512 KiB)
  const multibyteBody = JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'search_icons', arguments: { query: '大'.repeat(200_000) } }
  });
  assert.ok(multibyteBody.length < 512 * 1024);
  assert.ok(Buffer.byteLength(multibyteBody, 'utf8') > 512 * 1024);
  const res = await handler(new Request('http://localhost/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: multibyteBody
  }));
  assert.equal(res.status, 413);

  const nodeSrv = createNodeMcpServer(REPO_DIR);
  await new Promise(resolve => nodeSrv.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = nodeSrv.address();
    const bigRes = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'x'.repeat(540 * 1024)
    });
    assert.equal(bigRes.status, 413);
  } finally {
    await new Promise(resolve => nodeSrv.close(resolve));
  }
});
