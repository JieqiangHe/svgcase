import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createSvgcaseMcpServer, TOOL_DEFINITIONS } from '../core.mjs';
import { createFsLoader } from '../stdio.mjs';

const loader = createFsLoader(fileURLToPath(new URL('../../', import.meta.url)));
const server = createSvgcaseMcpServer(loader);
const CORE = globalThis.SVGCASE_CORE;

async function render(args, provider = server) {
  const result = await provider.callTool('render_icon_svg', args);
  const data = result.structuredContent;
  assert.ok(!result.isError, data.error);
  const root = CORE.parseSvgTree(data.svg);
  assert.equal(root.tag, args.strip_outer_svg ? 'g' : 'svg');
  if (!args.strip_outer_svg) assert.equal(CORE.getAttr(root, 'viewBox'), data.viewBox);
  if (args.fit !== 'canvas') {
    assert.equal(data.fit, 'bbox');
    const [x, y, w, h] = data.viewBox.split(' ').map(Number);
    assert.deepEqual([w, h], [data.width, data.height]);
    if (!args.strip_outer_svg) {
      assert.equal(CORE.getAttr(root, 'width'), String(w));
      assert.equal(CORE.getAttr(root, 'height'), String(h));
    }
    if (data.bbox.some(Boolean)) {
      const [x1, y1, x2, y2] = data.bbox;
      assert.ok(x < x1 && y < y1 && x + w > x2 && y + h > y2);
    }
  }
  return data;
}

test('render fits artwork by default and supports the original canvas on request', async () => {
  const tool = TOOL_DEFINITIONS.find(t => t.name === 'render_icon_svg');
  const fit = tool.inputSchema.properties.fit;
  assert.deepEqual(fit.enum, ['canvas', 'bbox']);
  assert.equal(fit.default, 'bbox');
  const id = 'arabidopsis-fruiting-detailed';
  const fitted = await render({ id });
  assert.equal(fitted.viewBox, '68 20 138 215');
  assert.deepEqual(await render({ id, fit: 'bbox' }), fitted);
  const full = await render({ id, fit: 'canvas' });
  assert.equal(full.viewBox, '0 0 256 256');
  const invalid = await server.callTool('render_icon_svg', { id, fit: 'stretch' });
  assert.equal(invalid.isError, true);
  assert.match(invalid.structuredContent.error, /fit/);
});

test('compact wrappers and group fragments keep coordinates and styles', async () => {
  for (const css_mode of ['inline', 'classes']) {
    const args = { id: 'mrna-mobile', css_mode, id_prefix: 'plot_', palette: 'tracked-blue' };
    const full = await render({ ...args, fit: 'canvas' });
    const tight = await render(args);
    assert.deepEqual(tight.bbox, [20, 106, 236, 151]);
    assert.equal(tight.viewBox, '18 104 220 49');
    assert.equal(tight.svg.slice(tight.svg.indexOf('>')), full.svg.slice(full.svg.indexOf('>')));
    const group = await render({ ...args, strip_outer_svg: true });
    assert.equal(group.viewBox, tight.viewBox);
    assert.match(group.svg, /id="plot_rna-strand"/);
    assert.match(group.svg, /#4b698b/);
    assert.equal(group.svg.includes('<style>'), css_mode === 'classes');
    assert.doesNotMatch(group.svg, /<svg|transform=/);
  }
});

test('removing groups and stubs changes bounds, while zero-height strokes retain padding', async () => {
  const fit = 'bbox';
  const plain = await render({ id: 'mrna-mobile', edition: 'mono', fit,
    hide_parts: ['cap-5p', 'rna-highlight', 'poly-a-tail'] });
  assert.deepEqual(plain.bbox, [25, 106, 196, 149]);
  const pump = await render({ id: 'v-atpase-vacuolar-pump', strip_membrane: true, fit });
  assert.deepEqual(pump.bbox, pump.strippedBbox);
  const line = await render({ id: 'promoter', fit, hide_parts: ['core-element', 'tss-arrow'] });
  assert.deepEqual(line.bbox, [24, 128, 232, 128]);
  assert.equal(line.viewBox, '22 126 212 4');
  assert.match(line.svg, /stroke-width="2"/);
});

test('compact tiling respects the tile axis, local hiding and label replacements', async () => {
  const args = { id: 'soil-saline', tiles: 3 };
  const row = await render(args);
  assert.deepEqual(row.bbox, [20, 76, 668, 216]);
  assert.equal((await render({ ...args, fit: 'canvas' })).viewBox, '0 0 688 256');
  const partial = await render({ ...args, hide_parts: ['soil-saline-t1'] });
  assert.deepEqual(partial.bbox, [236, 76, 668, 216]);
  assert.match(partial.svg, /translate\(216 0\)/);
  const label = 'WWWWWWWWWWWWWWWWWWWWWW';
  const named = await render({ ...args, text_overrides: { 'label-pore-na-t3': label } });
  assert.ok(named.bbox[2] >= 432 + 156 + label.length * 14 / 2);
  // The bundled library uses horizontal repeats. Exercise the other supported
  // axis with the same measured geometry and a local index entry.
  const info = (await loader.getMcpIndex()).icons.find(ic => ic.id === args.id);
  const vertical = createSvgcaseMcpServer({ ...loader, getMcpIndex: async () => ({
    icons: [{ ...info, tiling: { ...info.tiling, axis: 'y' } }]
  }) });
  const column = await render({ ...args, edition: 'mono' }, vertical);
  assert.deepEqual(column.bbox, [20, 76, 236, 648]);
  assert.match(column.svg, /translate\(0 432\)/);
});

test('edited labels can extend beyond the canvas and disappear cleanly', async () => {
  const args = { id: 'base-adenine', fit: 'bbox', css_mode: 'classes' };
  const next = await render({ ...args, text_overrides: { 'symbol-a': 'WWW & WWW' } });
  assert.ok(next.bbox[0] < 0 && next.bbox[2] > 256);
  assert.match(next.svg, /WWW &amp; WWW/);
  const omitted = await render({ ...args, hide_parts: ['symbol-a'], text_overrides: { 'symbol-a': 'WWW & WWW' } });
  assert.deepEqual(omitted.bbox, [80, 52, 176, 204]);
  const empty = await render({ ...args, hide_parts: ['purine-body'], text_overrides: { 'symbol-a': '' } });
  assert.deepEqual(empty.bbox, [0, 0, 0, 0]);
  assert.match(empty.warning, /No visible parts/);
  assert.equal(empty.viewBox, '0 0 256 256');
  await render({ id: 'promoter', fit: 'bbox', strip_outer_svg: true, hide_parts: ['promoter'] });
});
