// From the svgcase repository root, run node scripts/review_queue.mjs > review-queue.csv
// Regeneration starts a fresh queue. Keep a separate copy of completed reviews.
// Subject lists are editorial sampling choices, not measurements of visual quality.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = file => JSON.parse(readFileSync(file, 'utf8'));
const manifest = read('manifest.json');
const items = new Map(manifest.map(({ id }) => [id, read('meta/' + id + '.json')]));
assert.equal(items.size, manifest.length, 'Duplicate catalog ID');
const samples = {
  'Rice water stress': [
    'rice-plant-basic', 'rice-plant-detailed', 'rice-flowering-detailed', 'soil-drought-cracked',
    'stoma-grass-dumbbell', 'abscisic-acid', 'pyr1-pp2c-snrk2', 'membrane-bilayer', 'ion-channel-gated'
  ],
  'Plant development and form': [
    'plant-seedling-basic', 'plant-seedling-detailed', 'plant-whole-basic', 'plant-whole-detailed',
    'leaf-blade-basic', 'leaf-blade-detailed', 'plant-control-healthy', 'plant-drought-wilted'
  ],
  'Plant biotechnology': [
    'tissue-culture-callus', 'tissue-culture-plantlet', 'micropipette', 'pipette-tip', 'microscope-compound'
  ],
  'Grafting and RNA transport': [
    'graft-plant-scion-stock', 'mrna-mobile', 'phloem-sieve-companion', 'leaf-cross-section',
    'apple-spur-basic', 'apple-spur-detailed'
  ],
  'Multi-omics and prediction': [
    'omics-feature-matrix', 'multiomics-integration', 'neural-network-deep', 'feature-attribution-shap'
  ],
  'RNA research overview': [
    'microcentrifuge-open-basic', 'microcentrifuge-open-detailed', 'microcentrifuge-tube',
    'sequencer-nanopore', 'direct-rna-sequencing', 'mrna', 'rna-stem-loop',
    'rna-binding-rrm', 'heatmap-cluster', 'attention-matrix-heatmap'
  ]
};
const sceneFor = new Map();
for (const [scene, ids] of Object.entries(samples)) {
  for (const id of ids) if (items.has(id)) sceneFor.set(id, scene);
}
function policy(meta) {
  // The absence of a provenance record is not independent proof of authorship.
  if (!Object.hasOwn(meta, 'provenance')) return 'original candidate';
  if (meta.provenance?.some(p => p.handling === 'faithful-restoration')) return 'preserve original restoration';
  return 'check provenance before editing';
}
function peerFor(meta) {
  const info = meta.illustration;
  if (!info) return '';
  const other = info.detail === 'basic' ? 'detailed' : 'basic';
  return (meta.relations?.matchedViews || []).filter(id => {
    const peer = items.get(id);
    return peer?.illustration?.family === info.family && peer.illustration.detail === other &&
      peer.illustration.view === info.view && peer.relations?.matchedViews?.includes(meta.id);
  }).join(' | ');
}
const fields = [
  'ID', 'Subject', 'Category', 'Kind', 'Editorial policy', 'Provenance handling', 'Source license',
  'Series', 'Stage', 'Form', 'Family', 'Visual detail', 'View', 'Matched basic or detailed peer', 'Example scene',
  'Color SVG', 'Mono SVG', 'Metadata', 'Review status', 'Reviewer', 'Evidence or figure link',
  'Silhouette at 64 px', 'Structure at 256 px', 'Print size and context', 'Edit test and outcome',
  'Decision', 'Notes'
];
const quote = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
const emit = row => {
  assert.equal(row.length, fields.length);
  process.stdout.write(row.map(quote).join(',') + '\r\n');
};
emit(fields);
// Start with the named cross-category comparisons, then keep the other assets grouped by subject.
const remaining = [...items.keys()].filter(id => !sceneFor.has(id)).sort((a, b) =>
  items.get(a).categories[0].localeCompare(items.get(b).categories[0]) || a.localeCompare(b));
for (const id of [...sceneFor.keys(), ...remaining]) {
  const meta = items.get(id);
  assert.equal(meta.id, id);
  const info = meta.illustration;
  const sources = key => [...new Set((meta.provenance || []).map(p => p[key]))].join(' | ');
  emit([
    id, meta.name, meta.categories[0], meta.kind, policy(meta), sources('handling'), sources('license'),
    meta.series?.id, meta.series?.stage, meta.series?.form, info?.family, info?.detail, info?.view, peerFor(meta), sceneFor.get(id),
    'icons-color/' + id + '.svg', 'icons/' + id + '.svg', 'meta/' + id + '.json',
    'Pending', '', '', '', '', '', '', '', ''
  ]);
}
