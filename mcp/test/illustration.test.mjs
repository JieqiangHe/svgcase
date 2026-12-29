import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createSvgcaseMcpServer, TOOL_DEFINITIONS } from '../core.mjs';
import { createFsLoader } from '../stdio.mjs';

const loader = createFsLoader(fileURLToPath(new URL('../../', import.meta.url)));
const server = createSvgcaseMcpServer(loader);
const families = ['rice-plant', 'aphid-wingless', 'microcentrifuge-open', 'apple-spur'];
const levels = ['basic', 'detailed'];

async function call(name, args) {
  const result = await server.callTool(name, args);
  assert.ok(!result.isError, JSON.stringify(result.structuredContent.error));
  return result.structuredContent;
}

test('bare subjects stay distinct from interactions, slides and tubes', async () => {
  const targets = {
    '蚜虫': 'aphid-wingless-basic', '蚜虫取食': 'aphid-phloem-stylet',
    '蚜虫口针': 'aphid-phloem-stylet', '水稻植株': 'rice-plant',
    'microscope': 'microscope-compound', '显微镜': 'microscope-compound',
    'microscope slide': 'microscope-slide', '载玻片': 'microscope-slide',
    'centrifuge': 'microcentrifuge', '离心机': 'microcentrifuge',
    'microcentrifuge tube': 'microcentrifuge-tube'
  };
  for (const [query, id] of Object.entries(targets)) {
    const { results } = await call('search_icons', { query, limit: 1 });
    assert.equal(results[0]?.id, id, query);
  }
});

test('the drawing prompt carries the brief, scientific constraints and canonical source style', async () => {
  const brief = 'Show the near leg joints at 256 px.';
  const prompt = await server.getPrompt('draw_mineral_plate_element', { entity: 'aphid', detail: 'detailed', brief });
  const text = prompt.messages[0].content.text;
  assert.match(text, /Draw the detailed version/);
  assert.ok(text.includes(brief));
  assert.match(text, /three leg pairs on the thorax/i);
  assert.match(text, /continuous leaf surface/i);
  assert.match(text, /recess the stalk and calyx/i);
  assert.match(text, /seat before placing/i);
  const sample = await loader.getGraySvg('aphid-wingless-basic');
  assert.ok(text.includes(sample.match(/<style>[\s\S]+?<\/style>/)[0]));
  await assert.rejects(server.getPrompt('draw_mineral_plate_element', { detail: 'complex' }), /detail/);
});

test('a weak match on the host or color does not supply the wrong organism', async () => {
  const queries = ['fruit fly', '果蝇', 'green leaf beetle', '叶蝉', 'open rotary evaporator', 'unlisted pome', 'unlisted panicle'];
  const { results_by_query: rows } = await call('batch_search_icons', { queries });
  for (const q of queries.slice(0, 4)) {
    assert.equal(rows[q].total, 0, q);
    assert.match(rows[q].missing_guidance.custom_mineral_plate.note, /thorax/i);
  }
  for (const [q, pattern] of [['open rotary evaporator', /hinge/i], ['unlisted pome', /peel/i], ['unlisted panicle', /growth axis/i]]) {
    assert.match(rows[q].missing_guidance.custom_mineral_plate.note, pattern);
  }
  const noDocs = createSvgcaseMcpServer({ ...loader, getDoc: async () => null });
  const prompt = await noDocs.getPrompt('draw_mineral_plate_element', { entity: 'fruit fly' });
  assert.match(prompt.messages[0].content.text, /thorax/i);
  const composition = await server.getPrompt('compose_scientific_figure', { topic: 'sample inspection' });
  assert.match(composition.messages[0].content.text, /same family and role/i);
});

test('closed and open housings are different states even with a detail filter', async () => {
  for (const query of ['closed centrifuge', '闭盖离心机', '闭盖微量离心机']) {
    const { results } = await call('search_icons', { query });
    assert.equal(results[0].id, 'microcentrifuge');
    for (const detail of levels) {
      const filtered = await call('search_icons', { query, detail });
      assert.equal(filtered.total, 0);
      assert.equal(filtered.missing_guidance.retry_without_detail, true);
    }
  }
  const { results } = await call('search_icons', { query: '开盖离心机', detail: 'basic' });
  assert.equal(results[0].id, 'microcentrifuge-open-basic');
});

test('apple peel variants replace all dependent pigments while retaining wood and leaf colors', async () => {
  for (const level of levels) {
    const id = 'apple-spur-' + level;
    const { palettes: [red, green] } = await loader.getMeta(id);
    assert.equal(green.id, 'green-apple');
    for (const [part, hex] of Object.entries(red.fills)) {
      const skin = /^(skin-|cheek-|stem-(basin|recess|lip)|calyx-basin)/.test(part);
      assert.ok(green.fills[part], part);
      assert.equal(green.fills[part] !== hex, skin, part);
    }
    const { svg } = await call('render_icon_svg', { id, palette: green.id, edition: 'color' });
    assert.ok(svg.includes(green.fills['skin-blush']));
    assert.ok(!svg.includes(red.fills['skin-blush']));
  }
});

test('material colors survive harmonization and both editions validate', async () => {
  const { tokens, materials } = await call('list_catalog_overview', { section: 'mineral_tokens' });
  assert.ok(tokens.green && materials.foliage && materials.steel);
  const colors = Object.values(materials).flat().map(t => t.fill);
  const snap = await call('validate_mineral_plate_svg', { mode: 'snap_tokens', colors });
  assert.deepEqual(snap.results.map(t => t.token), colors);
  for (const family of families) for (const detail of levels) {
    const id = family + '-' + detail;
    for (const edition of ['mono', 'color']) {
      const svg = await (edition === 'mono' ? loader.getGraySvg(id) : loader.getColorSvg(id));
      const report = await call('validate_mineral_plate_svg', { mode: 'validate', svg, edition });
      assert.ok(report.valid, id);
      assert.deepEqual(report.warnings, []);
    }
    const render = harmonize_tokens => call('render_icon_svg', { id, edition: 'color', overrides: {}, harmonize_tokens });
    assert.equal((await render(true)).svg, (await render(false)).svg, id);
  }
});

test('rice figure reuses editable geometry and isolates the inset and grain views', async () => {
  const svg = await readFile(new URL('../examples/rice-views.svg', import.meta.url), 'utf8');
  const result = await call('hydrate_figure_svg', { svg });
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.missing, []);
  assert.equal(result.resolved.length, 4);
  const ids = Array.from(result.svg.matchAll(/\sid="([^"]+)"/g), m => m[1]);
  assert.equal(ids.length, new Set(ids).size);
  const present = (i, part) => ids.includes(result.resolved[i].slotId + '__' + part);
  assert.ok(present(0, 'roots') && present(0, 'panicle-right'));
  assert.ok(present(1, 'panicle-right') && !present(1, 'roots') && !present(1, 'panicle-left'));
  assert.ok(present(2, 'hulled-grain') && !present(2, 'caryopsis-grain'));
  assert.ok(present(3, 'caryopsis-grain') && !present(3, 'hulled-grain'));
  assert.ok(result.resolved[1].renderedBox[3] > 180);
  assert.deepEqual(result.credits.ids, ['rice-plant-detailed', 'rice-panicle-grain']);
});

test('both search tools advertise and enforce exact visual detail values', async () => {
  for (const [name, args] of [['search_icons', {}], ['batch_search_icons', { queries: ['rice plant'] }]]) {
    const schema = TOOL_DEFINITIONS.find(t => t.name === name).inputSchema;
    assert.deepEqual(schema.properties.detail.enum, levels);
    for (const detail of [null, 1, '', 'base', 'Detailed', ['basic']]) {
      const result = await server.callTool(name, { ...args, detail });
      assert.equal(result.isError, true);
      assert.match(result.structuredContent.error, /detail/);
    }
  }
});

test('detail filters isolate cached searches, preserve unfiltered results and skip untagged icons', async () => {
  const query = 'rice plant';
  const unfiltered = await call('search_icons', { query });
  const legacy = unfiltered.results.find(r => r.id === 'rice-plant');
  assert.ok(legacy && !('illustration' in legacy));
  for (const detail of levels) {
    const single = await call('search_icons', { query, detail });
    assert.ok(single.results.some(r => r.id === 'rice-plant-' + detail));
    assert.ok(single.results.every(r => r.illustration.detail === detail));
    const queries = [query, 'aphid', '开盖微量离心机', '苹果果枝'];
    const batch = await call('batch_search_icons', { queries, detail });
    for (const [i, q] of queries.entries()) {
      const { hits } = batch.results_by_query[q];
      assert.ok(hits.some(r => r.id === families[i] + '-' + detail), q);
      assert.ok(hits.every(r => r.illustration.detail === detail));
    }
    const page = await call('search_icons', { detail, limit: 1 });
    assert.ok(page.total >= families.length);
    assert.equal(page.results[0].illustration.detail, detail);
  }
  assert.deepEqual(await call('search_icons', { query }), unfiltered);
  const { results_by_query: batch } = await call('batch_search_icons', { queries: ['microscope'], detail: 'basic' });
  assert.equal(batch.microscope.total, 0);
  assert.equal(batch.microscope.missing_guidance.retry_without_detail, true);
});

test('paired illustrations expose compact discovery data and working edit targets', async () => {
  for (const family of families) {
    for (const detail of levels) {
      const id = family + '-' + detail;
      const peer = family + '-' + (detail === 'basic' ? 'detailed' : 'basic');
      const { results: [hit] } = await call('search_icons', { query: id, detail });
      const { icons: [icon] } = await call('get_icon_details', { ids: [id] });
      const { illustration } = await loader.getMeta(id);
      assert.equal(hit.id, id);
      assert.deepEqual(hit.illustration, { family, detail, role: illustration.role });
      assert.equal(hit.view, illustration.view);
      assert.ok(hit.relations.matchedViews.includes(peer));
      assert.deepEqual(icon.illustration, illustration);
      assert.equal(icon.view, illustration.view);
      if (family === 'apple-spur') assert.doesNotMatch(hit.dock || '', /soil|roots/);
      const baseline = await call('render_icon_svg', { id, overrides: {} });
      for (const part of illustration.recolor) {
        assert.ok(icon.parts[part]);
        const result = await call('render_icon_svg', { id, overrides: { [part]: '#123456' } });
        assert.deepEqual(result.matched_parts, [part]);
        assert.notEqual(result.svg, baseline.svg, id + '#' + part);
        assert.ok(result.svg.includes('#123456'));
      }
      for (const part of illustration.hide) {
        assert.ok(icon.parts[part]);
        const result = await call('render_icon_svg', { id, hide_parts: [part] });
        assert.ok(baseline.svg.includes('id="' + part + '"'));
        assert.ok(!result.svg.includes('id="' + part + '"'));
      }
    }
  }
});
