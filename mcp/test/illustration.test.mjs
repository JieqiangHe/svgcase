import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createSvgcaseMcpServer, TOOL_DEFINITIONS } from '../core.mjs';
import { createFsLoader } from '../stdio.mjs';

const loader = createFsLoader(fileURLToPath(new URL('../../', import.meta.url)));
const server = createSvgcaseMcpServer(loader);
const families = ['rice-plant', 'plant-whole', 'plant-seedling', 'leaf-blade', 'microcentrifuge-open', 'apple-spur'];
const levels = ['basic', 'detailed'];

async function call(name, args) {
  const result = await server.callTool(name, args);
  assert.ok(!result.isError, JSON.stringify(result.structuredContent.error));
  return result.structuredContent;
}

test('bare subjects stay distinct from interactions, slides and tubes', async () => {
  const targets = {
    '植物': 'plant-whole-basic', 'plant': 'plant-whole-basic', '幼苗': 'plant-seedling-basic',
    'leaf': 'leaf-blade-basic', '叶片': 'leaf-blade-basic', '水稻植株': 'rice-plant',
    '愈伤组织': 'tissue-culture-callus', '组培苗': 'tissue-culture-plantlet',
    '植物细胞': 'plant-cell-overview', 'RNA 结合蛋白': 'rna-binding-rrm', '移动mRNA': 'mrna-mobile',
    '多组学整合': 'multiomics-integration', 'multi-omics integration': 'multiomics-integration',
    '基因表达矩阵': 'omics-feature-matrix', '单细胞多组学': 'single-cell-multiome',
    '深度学习': 'neural-network-deep', 'deep learning': 'neural-network-deep',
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
  const brief = 'Show fine lateral veins at 256 px.';
  const prompt = await server.getPrompt('draw_mineral_plate_element', { entity: 'broad leaf', detail: 'detailed', brief });
  const text = prompt.messages[0].content.text;
  assert.match(text, /Draw the detailed version/);
  assert.ok(text.includes(brief));
  assert.match(text, /genotype/i);
  assert.match(text, /continuous leaf surface/i);
  assert.match(text, /recess the stalk and calyx/i);
  assert.match(text, /seat before placing/i);
  const sample = await loader.getGraySvg('leaf-blade-basic');
  assert.ok(text.includes(sample.match(/<style>[\s\S]+?<\/style>/)[0]));
  await assert.rejects(server.getPrompt('draw_mineral_plate_element', { detail: 'complex' }), /detail/);
});

test('a weak match on the host or color does not supply the wrong organism', async () => {
  const queries = ['fruit fly', '果蝇', 'green leaf beetle', '叶蝉', 'open rotary evaporator', 'unlisted pome', 'unlisted panicle'];
  const { results_by_query: rows } = await call('batch_search_icons', { queries });
  for (const q of queries.slice(0, 4)) {
    assert.equal(rows[q].total, 0, q);
    assert.ok(!rows[q].missing_guidance.custom_mineral_plate);
    assert.match(rows[q].missing_guidance.advice, /unresolved/);
  }
  for (const [q, pattern] of [['open rotary evaporator', /hinge/i], ['unlisted pome', /peel/i], ['unlisted panicle', /growth axis/i]]) {
    assert.match(rows[q].missing_guidance.custom_mineral_plate.note, pattern);
  }
  const noDocs = createSvgcaseMcpServer({ ...loader, getDoc: async () => null });
  const prompt = await noDocs.getPrompt('draw_mineral_plate_element', { entity: 'rotary evaporator' });
  assert.match(prompt.messages[0].content.text, /hinge/i);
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
    const queries = [query, 'whole plant', 'plant seedling', 'leaf blade', '开盖微量离心机', '苹果果枝'];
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

test('series, stage, form and detail are independent of one another and of search caching', async () => {
  const series = 'broadleaf-plant';
  const all = await call('search_icons', { series });
  assert.equal(all.total, 4);
  for (const [stage, family] of [['seedling', 'plant-seedling'], ['vegetative', 'plant-whole']]) {
    for (const detail of levels) {
      const id = family + '-' + detail;
      const args = { series, stage, detail, form: 'upright' };
      const single = await call('search_icons', args);
      assert.equal(single.total, 1);
      assert.equal(single.results[0].id, id);
      assert.deepEqual(single.results[0].series, { id: series, stage, form: 'upright' });
      const batch = await call('batch_search_icons', { queries: ['plant'], ...args });
      assert.deepEqual(batch.results_by_query.plant.hits.map(r => r.id), [id]);
      const { icons: [asset] } = await call('get_icon_details', { ids: [id] });
      assert.deepEqual(asset.series, single.results[0].series);
      assert.deepEqual(asset.series_members.map(m => m.id).sort(), all.results.map(m => m.id).sort());
    }
  }
  assert.deepEqual(await call('search_icons', { series }), all);
  assert.equal((await call('search_icons', { series, form: 'wilted' })).total, 0);
  assert.equal((await call('search_icons', { series: 'plant-stress', form: 'wilted' })).results[0].id, 'plant-drought-wilted');
  const forms = await call('search_icons', { series: 'plant-stress', detail: 'detailed' });
  assert.equal(new Set(forms.results.map(hit => hit.series.form)).size, 7);
  assert.ok(forms.results.every(hit => hit.tiling.step === 216));
  assert.equal((await call('search_icons', { series: 'plant-tissue-culture' })).total, 2);
  assert.equal((await call('search_icons', { series, exclude_categories: ['plants-crops'] })).total, 0);
  assert.equal((await call('search_icons', { query: 'deep learning', exclude_categories: ['ai-ml'] })).results.some(i => i.id === 'neural-network-deep'), false);
});

test('a removed organism leaves no image, host substitute or automatic drawing suggestion', async () => {
  for (const query of ['aphid', 'whitefly', '蚜虫口针', '昆虫', 'caterpillar on leaf']) {
    const result = await call('search_icons', { query });
    assert.equal(result.total, 0, query);
    assert.equal(result.missing_guidance.custom_mineral_plate, undefined);
  }
  assert.equal((await call('search_icons', { query: 'root-knot-nematode' })).results[0].id, 'root-knot-nematode');
});

test('omics tables change modality without inventing measurements', async () => {
  const id = 'omics-feature-matrix';
  const base = await call('render_icon_svg', { id });
  assert.equal(base.palette, 'neutral');
  for (const palette of ['transcriptome', 'proteome', 'metabolome']) {
    const r = await call('render_icon_svg', { id, palette });
    assert.equal(r.palette, palette);
    assert.notEqual(r.svg, base.svg);
    assert.doesNotMatch(r.svg, /<text\b/);
  }
});

test('the plant template preserves proportions across botanical, RNA and data panels', async () => {
  const svg = await readFile(new URL('../examples/plant-research.svg', import.meta.url), 'utf8');
  const result = await call('hydrate_figure_svg', { svg });
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.resolved.length, 10);
  const ids = Array.from(result.svg.matchAll(/\sid="([^"]+)"/g), match => match[1]);
  assert.equal(ids.length, new Set(ids).size);
  assert.ok(ids.some(id => id.endsWith('__rrm-1')));
  assert.ok(!ids.some(id => id.includes('__rna-contact-pad-')));
  for (const slot of result.resolved) {
    const hidden = slot.id === 'rna-binding-rrm' ? [1, 2, 3].map(n => 'rna-contact-pad-' + n) : [];
    const { bbox: [x, y, right, bottom] } = await call('render_icon_svg', { id: slot.id, hide_parts: hidden, fit: 'bbox' });
    const [, , width, height] = slot.renderedBox;
    assert.ok(Math.abs(width / height - (right - x) / (bottom - y)) < 0.01, slot.id);
  }
});
