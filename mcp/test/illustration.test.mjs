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
    'leaf': 'leaf-blade-basic', '叶片': 'leaf-blade-basic', '水稻植株': 'rice-plant-basic',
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

test('search preserves distinct views and separates them from related organs', async () => {
  async function find(id) {
    const { results } = await call('search_icons', { query: id });
    return results.find(m => m.id === id).relations;
  }
  const rosette = await find('arabidopsis-rosette');
  assert.deepEqual(rosette.matchedViews, ['arabidopsis-vegetative-basic', 'arabidopsis-vegetative-detailed']);
  assert.ok((await find('petri-dish-top')).matchedViews.includes('petri-dish-side'));
  assert.ok((await find('silique-cross-section')).pairsWith.includes('rapeseed-silique'));
  const nodule = await find('root-nodule-section');
  assert.ok(nodule.pairsWith.includes('soybean-pod'));
  assert.equal(nodule.matchedViews, undefined);
});

test('plant sections keep tissue edits when retrieved by their Chinese names', async () => {
  const sections = [
    ['双子叶植物根横切面', 'root-cross-section-dicot', 'casparian-strips', 'epidermis-cell-2'],
    ['叶片横切面', 'leaf-cross-section', 'gas-exchange', 'guard-cell-left'],
    ['花药横切面', 'anther-cross-section', 'tapetum', 'microspores'],
    ['心形胚', 'embryo-heart-stage', 'hypophysis-qc', 'suspensor'],
    ['拟南芥根尖纵切面', 'root-tip-longitudinal', 'endodermis', 'cortex'],
    ['根冠平衡细胞', 'columella-statocyte-root', 'gravity-vector', 'amyloplast-statoliths'],
    ['内皮层凯氏带', 'endodermis-casparian-strip', 'symplastic-route', 'apoplastic-route'],
    ['侧根原基', 'root-lateral-primordium', 'lrp-outer-dome', 'lrp-inner-stele'],
    ['筛板与筛孔', 'sieve-plate-pore', 'translocating-cargo', 'companion-organelles'],
    ['蓼型胚囊', 'ovule-embryo-sac-polygonum', 'egg-cell-group', 'synergid-cells'],
    ['导管与管胞', 'xylem-vessel-tracheid', 'spiral-tracheid', 'xylem-vessel'],
    ['嫁接不亲和', 'graft-union-incompatible', 'necrotic-barrier', 'stunted-callus'],
    ['嫁接口维管重连', 'graft-union-reconnected', 'phloem-bridges', 'xylem-bridges'],
    ['盐渍土壤', 'soil-saline', 'pore-ions', 'salt-efflorescence-crust']
  ];
  for (const [query, id, part, neighbor] of sections) {
    const { results } = await call('search_icons', { query, limit: 1 });
    assert.equal(results[0]?.id, id, query);
    const options = { id, edition: 'color', css_mode: 'inline' };
    const edited = await call('render_icon_svg', { ...options, overrides: { [part]: '#2941fa' } });
    assert.ok(edited.svg.includes('#2941fa'), part);
    const hidden = await call('render_icon_svg', { ...options, hide_parts: [part] });
    assert.ok(!hidden.svg.includes('id="' + part + '"'), part);
    assert.ok(hidden.svg.includes('id="' + neighbor + '"'), neighbor);
  }
  const c4 = await call('search_icons', { query: 'C4 叶片横切面', limit: 1 });
  assert.equal(c4.results[0]?.id, 'leaf-cross-section-c4');
});

test('a graft joint can be extracted and each partner recolored without its growth extensions', async () => {
  for (const id of ['graft-cleft', 'graft-splice', 'graft-union-wrapped']) {
    const args = { id, edition: 'color', fit: 'bbox', css_mode: 'inline',
      hide_parts: ['shoot-extension', 'stock-extension', 'roots'],
      overrides: { 'scion-stem': '#ac824b', 'rootstock-stem': '#385c70' } };
    const joint = await call('render_icon_svg', args);
    assert.doesNotMatch(joint.svg, /id="(?:root-axis|shoot-neck|stock-neck|scion-leaf-lower|rootstock-basal-leaf)"/);
    assert.match(joint.svg, /#ac824b/);
    assert.match(joint.svg, /#385c70/);
    assert.ok(joint.height < 100 && joint.height > 60, id);
    if (id === 'graft-union-wrapped') {
      assert.match(joint.svg, /id="tape-band-1"/);
      const bare = await call('render_icon_svg', { ...args, hide_parts: [...args.hide_parts, 'graft-tape-wrap'] });
      assert.doesNotMatch(bare.svg, /id="tape-/);
      assert.match(bare.svg, /id="wrapped-wedge"/);
    }
  }
});

test('graft shoots can shed individual leaves without removing the stem or a neighboring leaf', async () => {
  for (const id of ['graft-cleft', 'graft-splice', 'graft-union-wrapped']) {
    const { svg } = await call('render_icon_svg', {
      id, edition: 'color', css_mode: 'inline',
      hide_parts: ['scion-leaf-mid', 'scion-leaf-flush', 'scion-leaf-front'],
      overrides: { 'scion-leaf-lower-blade': '#304e45' }
    });
    assert.doesNotMatch(svg, /id="scion-leaf-(?:mid|flush|front)(?:-|")/);
    for (const part of ['shoot-neck', 'scion-leaf-upper-petiole', 'apical-bud', 'root-axis']) {
      assert.ok(svg.includes(`id="${part}"`), `${id}: ${part}`);
    }
    assert.match(svg, /id="scion-leaf-lower-blade"[^>]*fill="#304e45"/);
  }
});

test('stress cues retain an editable exposure independently of response or ion labels', async () => {
  const uv = await call('render_icon_svg', { id: 'cue-uv-radiation', hide_parts: ['lesion-spark'] });
  assert.match(uv.svg, />UV-B</);
  assert.doesNotMatch(uv.svg, />ROS</);
  for (const id of ['cue-heavy-metal', 'cue-salt-nacl']) {
    const hide_parts = id === 'cue-heavy-metal' ? ['exposure-ions'] : ['ion-sodium', 'ion-chloride'];
    const body = await call('render_icon_svg', { id, hide_parts });
    assert.doesNotMatch(body.svg, /<text\b/);
    assert.match(body.svg, /id="(?:main-prism|halite-cube-front)"/);
  }
});

test('temperature ticks clear the capillary and the highlighted graduation meets the liquid level', async () => {
  for (const [id, mark] of [['cue-chilling', 'tick-4c'], ['cue-freezing', 'tick-neg4c'], ['cue-heat-stress', 'tick-42c']]) {
    const svg = await loader.getGraySvg(id);
    const column = Number(svg.match(/id="liquid-column"[^>]*d="M[\d.]+ ([\d.]+)/)[1]);
    const ticks = Array.from(svg.matchAll(/id="(tick-[^"]+)"[^>]*d="M([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)"/g));
    assert.equal(ticks.length, 25);
    for (const [, key, x, y, end, y2] of ticks) {
      assert.ok(Number(x) > 77 && Number(end) > Number(x), key);
      assert.equal(y, y2);
    }
    assert.equal(Number(ticks.find(([, key]) => key === mark)[3]), column);
  }
});

test('the drawing prompt carries the brief, scientific constraints and canonical source style', async () => {
  const brief = 'Show fine lateral veins at 256 px.';
  const prompt = await server.getPrompt('draw_svgcase_element', { entity: 'broad leaf', detail: 'detailed', brief });
  const text = prompt.messages[0].content.text;
  assert.match(text, /Draw the detailed version/);
  assert.ok(text.includes(brief));
  assert.match(text, /genotype/i);
  assert.match(text, /continuous leaf surface/i);
  assert.match(text, /shared tangent/i);
  assert.match(text, /recess the stalk and calyx/i);
  assert.match(text, /seat before placing/i);
  const sample = await loader.getGraySvg('leaf-blade-basic');
  assert.ok(text.includes(sample.match(/<style>[\s\S]+?<\/style>/)[0]));
  await assert.rejects(server.getPrompt('draw_svgcase_element', { detail: 'complex' }), /detail/);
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
  const seedling = await noDocs.getPrompt('draw_mineral_plate_element', { entity: 'seedling' });
  assert.match(seedling.messages[0].content.text, /intact stem/i);
  for (const entity of ['germinating seed', '玉米萌发']) {
    const sprout = await noDocs.getPrompt('draw_mineral_plate_element', { entity });
    assert.match(sprout.messages[0].content.text, /pole of emergence/i);
  }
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
  assert.ok(tokens.green && materials.foliage && materials.fern && materials.steel);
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

test('a graft figure can be edited at plant, tissue and cell scales independently', async () => {
  const svg = await readFile(new URL('../examples/plant-anatomy.svg', import.meta.url), 'utf8');
  const result = await call('hydrate_figure_svg', { svg });
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.resolved.length, 4);
  const ids = Array.from(result.svg.matchAll(/\sid="([^"]+)"/g), m => m[1]);
  assert.equal(ids.length, new Set(ids).size);
  const present = (n, part) => ids.includes(result.resolved[n].slotId + '__' + part);
  assert.match(result.svg, /<g id="soil-profile" display="none">\s*<g [^>]*data-svgcase="soil-hydrated"/);
  assert.ok(present(1, 'scion-leaf-front-blade') && present(1, 'scion-leaf-front-petiole'));
  assert.ok(present(0, 'capillary-water') && !present(0, 'fine-earth'));
  assert.ok(present(1, 'roots') && present(1, 'wrapped-wedge') && !present(1, 'graft-tape-wrap'));
  assert.ok(present(2, 'phloem-bridge-right') && present(2, 'xylem-bridge-right'));
  assert.ok(present(3, 'sieve-plate-2') && !present(3, 'mobile-solutes'));
  assert.ok(ids.includes('example-transport'));
});

test('declared plant anatomy edits change the rendered part and leave source SVGs intact', async () => {
  const index = JSON.parse(await readFile(new URL('../../mcp-index.json', import.meta.url), 'utf8'));
  const reviewed = index.icons.filter(i => i.category === 'plant-anatomy' && i.illustration);
  assert.ok(reviewed.some(i => i.id === 'graft-cleft'));
  for (const { id } of reviewed) {
    const { illustration, description } = await loader.getMeta(id);
    const options = { id, edition: 'color', css_mode: 'inline', fit: 'canvas' };
    const raw = (await call('render_icon_svg', options)).svg;
    for (const part of illustration.hide) {
      assert.ok(description.parts[part] && raw.includes('id="' + part + '"'), id + ' / ' + part);
      const edited = await call('render_icon_svg', { ...options, hide_parts: [part] });
      assert.ok(!edited.svg.includes('id="' + part + '"'), id + ' / ' + part);
    }
    for (const part of illustration.recolor) {
      const edited = await call('render_icon_svg', { ...options, overrides: { [part]: '#2941fa' } });
      assert.ok(description.parts[part]);
      const node = edited.svg.split('<').find(s => s.includes('id="' + part + '"'));
      assert.ok(node?.split('>')[0].includes('#2941fa'), id + ' / ' + part);
    }
    assert.equal((await call('render_icon_svg', options)).svg, raw);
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
  assert.ok(present(1, 'panicle-right-branch-1-grain-7-pedicel'));
  assert.ok(present(2, 'grain-sterile-lemma') && present(3, 'caryopsis-embryo'));
  for (const i of [2, 3]) {
    const prefix = result.resolved[i].slotId + '__';
    assert.ok(!ids.some(id => id.startsWith(prefix + 'pedicel-') || id.startsWith(prefix + 'spikelet-')));
  }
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
  const legacy = (await call('search_icons', { query: 'rice panicle grain' })).results.find(r => r.id === 'rice-panicle-grain');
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

test('hiding a leaf removes its entire junction and preserves the opposite leaf and stem', async () => {
  for (const detail of levels) for (const stage of ['seedling', 'whole', 'flowering', 'fruiting']) {
    const id = `plant-${stage}-${detail}`;
    const args = { id, edition: 'mono' };
    const { svg } = await call('render_icon_svg', args);
    const stem = svg.match(/<path id="stem"[^>]*>/)?.[0];
    assert.ok(stem, id);
    const pairs = stage === 'seedling' ? ['cotyledon', 'upper'] : ['upper', 'lower', 'rear'];
    for (const pair of pairs) for (const side of ['left', 'right']) {
      const key = pair + '-' + side;
      const group = pair === 'cotyledon' ? key : 'leaf-' + key;
      const opposite = pair + (side === 'left' ? '-right' : '-left');
      const edited = await call('render_icon_svg', { ...args, hide_parts: [group] });
      for (const part of ['blade', 'petiole', 'channel', 'midrib']) {
        assert.ok(svg.includes(`id="${key}-${part}"`), id + ' ' + key);
        assert.ok(!edited.svg.includes(`id="${key}-${part}"`), id + ' ' + key);
        assert.ok(edited.svg.includes(`id="${opposite}-${part}"`), id + ' ' + opposite);
      }
      assert.ok(edited.svg.includes(stem), id);
    }
  }
});

test('hiding a seedling shoot leaves only the root system', async () => {
  for (const detail of levels) for (const plant of ['cucumber', 'watermelon', 'carrot', 'strawberry']) {
    const id = `${plant}-seedling-${detail}`;
    const { svg } = await call('render_icon_svg', { id, hide_parts: ['shoot'] });
    assert.ok(svg.includes('id="primary-root"'), id);
    assert.doesNotMatch(svg, /id="(?:hypocotyl|cotyledon-|leaf-petiole|first-leaf|true-leaf)/, id);
  }
});

test('series, stage, form and detail are independent of one another and of search caching', async () => {
  const series = 'broadleaf-plant';
  const all = await call('search_icons', { series });
  assert.equal(all.total, 10);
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

test('each plant stage has reciprocal Basic and Detailed entries with biology and editable organs', async () => {
  const manifest = JSON.parse(await readFile(new URL('../../manifest.json', import.meta.url)));
  const paired = manifest.filter(x => x.categories[0] === 'plants-crops' && x.series?.stage && x.detail);
  const series = new Set(paired.map(x => x.series.id));
  const expected = [
    'apple', 'arabidopsis', 'banana', 'broadleaf-plant', 'carrot', 'cherry', 'citrus',
    'coffee', 'cotton', 'cucumber', 'dodder', 'grape', 'lychee', 'maize', 'mango',
    'marchantia', 'medicago', 'nicotiana', 'onion', 'peach', 'pear', 'pepper',
    'pineapple', 'populus', 'potato', 'rapeseed', 'rice', 'setaria', 'sorghum',
    'soybean', 'strawberry', 'tea', 'tomato', 'watermelon', 'wheat'
  ];
  assert.deepEqual(expected.filter(id => !series.has(id)), []);
  assert.ok(!manifest.some(x => x.id.startsWith('physcomitrium-')));
  for (const id of series) {
    const browse = await call('search_icons', { series: id, limit: 25 });
    const stages = [...new Set(browse.results.map(x => x.series.stage))];
    assert.equal(browse.total, paired.filter(x => x.series.id === id).length);
    const ordinary = ['germination', 'seedling', 'vegetative', 'flowering', 'fruiting'];
    const required = {
      marchantia: ['gemma', 'thallus', 'gemma-cups', 'female', 'male'],
      dodder: ['germination', 'seedling', 'attachment', 'flowering', 'fruiting']
    }[id] || (['banana', 'potato', 'pineapple'].includes(id)
      ? ['sprouting', 'establishment', ...ordinary.slice(2)] : ordinary);
    assert.deepEqual(stages.filter(s => required.includes(s)), required, id);
    for (const stage of stages) {
      const pair = browse.results.filter(x => x.series.stage === stage);
      assert.deepEqual(pair.map(x => x.illustration.detail), levels, id + ' ' + stage);
      const [a, b] = await Promise.all(pair.map(item => loader.getMeta(item.id)));
      assert.equal(a.illustration.family, b.illustration.family);
      assert.equal(a.illustration.view, b.illustration.view);
      for (const [entry, mate] of [[a, b], [b, a]]) {
        assert.ok(entry.relations.matchedViews.includes(mate.id), entry.id);
        const { biology, parts, scope } = entry.description;
        assert.ok(biology && scope && Object.keys(parts).length, entry.id);
        for (const key of ['hide', 'recolor']) {
          assert.ok(entry.illustration[key].length && entry.illustration[key].every(p => parts[p]), entry.id);
        }
      }
      const drawings = await Promise.all(pair.map(async x => (await loader.getGraySvg(x.id)).replace(x.id, '')));
      assert.notEqual(drawings[0], drawings[1], id + ' ' + stage);
    }
  }
});

test('germination preserves the dispersal unit and editable emergence site at both levels', async () => {
  for (const [query, family, organ, growth] of [
    ['拟南芥萌发', 'arabidopsis', 'seed-coat', 'radicle'],
    ['本氏烟草萌发', 'nicotiana', 'seed-coat', 'radicle'],
    ['玉米发芽', 'maize', 'grain-body', 'coleoptile'],
    ['胡萝卜萌发', 'carrot', 'covering', 'axis'],
    ['草莓萌发', 'strawberry', 'covering', 'axis']
  ]) {
    const { results } = await call('search_icons', { query });
    assert.deepEqual(results.map(x => x.id), levels.map(level => family + '-germination-' + level));
    for (const { id } of results) {
      const meta = await loader.getMeta(id);
      assert.ok(meta.description.parts[organ] && meta.description.parts[growth], id);
      const { svg, matched_parts } = await call('render_icon_svg', {
        id, edition: 'color', overrides: { [organ]: '#123456', [growth]: '#789abc' }
      });
      for (const part of [organ, growth]) assert.ok(matched_parts.includes(part), id);
      assert.ok(svg.includes('#123456') && svg.includes('#789abc'), id);
    }
  }
});

test('species and stage intent wins over incidental matches without changing the taxon or organ', async () => {
  const queries = {
    '拟南芥莲座': 'arabidopsis-rosette', '本氏烟草幼苗': 'nicotiana-seedling-basic',
    'Oryza sativa seedling': 'rice-seedling-basic', '水稻灌浆': 'rice-plant-basic',
    '马铃薯块茎膨大': 'potato-tuber-bulking-basic', '马铃薯结果期': 'potato-fruiting-basic',
    '棉花结铃': 'cotton-fruiting-basic', '玉米吐丝': 'maize-flowering-basic',
    '大豆结荚': 'soybean-fruiting-basic', '草莓匍匐茎': 'strawberry-runner-basic',
    '苹果树': 'apple-vegetative-basic', '苹果开花期详细版': 'apple-flowering-detailed',
    'pineapple flowering': 'pineapple-flowering-basic',
    '香蕉剑叶吸芽': 'banana-sprouting-basic', 'Musa sword sucker': 'banana-sprouting-basic',
    '香蕉幼株': 'banana-establishment-basic', '香蕉抽蕾详细版': 'banana-flowering-detailed',
    '地钱雄托': 'marchantia-male-basic', '番茄结果期': 'tomato-fruiting-basic',
    '狗尾草开花': 'setaria-flowering-basic', '蛋白RNA复合体': 'protein-rna-complex'
  };
  for (const [query, id] of Object.entries(queries)) {
    const hits = await call('search_icons', { query });
    assert.equal(hits.results[0]?.id, id, query);
  }
  for (const query of ['Setaria italica', 'foxtail millet', '谷子', '地钱开花',
    '小立碗藓结果', '小立碗藓原丝体', 'physcomitrium-gametophyte', 'Physcomitrium patens']) {
    assert.equal((await call('search_icons', { query })).total, 0, query);
  }
  assert.equal((await call('search_icons', { query: '水稻灌浆', kind: 'base' })).total, 2);
  assert.equal((await call('search_icons', { query: '水稻灌浆', stage: 'seedling' })).total, 0);
});

test('banana organ queries retain part matches and distinguish a bearing shoot from a detached hand', async () => {
  for (const [query, id, part] of [
    ['香蕉卷叶', 'banana-vegetative-basic', 'cigar'],
    ['香蕉叶鞘', 'banana-vegetative-detailed', 'outer-sheath'],
    ['香蕉假茎', 'banana-establishment-basic', 'pseudostem'],
    ['香蕉雌花子房', 'banana-flowering-detailed', 'flower-1-1-1-ovary'],
    ['香蕉雄花蕾', 'banana-fruiting-basic', 'terminal-bud'],
    ['香蕉花序轴', 'banana-fruiting-detailed', 'rachis'],
    ['香蕉果梳', 'banana-fruiting-basic', 'hand-1'],
    ['香蕉果指', 'banana-hand', 'banana-finger-1']
  ]) {
    const { results } = await call('search_icons', { query });
    const hit = results.find(item => item.id === id);
    assert.ok(hit?.matched_parts.includes(part), query + ' / ' + id + ' / ' + part);
  }
});

test('maize searches distinguish the silking plant, terminal tassel and opened ear', async () => {
  for (const [query, id, part] of [
    ['玉米胚芽鞘', 'maize-germination-basic', 'coleoptile'],
    ['玉米第一叶', 'maize-seedling-basic', 'leaf-lower'],
    ['玉米叶鞘', 'maize-vegetative-basic', 'leaf-lower-right-sheath'],
    ['玉米穗位叶', 'maize-flowering-basic', 'leaf-lower-right'],
    ['玉米雌穗', 'maize-flowering-basic', 'ear'],
    ['玉米花丝', 'maize-flowering-basic', 'silks'],
    ['玉米雄穗', 'maize-tassel'],
    ['玉米花药', 'maize-tassel', 'exerted-anthers'],
    ['玉米棒', 'maize-ear-cob'],
    ['玉米籽粒', 'maize-ear-cob', 'kernel-rows'],
    ['玉米拔节', 'maize-vegetative-basic'],
    ['玉米灌浆详细版', 'maize-fruiting-detailed']
  ]) {
    const { results: [hit] } = await call('search_icons', { query });
    assert.equal(hit?.id, id, query);
    if (part) assert.ok(hit.matched_parts.includes(part), query + ' / ' + part);
  }
});

test('tea searches distinguish plant stages, the plucked shoot and individual organs', async () => {
  for (const [query, id, part] of [
    ['茶树', 'tea-vegetative-basic'],
    ['茶树胚根', 'tea-germination-basic', 'radicle'],
    ['茶树幼苗', 'tea-seedling-basic'],
    ['茶树开花期详细版', 'tea-flowering-detailed'],
    ['茶树花梗', 'tea-flowering-basic', 'flower-1-stalk'],
    ['茶树果梗', 'tea-fruiting-basic', 'fruit-1-stalk'],
    ['一芽二叶', 'tea-shoot'],
    ['茶树嫩梢', 'tea-shoot'],
    ['茶树顶芽', 'tea-shoot', 'tea-bud'],
    ['茶树叶柄', 'tea-shoot', 'tea-leaf-2-petiole'],
    ['茶树叶脉', 'tea-shoot', 'tea-leaf-2-midrib'],
    ['茶树侧脉', 'tea-shoot', 'tea-leaf-2-vein-1'],
    ['tea leaf venation', 'tea-shoot'],
    ['茶树雄蕊', 'tea-flower', 'stamen-anthers'],
    ['茶树蒴果', 'tea-capsule'],
    ['茶籽', 'tea-capsule', 'tea-seeds']
  ]) {
    const { results: [hit] } = await call('search_icons', { query });
    assert.equal(hit?.id, id, query);
    if (part) assert.ok(hit.matched_parts.includes(part), query + ' / ' + part);
  }
});

test('tea shoot veins use light filled paths and each leaf owns its petiole', async () => {
  const id = 'tea-shoot';
  const original = await loader.getGraySvg(id);
  const { palettes } = await loader.getMeta(id);
  for (const n of [1, 2]) {
    const leaf = 'tea-leaf-' + n;
    const { svg } = await call('render_icon_svg', { id, hide_parts: [leaf] });
    assert.ok(!svg.includes('id="' + leaf + '-'));
    for (const part of ['tea-leaf-' + (3 - n) + '-petiole', 'tea-stem', 'tea-bud']) {
      assert.ok(svg.includes('id="' + part + '"'), part);
    }
    const veins = Object.keys(palettes[0].fills).filter(k => k.startsWith(leaf + '-vein-'));
    assert.equal(veins.length, 14);
    for (const part of [leaf + '-midrib', ...veins]) {
      assert.match(original, new RegExp('id="' + part + '" class="fill(-accent)?"'));
      for (const { fills } of palettes) assert.ok(fills[part], part);
    }
  }
});

test('rapeseed searches separate the flowering shoot, attached siliques and opened fruit', async () => {
  for (const [query, id, part] of [
    ['油菜', 'rapeseed-flowering-basic'],
    ['油菜胚根', 'rapeseed-germination-basic', 'radicle'],
    ['油菜子叶', 'rapeseed-seedling-basic', 'cotyledons'],
    ['油菜莲座叶', 'rapeseed-vegetative-basic', 'rosette'],
    ['油菜盛花期详细版', 'rapeseed-flowering-detailed'],
    ['油菜花序', 'rapeseed-flowering-basic', 'cluster-1'],
    ['油菜花梗', 'rapeseed-flowering-basic', 'cluster-1-stalk-1'],
    ['油菜花瓣', 'rapeseed-flowering-basic', 'cluster-1-flower-1-petal-1'],
    ['油菜花蕾', 'rapeseed-flowering-basic', 'cluster-1-bud-1'],
    ['油菜结角期', 'rapeseed-fruiting-basic'],
    ['油菜长角果期详细版', 'rapeseed-fruiting-detailed'],
    ['油菜果梗', 'rapeseed-fruiting-basic', 'raceme-1-silique-1-pedicel'],
    ['rapeseed pedicel', 'rapeseed-fruiting-basic', 'raceme-1-silique-1-pedicel'],
    ['油菜长角果', 'rapeseed-silique'],
    ['canola pod', 'rapeseed-silique'],
    ['rapeseed pod', 'rapeseed-silique'],
    ['oilseed rape pod', 'rapeseed-silique'],
    ['油菜果瓣', 'rapeseed-silique', 'silique-valve-left'],
    ['油菜假隔膜', 'rapeseed-silique', 'false-septum'],
    ['油菜果喙', 'rapeseed-silique', 'silique-beak'],
    ['油菜种柄', 'rapeseed-silique', 'funiculus-1']
  ]) {
    const { results: [hit] } = await call('search_icons', { query });
    assert.equal(hit?.id, id, query);
    if (part) assert.ok(hit.matched_parts.includes(part), query + ' / ' + part);
  }
});

test('removing a rapeseed flower or silique takes its own stalk but leaves the adjacent organ and axis', async () => {
  for (const level of levels) {
    for (const [stage, group, parts, neighbor, axis] of [
      ['flowering', 'cluster-1-flower-1', ['cluster-1-stalk-1', 'cluster-1-flower-1-calyx', 'cluster-1-flower-1-petal-1'],
        'cluster-1-stalk-2', 'cluster-1-branch'],
      ['fruiting', 'raceme-1-silique-1', ['pedicel', 'receptacle', 'body', 'beak'].map(k => 'raceme-1-silique-1-' + k),
        'raceme-1-silique-2-pedicel', 'stem']
    ]) {
      const id = 'rapeseed-' + stage + '-' + level;
      const original = await loader.getGraySvg(id);
      const { svg } = await call('render_icon_svg', {
        id, hide_parts: [group], overrides: { [neighbor]: '#123456' }
      });
      for (const part of [group, ...parts]) {
        assert.ok(original.includes(`id="${part}"`) && !svg.includes(`id="${part}"`), part);
      }
      for (const part of [axis, neighbor]) assert.ok(svg.includes(`id="${part}"`), part);
      assert.ok(svg.includes('#123456'));
    }
  }
});

test('soybean searches distinguish attached pods from the opened legume and its seeds', async () => {
  for (const [query, id, part] of [
    ['大豆', 'soybean-fruiting-basic'],
    ['大豆胚根', 'soybean-germination-basic', 'radicle'],
    ['大豆子叶', 'soybean-seedling-basic', 'cotyledons'],
    ['大豆三出复叶', 'soybean-vegetative-basic', 'leaf-1'],
    ['大豆花序', 'soybean-flowering-basic', 'raceme-1'],
    ['大豆结荚', 'soybean-fruiting-basic'],
    ['大豆鼓粒期详细版', 'soybean-fruiting-detailed'],
    ['大豆荚簇', 'soybean-fruiting-basic', 'pod-cluster-1'],
    ['大豆总花梗', 'soybean-fruiting-basic', 'peduncle-1'],
    ['大豆荚柄', 'soybean-fruiting-basic', 'pod-1-pedicel'],
    ['soybean pedicel', 'soybean-fruiting-basic', 'pod-1-pedicel'],
    ['大豆荚果', 'soybean-pod'],
    ['soybean pod', 'soybean-pod'],
    ['大豆荚壁', 'soybean-pod', 'pod-valve-upper'],
    ['大豆种脐', 'soybean-pod', 'seed-hilum-1'],
    ['大豆珠柄', 'soybean-pod', 'funiculus-1']
  ]) {
    const { results: [hit] } = await call('search_icons', { query });
    assert.equal(hit?.id, id, query);
    if (part) assert.ok(hit.matched_parts.includes(part), query + ' / ' + part);
  }
});

test('a soybean pod can be removed with its own stalk and calyx while retaining its neighbor', async () => {
  for (const level of levels) {
    const id = 'soybean-fruiting-' + level;
    const original = await loader.getGraySvg(id);
    const { svg } = await call('render_icon_svg', {
      id, hide_parts: ['pod-1'], overrides: { 'pod-2-valve': '#123456' }
    });
    for (const part of ['pod-1', 'pod-1-pedicel', 'pod-1-calyx', 'pod-1-valve']) {
      assert.ok(original.includes(`id="${part}"`) && !svg.includes(`id="${part}"`), part);
    }
    for (const part of ['peduncle-1', 'pod-2-pedicel', 'pod-2-calyx', 'pod-2-valve']) {
      assert.ok(svg.includes(`id="${part}"`), part);
    }
    assert.ok(svg.includes('#123456'));
  }
});

test('rice searches distinguish flowering, panicle attachments and dehulled grain', async () => {
  for (const [query, id, part] of [
    ['水稻', 'rice-plant-basic'],
    ['水稻种子根', 'rice-germination-basic', 'radicle'],
    ['水稻胚芽鞘', 'rice-germination-basic', 'coleoptile'],
    ['水稻叶鞘', 'rice-seedling-basic', 'leaf-front-sheath'],
    ['水稻分蘖期', 'rice-vegetative-basic'],
    ['水稻扬花期详细版', 'rice-flowering-detailed'],
    ['水稻花药', 'rice-flowering-basic', 'panicle-right-branch-3-spikelet-3-anther'],
    ['水稻旗叶', 'rice-flowering-basic', 'leaf-flag-main'],
    ['水稻灌浆', 'rice-plant-basic'],
    ['稻穗', 'rice-panicle-grain'],
    ['水稻穗轴', 'rice-panicle-grain', 'rachis-axis'],
    ['水稻一次枝梗', 'rice-panicle-grain', 'rachis-branch-1'],
    ['水稻二次枝梗', 'rice-panicle-grain', 'secondary-branch-1'],
    ['水稻小穗梗', 'rice-panicle-grain', 'pedicel-front-12'],
    ['rice pedicel', 'rice-panicle-grain', 'pedicel-front-12'],
    ['水稻内稃', 'rice-panicle-grain', 'grain-palea'],
    ['带壳稻谷', 'rice-panicle-grain', 'hulled-grain'],
    ['糙米', 'rice-panicle-grain', 'caryopsis-grain'],
    ['brown rice', 'rice-panicle-grain', 'caryopsis-grain']
  ]) {
    const { results: [hit] } = await call('search_icons', { query });
    assert.equal(hit?.id, id, query);
    if (part) assert.ok(hit.matched_parts.includes(part), query + ' / ' + part);
  }
});

test('a rice spikelet can be removed together with its pedicel while retaining the branch', async () => {
  for (const [id, group, pedicel, support] of [
    ['rice-panicle-grain', 'spikelet-front-12-unit', 'pedicel-front-12', 'rachis-branch-3'],
    ...levels.flatMap(level => [
      ['rice-plant-' + level, 'panicle-right-branch-1-grain-7', 'panicle-right-branch-1-grain-7-pedicel', 'panicle-right-branch-1-axis'],
      ['rice-flowering-' + level, 'panicle-right-branch-3-spikelet-3-unit', 'panicle-right-branch-3-spikelet-3-pedicel', 'panicle-right-branch-3-stalk']
    ])
  ]) {
    const original = await loader.getGraySvg(id);
    assert.ok(original.includes(`id="${pedicel}"`), id);
    const { svg } = await call('render_icon_svg', { id, hide_parts: [group], overrides: { [support]: '#123456' } });
    assert.ok(!svg.includes(`id="${pedicel}"`) && !svg.includes(`id="${group}"`), id);
    assert.ok(svg.includes(`id="${support}"`) && svg.includes('#123456'), id);
  }
});

test('wheat searches distinguish the growing plant, flowering parts and the isolated spike', async () => {
  for (const [query, id, part] of [
    ['小麦', 'wheat-fruiting-basic'],
    ['小麦胚芽鞘', 'wheat-germination-basic', 'coleoptile'],
    ['小麦种子根', 'wheat-germination-basic', 'seminal-root-1'],
    ['小麦第一叶', 'wheat-seedling-basic', 'leaf-front'],
    ['小麦叶鞘', 'wheat-vegetative-basic', 'leaf-main-1-sheath'],
    ['小麦分蘖', 'wheat-vegetative-basic'],
    ['小麦旗叶', 'wheat-flowering-basic', 'leaf-flag-main'],
    ['小麦扬花期详细版', 'wheat-flowering-detailed'],
    ['小麦花药', 'wheat-flowering-basic', 'spike-center-spikelet-6-anther'],
    ['小麦灌浆', 'wheat-fruiting-basic'],
    ['小麦的麦穗', 'wheat-spike-head'],
    ['小麦穗轴', 'wheat-spike-head', 'rachis'],
    ['小麦穗下节间', 'wheat-spike-head', 'spike-peduncle'],
    ['小麦顶生小穗', 'wheat-spike-head', 'spikelet-inner-17'],
    ['小麦颖片', 'wheat-spike-head', 'far-glumes'],
    ['小麦外稃', 'wheat-spike-head', 'lemma-ribs'],
    ['麦芒', 'wheat-spike-head', 'spike-awns'],
    ['wheat awns', 'wheat-spike-head', 'spike-awns']
  ]) {
    const { results: [hit] } = await call('search_icons', { query });
    assert.equal(hit?.id, id, query);
    if (part) assert.ok(hit.matched_parts.includes(part), query + ' / ' + part);
  }
});

test('maize and wheat organ edits retain the support and remove associated details', async () => {
  for (const [id, group, detail, support] of [
    ['maize-tassel', 'exerted-anthers', 'anther-lobes', 'central-rachis'],
    ['maize-ear-cob', 'kernel-rows', 'crown-mid-1', 'cob-base'],
    ['wheat-spike-head', 'spike-awns', 'awn-17', 'spikelet-outer-8'],
    ['wheat-spike-head', 'glume-veins', 'glume-nerve-8', 'spikelet-inner-8'],
    ...levels.flatMap(level => [
      ['wheat-seedling-' + level, 'seminal-roots', 'central-root', 'subcrown'],
      ['wheat-flowering-' + level, 'spike-center-spikelet-6-stamens', 'spike-center-spikelet-6-anther', 'spike-center-spikelet-6-glume'],
      ['wheat-fruiting-' + level, 'spike-center-awns', 'spike-center-awn-5', 'spike-center-rachis'],
      ['maize-seedling-' + level, 'seed-roots', 'central-root', 'mesocotyl'],
      ['maize-flowering-' + level, 'ear', 'silks', 'leaf-lower-right-sheath'],
      ['maize-fruiting-' + level, 'silks', 'silk-1', 'ear-shank']
    ])
  ]) {
    const original = await loader.getGraySvg(id);
    assert.ok(original.includes(`id="${detail}"`), id);
    const { svg } = await call('render_icon_svg', { id, hide_parts: [group], overrides: { [support]: '#123456' } });
    assert.ok(!svg.includes(`id="${detail}"`), id);
    assert.ok(svg.includes(`id="${support}"`) && svg.includes('#123456'), id);
  }
});

test('retired entries resolve in search, details and rendering without duplicating old artwork', async () => {
  const { RETIRED_ICONS } = globalThis.SVGCASE_CORE;
  for (const [old, id] of Object.entries(RETIRED_ICONS)) {
    const search = await call('search_icons', { query: old });
    assert.equal(search.results[0]?.id, id, old);
    assert.equal((await call('get_icon_details', { id: old })).icons[0].id, id);
    const { svg } = await call('render_icon_svg', { id: old, edition: 'mono' });
    assert.ok(svg.includes('id="' + id + '"'), old);
    if (id === 'complex-symbol') {
      assert.ok(svg.includes('>' + old.slice(0, 4).toUpperCase() + '</text>'));
      assert.doesNotMatch(svg, /#c0cedd|#e3caba/i);
    }
  }
  const slots = ['tomato-plant', 'prc1-disc', 'prc2-disc'].map((id, i) =>
    '<g data-svgcase-ref="' + id + '" data-box="' + 200*i + ' 0 190 200" data-hide="root-system"/>');
  const result = await call('hydrate_figure_svg', { svg: '<svg xmlns="http://www.w3.org/2000/svg">' + slots.join('') + '</svg>' });
  assert.deepEqual(result.missing, []);
  assert.doesNotMatch(result.svg, /__roots"/);
  assert.match(result.svg, />PRC1<\/text>/);
  assert.match(result.svg, />PRC2<\/text>/);
  const custom = await call('render_icon_svg', { id: 'protein-trimer', text_overrides: { 'label-b': 'B2' } });
  assert.match(custom.svg, />B2<\/text>/);
});
