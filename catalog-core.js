/* svgcase shared catalog & MCP core engine (MIT License)
 * Single source of truth for SVG Case color tokens, color/tonal-outline engine,
 * seamless tiling composer, inline-CSS flattener, categories, and tiered EN/ZH search.
 * Isomorphic: runs in Browser, Node.js, EdgeOne Pages Functions, and Cloudflare Workers.
 */
(function (global) {
'use strict';

const VERSION = '1.10.0';
const CREDIT_STANDARD = 'Scientific vector elements from svgcase / svguest (https://www.svguest.online/), licensed under CC BY 4.0.';
const CREDIT_COMPACT = 'Icons via svgcase (https://www.svguest.online/, CC BY 4.0)';

const ACRONYMS = new Set([
  'dna', 'rna', 'atp', 'utr', 'cds', 'pcr', 'mrna', 'trna', 'ncrna',
  'ai', 'ml', 'mlp', 'cnn', 'rnn', 'gnn', 'vae', 'gan', 'llm', 'rag',
  'moe', 'kv', 'vit', 'svm', 'msa', 'rlhf', 'shap', 'plm'
]);
const FILLABLE = new Set(['path', 'circle', 'ellipse', 'rect', 'polygon', 'text']);
const GRAY_CLS = new Set(['fill', 'fill-accent', 'fill-deep']);
const LEAF_SHAPES = new Set(['path', 'circle', 'ellipse', 'rect', 'line', 'polygon', 'polyline', 'text']);
const CATEGORY_ORDER = [
  'plants-crops',
  'plant-anatomy',
  'cells-membranes',
  'nucleic-acids',
  'proteins',
  'molecules-marks',
  'labware',
  'omics-charts',
  'ai-ml'
];
const CATEGORY_LABELS = {
  'plants-crops': 'Plants & Crops',
  'plant-anatomy': 'Plant Anatomy',
  'cells-membranes': 'Cells & Membranes',
  'nucleic-acids': 'Nucleic Acids',
  'proteins': 'Proteins & Complexes',
  'molecules-marks': 'Molecules & Marks',
  'labware': 'Labware & Assays',
  'omics-charts': 'Omics & Charts',
  'ai-ml': 'AI & Machine Learning'
};
const REL_LABELS = {
  pairsWith: 'Pairs with',
  matchedViews: 'Matched view',
  components: 'Component',
  formsComplexes: 'In complex',
  attachesTo: 'Attaches to',
  acceptsMarks: 'Accepts mark',
  docksInto: 'Docks into'
};

// Role colors (DESIGN.md §5): [tint (-1), light (-2), mid (-3), deep (-4)]
const MINERAL_TOKENS = {
  green:   ['#e8f3eb', '#c1dcc9', '#8bbb9a', '#4b8b5e'],
  teal:    ['#e8f2f1', '#c2dbd8', '#8db9b3', '#4d8981'],
  blue:    ['#e7edf3', '#c0cedd', '#89a1bd', '#4b698b'],
  violet:  ['#ece9f1', '#ccc5d8', '#9f93b4', '#655681'],
  red:     ['#f5e7e6', '#e2bfbb', '#c8867e', '#98473e'],
  orange:  ['#f5ece5', '#e3caba', '#c89c7e', '#98623e'],
  yellow:  ['#f7f2e3', '#e7dab6', '#cdb779', '#9a813c'],
  earth:   ['#efe6d6', '#d4c2a3', '#a0825d', '#6e5638'],
  neutral: ['#ebedef', '#cbcfd2', '#9da3aa', '#606b76']
};

// Explicit pigment and material choices for illustrations. Keep the original
// role palette and the nearest-family conversion of legacy colors unchanged.
const MATERIAL_TOKENS = {
  foliage: ['#e2e8ca', '#b3c78b', '#759963', '#456b51'],
  fern:    ['#e8efd4', '#b9cc96', '#89aa70', '#567b5f'],
  sage:    ['#eaf1d7', '#aecb9d', '#75a380', '#47735b'],
  olive:   ['#e7efbc', '#bed971', '#8da949', '#536339'],
  straw:   ['#faf0d3', '#eace89', '#c29b51', '#886639'],
  peel:    ['#f6d6b4', '#e39978', '#ce6458', '#a24646'],
  blush:   ['#f9e1c9', '#edac84', '#dc7660', '#b84e4b'],
  ceramic: ['#f5f9fc', '#d4e1ed', '#a2bbd0', '#637f9b'],
  steel:   ['#e5eef5', '#b6cbdc', '#7896af', '#354f68'],
  aqua:    ['#e3f6f4', '#a6dfd7', '#55bcae', '#285e67']
};
const MINERAL_TOKEN_META = new Map();
for (const [family, tones] of Object.entries({ ...MINERAL_TOKENS, ...MATERIAL_TOKENS })) {
  tones.forEach((hex, idx) => {
    MINERAL_TOKEN_META.set(hex, { family, tone: idx + 1, name: `${family}-${idx + 1}` });
  });
}

const MINERAL_TOKEN_SET = new Set([
  '#ffffff',
  '#1a1a1a',
  ...MINERAL_TOKEN_META.keys()
]);

const ROLE_FAMILIES = [
  { role: 'DNA, chromatin DNA, exons / gene bodies', family: 'blue' },
  { role: 'RNA, cleavage sites, stress signals, damage', family: 'red' },
  { role: 'Protein subunits (assign in order)', family: 'teal -> violet -> blue' },
  { role: 'Membrane lipids, ATP and small molecules, label badges', family: 'yellow' },
  { role: 'Covalent marks, histone octamer core', family: 'orange' },
  { role: 'Chloroplasts, leaves, living plant tissue (young light, mature deep)', family: 'green' },
  { role: 'Roots, soil, seed coats, woody stems', family: 'earth' },
  { role: 'Glassware, plastic consumables, instrument housings (liquids: blue-2)', family: 'neutral' }
];

function escHtml(s) {
  return String(s).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

function fmtRichText(text) {
  const codeSlots = [];
  const escaped = escHtml(text).replace(/`([^`]+)`/g, (_, code) => {
    const idx = codeSlots.push(`<code>${code}</code>`) - 1;
    return `\u0000${idx}\u0000`;
  });
  return escaped
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\u0000(\d+)\u0000/g, (_, idx) => codeSlots[Number(idx)]);
}

function fmtCategory(slug) {
  if (slug === 'all') return 'All';
  if (Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, slug)) return CATEGORY_LABELS[slug];
  return slug.split('-').map((w, i) => {
    if (ACRONYMS.has(w)) return w === 'mrna' ? 'mRNA' : w === 'trna' ? 'tRNA' : w === 'ncrna' ? 'ncRNA' : w.toUpperCase();
    return i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w;
  }).join(' ');
}

function toSvgDataUri(svgText) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText);
}

const NEUTRAL_OUTLINE = '#4a4a4a';
const HEX6_RE = /^#[0-9a-f]{6}$/i;

function hexToHsl(hex) {
  const h6 = String(hex || '').trim().toLowerCase();
  const r = parseInt(h6.slice(1, 3), 16) / 255;
  const g = parseInt(h6.slice(3, 5), 16) / 255;
  const b = parseInt(h6.slice(5, 7), 16) / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  let h = 0;
  let s = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l <= 0.5 ? d / (mx + mn) : d / (2 - mx - mn);
    if (mx === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (mx === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return { h, s, l };
}

function hslToHex(h, s, l) {
  const m2 = l <= 0.5 ? l * (1 + s) : l + s - l * s;
  const m1 = 2 * l - m2;
  const v = hue => {
    if (hue < 0) hue += 1;
    if (hue > 1) hue -= 1;
    if (hue < 1 / 6) return m1 + (m2 - m1) * hue * 6;
    if (hue < 0.5) return m2;
    if (hue < 2 / 3) return m1 + (m2 - m1) * (2 / 3 - hue) * 6;
    return m1;
  };
  const ch = x => Math.floor(x * 255 + 0.5).toString(16).padStart(2, '0');
  return '#' + (s === 0 ? ch(l) + ch(l) + ch(l) : ch(v(h + 1 / 3)) + ch(v(h)) + ch(v(h - 1 / 3)));
}

// SVG Case tonal outline: same hue, s*1.1+0.05, l*0.42 clamped to [0.10, 0.36] (mirrors sync_repo.py tonal_outline).
function tonalOutline(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  let h = 0;
  let s = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l <= 0.5 ? d / (mx + mn) : d / (2 - mx - mn);
    if (mx === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (mx === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  const l2 = Math.max(0.10, Math.min(0.36, l * 0.42));
  const s2 = Math.min(1, s * 1.1 + 0.05);
  const m2 = l2 <= 0.5 ? l2 * (1 + s2) : l2 + s2 - l2 * s2;
  const m1 = 2 * l2 - m2;
  const v = hue => {
    if (hue < 0) hue += 1;
    if (hue > 1) hue -= 1;
    if (hue < 1 / 6) return m1 + (m2 - m1) * hue * 6;
    if (hue < 0.5) return m2;
    if (hue < 2 / 3) return m1 + (m2 - m1) * (2 / 3 - hue) * 6;
    return m1;
  };
  const ch = x => Math.floor(x * 255 + 0.5).toString(16).padStart(2, '0');
  return '#' + (s2 === 0 ? ch(l2) + ch(l2) + ch(l2) : ch(v(h + 1 / 3)) + ch(v(h)) + ch(v(h - 1 / 3)));
}

// Map legacy colors to the nearest role token (DESIGN.md §5.3).
const FAMILY_HUE_CENTERS = [
  ['red', 6],
  ['orange', 24],
  ['yellow', 44],
  ['green', 138],
  ['teal', 172],
  ['blue', 212],
  ['violet', 262]
];

function remapToMineralToken(hex) {
  const norm = String(hex || '').trim().toLowerCase();
  if (!HEX6_RE.test(norm)) {
    return { input: hex, error: 'Expected 6-digit hex color like #c1dcc9' };
  }
  if (MINERAL_TOKEN_META.has(norm)) {
    const info = MINERAL_TOKEN_META.get(norm);
    return {
      input: norm,
      exactToken: true,
      token: norm,
      tokenName: info.name,
      family: info.family,
      tone: info.tone,
      tonalOutline: tonalOutline(norm)
    };
  }
  const { h, s, l } = hexToHsl(norm);
  if (l > 0.975) {
    return { input: norm, exactToken: norm === '#ffffff', token: '#ffffff', tokenName: 'white', family: 'white', tone: 0, skipped: true, tonalOutline: NEUTRAL_OUTLINE };
  }
  if (l < 0.16) {
    return { input: norm, exactToken: norm === '#1a1a1a', token: '#1a1a1a', tokenName: 'ink', family: 'ink', tone: 4, skipped: true, tonalOutline: '#1a1a1a' };
  }
  const s2 = s < 0.06 ? s : (0.10 + 0.30 * s);
  const l2 = s < 0.06 ? l : Math.max(0, Math.min(0.95, 0.24 + 0.70 * l));
  const deg = h * 360;
  let family = 'neutral';
  if (s2 >= 0.12) {
    if (deg >= 18 && deg <= 50 && s < 0.42) {
      family = 'earth';
    } else {
      let bestDist = Infinity;
      for (const [fam, center] of FAMILY_HUE_CENTERS) {
        let diff = Math.abs(deg - center);
        if (diff > 180) diff = 360 - diff;
        if (diff < bestDist) {
          bestDist = diff;
          family = fam;
        }
      }
    }
  }
  const tone = l2 > 0.86 ? 1 : (l2 > 0.70 ? 2 : (l2 > 0.48 ? 3 : 4));
  const token = MINERAL_TOKENS[family][tone - 1];
  return {
    input: norm,
    exactToken: false,
    remapped: hslToHex(h, s2, l2),
    token,
    tokenName: `${family}-${tone}`,
    family,
    tone,
    tonalOutline: tonalOutline(token)
  };
}

// ---------- Isomorphic pure-JS mini XML/SVG DOM (zero DOMParser dependency) ----------
function parseXmlAttrs(attrStr) {
  const attrs = [];
  const re = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(attrStr)) !== null) {
    attrs.push([m[1], m[2] !== undefined ? m[2] : m[3]]);
  }
  return attrs;
}

function getAttr(node, name) {
  if (!node || !node.attrs) return null;
  for (let i = 0; i < node.attrs.length; i++) {
    if (node.attrs[i][0] === name) return node.attrs[i][1];
  }
  return null;
}

function setAttr(node, name, value) {
  const val = String(value);
  for (let i = 0; i < node.attrs.length; i++) {
    if (node.attrs[i][0] === name) {
      node.attrs[i][1] = val;
      return;
    }
  }
  node.attrs.push([name, val]);
}

function removeAttr(node, name) {
  if (!node || !node.attrs) return;
  for (let i = node.attrs.length - 1; i >= 0; i--) {
    if (node.attrs[i][0] === name) node.attrs.splice(i, 1);
  }
}

function cloneSvgNode(node) {
  if (node.type === 'text' || node.type === 'comment') {
    return { type: node.type, raw: node.raw };
  }
  return {
    type: 'element',
    tag: node.tag,
    attrs: node.attrs.map(([k, v]) => [k, v]),
    children: node.children.map(cloneSvgNode)
  };
}

function parseSvgTree(xmlText) {
  const src = String(xmlText || '');
  const rootWrap = { type: 'document', children: [] };
  const stack = [rootWrap];
  const tokenRe = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<\/([a-zA-Z_:][\w:.-]*)\s*>|<([a-zA-Z_:][\w:.-]*)((?:\s+[a-zA-Z_:][\w:.-]*\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  let lastIdx = 0;
  let m;
  while ((m = tokenRe.exec(src)) !== null) {
    if (m.index > lastIdx) {
      stack[stack.length - 1].children.push({ type: 'text', raw: src.slice(lastIdx, m.index) });
    }
    lastIdx = tokenRe.lastIndex;
    const tok = m[0];
    if (tok.startsWith('<!--')) {
      stack[stack.length - 1].children.push({ type: 'comment', raw: tok });
    } else if (tok.startsWith('<?')) {
      continue;
    } else if (m[1]) {
      if (stack.length > 1) stack.pop();
    } else if (m[2]) {
      const node = {
        type: 'element',
        tag: m[2],
        attrs: parseXmlAttrs(m[3] || ''),
        children: []
      };
      stack[stack.length - 1].children.push(node);
      if (m[4] !== '/') {
        stack.push(node);
      }
    }
  }
  if (lastIdx < src.length) {
    stack[stack.length - 1].children.push({ type: 'text', raw: src.slice(lastIdx) });
  }
  const svg = rootWrap.children.find(c => c.type === 'element' && c.tag.toLowerCase() === 'svg')
    || rootWrap.children.find(c => c.type === 'element');
  return svg || null;
}

function serializeSvgNode(node) {
  if (!node) return '';
  if (node.type === 'text' || node.type === 'comment') return node.raw;
  let out = '<' + node.tag;
  for (let i = 0; i < node.attrs.length; i++) {
    const [k, v] = node.attrs[i];
    const safeV = String(v).replace(/"/g, '&quot;');
    out += ` ${k}="${safeV}"`;
  }
  if (!node.children.length) {
    return out + ' />';
  }
  out += '>';
  for (let i = 0; i < node.children.length; i++) {
    out += serializeSvgNode(node.children[i]);
  }
  return out + `</${node.tag}>`;
}

function elementChildren(node) {
  return node && node.children ? node.children.filter(c => c.type === 'element') : [];
}

function walkElements(node, fn) {
  if (!node) return;
  if (node.type === 'element') fn(node);
  if (node.children) {
    for (let i = 0; i < node.children.length; i++) {
      if (node.children[i].type === 'element') walkElements(node.children[i], fn);
    }
  }
}

function applyPaletteToSvg(graySvgText, fillsOrPalette) {
  const fillsMap = fillsOrPalette && fillsOrPalette.fills && typeof fillsOrPalette.fills === 'object'
    ? fillsOrPalette.fills
    : fillsOrPalette;
  if (!fillsMap) return graySvgText;
  const root = parseSvgTree(graySvgText);
  if (!root) return graySvgText;

  const topG = elementChildren(root).find(el => el.tag.toLowerCase() === 'g');
  const rootGid = topG ? (getAttr(topG, 'id') || '') : '';
  const elById = new Map();
  const resolvedFill = new Map();
  const resolvedStroke = new Map();

  function hasGrayFillDescendant(node) {
    let found = false;
    walkElements(node, d => {
      if (found) return;
      const t = d.tag.toLowerCase();
      if (FILLABLE.has(t) && getAttr(d, 'fill') !== 'none') {
        const cl = (getAttr(d, 'class') || '').split(/\s+/);
        if (cl.some(c => GRAY_CLS.has(c))) found = true;
      }
    });
    return found;
  }

  function walk(el, inheritedFillHex, inheritedStrokeHex, explicitSolidOk) {
    const eid = getAttr(el, 'id') || '';
    if (eid) elById.set(eid, el);
    const direct = Boolean(eid && Object.prototype.hasOwnProperty.call(fillsMap, eid));
    const tag = el.tag.toLowerCase();
    const clsList = (getAttr(el, 'class') || '').split(/\s+/).filter(Boolean);

    const fillHex = direct ? fillsMap[eid] : inheritedFillHex;
    let strokeHex = inheritedStrokeHex;
    if (direct && eid !== rootGid) {
      if (tag === 'g') {
        strokeHex = hasGrayFillDescendant(el) ? inheritedStrokeHex : fillsMap[eid];
      } else if ((tag === 'line' || getAttr(el, 'fill') === 'none') && clsList.includes('ink')) {
        strokeHex = fillsMap[eid];
      }
    }

    const solidOk = (direct && eid !== rootGid && tag !== 'g') || explicitSolidOk;
    if (eid) {
      if ((tag === 'line' || getAttr(el, 'fill') === 'none') && clsList.includes('ink') && strokeHex) {
        resolvedStroke.set(eid, strokeHex);
      } else if (FILLABLE.has(tag) && getAttr(el, 'fill') !== 'none' && fillHex) {
        const hasGray = clsList.some(c => GRAY_CLS.has(c));
        if (hasGray || (clsList.includes('solid') && solidOk)) {
          resolvedFill.set(eid, fillHex);
        }
      }
    }
    const kids = elementChildren(el);
    for (let i = 0; i < kids.length; i++) {
      walk(kids[i], fillHex, strokeHex, solidOk);
    }
  }
  walk(root, null, null, false);

  const fillHexToCls = new Map();
  for (const hx of resolvedFill.values()) {
    if (!fillHexToCls.has(hx)) fillHexToCls.set(hx, 'c' + (fillHexToCls.size + 1));
  }
  const strokeHexToCls = new Map();
  for (const hx of resolvedStroke.values()) {
    if (!strokeHexToCls.has(hx)) strokeHexToCls.set(hx, 's' + (strokeHexToCls.size + 1));
  }

  // SVG Case tonal outlines (DESIGN.md §6), mirrored from scripts/sync_repo.py.
  const inkedFill = new Set();
  let grayInkedLeft = false;
  walkElements(root, d => {
    const t = d.tag.toLowerCase();
    const cl = (getAttr(d, 'class') || '').split(/\s+/).filter(Boolean);
    if (!FILLABLE.has(t) || getAttr(d, 'fill') === 'none' || !cl.includes('ink')) return;
    const id = getAttr(d, 'id') || '';
    if (resolvedFill.has(id)) inkedFill.add(resolvedFill.get(id));
    else if (cl.some(c => GRAY_CLS.has(c))) grayInkedLeft = true;
  });

  const styleEl = elementChildren(root).find(el => el.tag.toLowerCase() === 'style');
  if (styleEl) {
    let extraCss = '';
    for (const [hx, cls] of fillHexToCls.entries()) extraCss += `\n    .${cls} { fill:${hx} }`;
    for (const [hx, cls] of strokeHexToCls.entries()) extraCss += `\n    .${cls} { stroke:${hx} }`;
    if (grayInkedLeft) extraCss += `\n    .fill.ink, .fill-accent.ink, .fill-deep.ink { stroke:${NEUTRAL_OUTLINE} }`;
    for (const [hx, cls] of fillHexToCls.entries()) {
      if (inkedFill.has(hx)) extraCss += `\n    .${cls}.ink { stroke:${tonalOutline(hx)} }`;
    }
    const rawCss = styleEl.children.map(c => c.raw || '').join('');
    styleEl.children = [{ type: 'text', raw: rawCss.replace(/[ \t]*$/, '') + extraCss + '\n  ' }];
  }

  for (const [eid, hx] of resolvedFill.entries()) {
    const target = elById.get(eid);
    if (!target) continue;
    const cName = fillHexToCls.get(hx);
    const nextCls = (getAttr(target, 'class') || '')
      .split(/\s+/)
      .filter(Boolean)
      .map(t => (GRAY_CLS.has(t) || t === 'solid') ? cName : t)
      .join(' ');
    setAttr(target, 'class', nextCls);
  }

  for (const [eid, hx] of resolvedStroke.entries()) {
    const target = elById.get(eid);
    if (!target) continue;
    const sName = strokeHexToCls.get(hx);
    const curCls = (getAttr(target, 'class') || '').trim();
    setAttr(target, 'class', curCls ? `${curCls} ${sName}` : sName);
  }

  return serializeSvgNode(root) + '\n';
}

function composeTiledSvg(singleSvgText, tiling, count) {
  if (!tiling || count <= 1) return singleSvgText;
  const root = parseSvgTree(singleSvgText);
  if (!root) return singleSvgText;
  const origIdx = root.children.findIndex(el => el.type === 'element' && el.tag.toLowerCase() === 'g');
  if (origIdx < 0) return singleSvgText;
  const origG = root.children[origIdx];

  const isY = tiling.axis === 'y';
  const step = tiling.step;
  const totalW = isY ? 256 : 256 + (count - 1) * step;
  const totalH = isY ? 256 + (count - 1) * step : 256;
  setAttr(root, 'viewBox', `0 0 ${totalW} ${totalH}`);
  setAttr(root, 'width', String(totalW));
  setAttr(root, 'height', String(totalH));

  const baseId = getAttr(origG, 'id') || 'icon';
  const wrap = {
    type: 'element',
    tag: 'g',
    attrs: [['id', `${baseId}-tiled-${count}x`]],
    children: []
  };

  for (let i = 0; i < count; i++) {
    const clone = cloneSvgNode(origG);
    const suffix = `-t${i + 1}`;
    walkElements(clone, el => {
      const eid = getAttr(el, 'id');
      if (eid) setAttr(el, 'id', eid + suffix);
    });
    if (i > 0) {
      const tx = isY ? 0 : i * step;
      const ty = isY ? i * step : 0;
      setAttr(clone, 'transform', `translate(${tx} ${ty})`);
    }
    wrap.children.push({ type: 'text', raw: '\n    ' });
    wrap.children.push(clone);
  }
  wrap.children.push({ type: 'text', raw: '\n  ' });
  root.children[origIdx] = wrap;
  return serializeSvgNode(root) + '\n';
}

// Parse simple class-based CSS rules from an svgcase <style> block.
function parseSvgStyleRules(cssText) {
  const clean = String(cssText || '').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  let order = 0;
  while ((m = ruleRe.exec(clean)) !== null) {
    const selList = m[1].split(',').map(s => s.trim()).filter(Boolean);
    const decls = [];
    for (const part of m[2].split(';')) {
      const idx = part.indexOf(':');
      if (idx < 0) continue;
      const prop = part.slice(0, idx).trim().toLowerCase();
      const val = part.slice(idx + 1).trim();
      if (prop && val) decls.push([prop, val]);
    }
    if (!decls.length) continue;
    for (const sel of selList) {
      const classes = [];
      const clsRe = /\.([a-zA-Z0-9_-]+)/g;
      let cm;
      while ((cm = clsRe.exec(sel)) !== null) classes.push(cm[1]);
      if (classes.length) {
        rules.push({ classes, spec: classes.length, order: order++, decls });
      }
    }
  }
  return rules;
}

// Flatten <style> class rules into explicit inline presentation attributes (collision-free composition).
function flattenSvgClassesToInline(svgText, opts) {
  const options = opts || {};
  const root = parseSvgTree(svgText);
  if (!root) return svgText;

  let cssText = '';
  for (let i = root.children.length - 1; i >= 0; i--) {
    const ch = root.children[i];
    if (ch.type === 'element' && ch.tag.toLowerCase() === 'style') {
      cssText = ch.children.map(c => c.raw || '').join('') + '\n' + cssText;
      root.children.splice(i, 1);
      if (i > 0 && root.children[i - 1].type === 'text' && /^\s+$/.test(root.children[i - 1].raw)) {
        root.children.splice(i - 1, 1);
        i--;
      }
    }
  }

  const rules = parseSvgStyleRules(cssText);
  const idPrefix = options.idPrefix ? String(options.idPrefix) : '';
  const strokeScale = typeof options.strokeScale === 'number' && isFinite(options.strokeScale) && options.strokeScale > 0
    ? options.strokeScale
    : 1;

  walkElements(root, el => {
    const tag = el.tag.toLowerCase();
    if (tag === 'svg') return;
    if (idPrefix) {
      const eid = getAttr(el, 'id');
      if (eid) setAttr(el, 'id', idPrefix + eid);
    }
    const clsStr = getAttr(el, 'class');
    if (clsStr) {
      const clsSet = new Set(clsStr.split(/\s+/).filter(Boolean));
      const matched = rules
        .filter(r => r.classes.every(c => clsSet.has(c)))
        .sort((a, b) => (a.spec - b.spec) || (a.order - b.order));
      const computed = new Map();
      for (const r of matched) {
        for (const [prop, val] of r.decls) computed.set(prop, val);
      }
      removeAttr(el, 'class');
      for (const [prop, val] of computed.entries()) {
        if (prop === 'stroke-width' && strokeScale !== 1) {
          const num = parseFloat(val);
          if (isFinite(num)) {
            setAttr(el, prop, String(Number((num * strokeScale).toFixed(3))));
            continue;
          }
        }
        setAttr(el, prop, val);
      }
    }
  });

  const topG = elementChildren(root).find(el => el.tag.toLowerCase() === 'g');
  if (topG && options.dataAttrs && typeof options.dataAttrs === 'object') {
    for (const [k, v] of Object.entries(options.dataAttrs)) {
      if (v !== undefined && v !== null && v !== '') setAttr(topG, k, String(v));
    }
  }

  if (options.stripOuterSvg && topG) {
    return serializeSvgNode(topG);
  }
  return serializeSvgNode(root) + '\n';
}

// ---------- part-aware full-text search, relevance ranking & ZH→EN bio glossary ----------
const BIO_LEMMA = {
  opening: 'open', opened: 'open', closing: 'close', closed: 'close', closure: 'close',
  stomatal: 'stoma', signaling: 'signal', signalling: 'signal', transporters: 'transporter',
  channels: 'channel', receptors: 'receptor', pumps: 'pump',
  mitochondria: 'mitochondrion', stomata: 'stoma', cristae: 'crista', grana: 'granum',
  nuclei: 'nucleus', nucleoli: 'nucleolus', plasmodesmata: 'plasmodesma',
  lamellae: 'lamella', papillae: 'papilla', helices: 'helix', matrices: 'matrix',
  apices: 'apex', leaves: 'leaf', ovaries: 'ovary', cortices: 'cortex',
  calyces: 'calyx', hyphae: 'hypha', bacteria: 'bacterium', fungi: 'fungus',
  funiculi: 'funiculus', flagella: 'flagellum', cilia: 'cilium', radii: 'radius',
  peds: 'ped', spores: 'spore', grafting: 'graft', grafted: 'graft',
  chlorotic: 'chlorosis', necrotic: 'necrosis', wilting: 'wilted',
  chilled: 'chilling', frozen: 'freezing', salinity: 'saline', alkalinity: 'alkali',
  methylated: 'methyl', methylation: 'methyl', acetylated: 'acetyl', acetylation: 'acetyl',
  phosphorylated: 'phospho', phosphorylation: 'phospho',
  ubiquitination: 'ubiquitin', ubiquitinated: 'ubiquitin'
};

const NEG_SCOPE_RE = /\b(pairs?\s+(?:directly\s+)?with|reserved\s+for|provided\s+as\s+separate|separate\s+icons?|companion\s+icons?|contrast\s+with|distinguish(?:ing)?\b|rather\s+than|excluded|omitted|not\s+included|synthesized\s+by|consumed\s+by|donates)\b/i;

const ZH_STOP = new Set(['的', '和', '与', '及', '中', '里', '内', '上', '下', '图', '图标', '元素', '示意', '模型', '结构']);

const ZH_TERMS = {
  '模式图': ['working model'],
  '机制图': ['working model'],
  '通用原型': ['working model'],
  '积木': ['working model'],
  '双叶激酶': ['kinase-bilobed'],
  '磷酸酶': ['phosphatase-pocket'],
  '阅读器': ['reader-pocket-domain'],
  '支架蛋白': ['scaffold-adapter-bridge'],
  '四聚体': ['homotetramer-rosette'],
  '六聚体': ['hexamer-aaa-ring'],
  '单链泛素连接酶': ['e3-ligase-monomer'],
  '激素受体': ['hormone-receptor-pocket'],
  '转录激活': ['transcription-activator'],
  '转录抑制': ['transcription-repressor'],
  '无序区': ['disordered-idr-tail'],
  '降解碎片': ['degraded-peptide-debris'],
  '降解碎屑': ['degraded-peptide-debris'],
  '单向转运': ['carrier-uniporter'],
  '机械敏感通道': ['channel-mechanosensitive'],
  '组氨酸激酶': ['receptor-histidine-kinase'],
  '核孔复合体': ['nuclear-pore-complex'],
  '转位子': ['organelle-translocon'],
  '隔离膜': ['phagophore-cup'],
  '吞噬泡': ['phagophore-cup'],
  '空腔自噬体': ['autophagosome-empty'],
  '囊泡融合': ['vacuole-vesicle-fusion'],
  '顺式元件': ['cis-motif-box'],
  '短末端反向重复': ['transposon-mite-tir'],
  '茎环': ['rna-stem-loop'],
  '阳离子': ['ion-cation-bead'],
  '阴离子': ['ion-anion-diamond'],
  '第二信使': ['second-messenger-cyclic'],
  '过硫化': ['mark-persulfide'],
  '脂锚定': ['mark-lipid-anchor'],
  '阻断': ['mark-blocked-cross'],
  '生物胁迫': ['cue-biotic-pathogen'],
  '叶片损伤': ['cue-wounding-herbivory'],
  '机械损伤': ['cue-wounding-herbivory'],
  '淹水': ['cue-hypoxia-flooding'],
  '涝害': ['cue-hypoxia-flooding'],
  '低氧': ['cue-hypoxia-flooding'],
  '重金属': ['cue-heavy-metal'],
  '紫外线': ['cue-uv-radiation'],
  '昼夜节律': ['cue-circadian-clock'],
  '光周期': ['cue-circadian-clock'],
  '蜡质': ['cuticle-wax-barrier'],
  '筛管': ['phloem-sieve-companion'],
  '伴胞': ['phloem-sieve-companion'],
  '木本': ['tree-sapling-whole'],
  '果树': ['tree-sapling-whole'],
  '树苗': ['tree-sapling-whole'],
  '作物': ['plants-crops'], '果蔬': ['plants-crops'], '植物解剖': ['plant-anatomy'],
  '植物细胞': ['plant-cell-overview', 'plant cell'], '细胞器': ['cells-membranes'], '膜结构': ['cells-membranes', 'membrane'],
  '植物互作': ['nlr-resistosome', 'receptor-kinase-lrr', 'agrobacterium', 'root-nodule-section'],
  '非生物胁迫': ['abiotic stress', 'drought', 'salt', 'alkali', 'chilling', 'freezing', 'heat'],
  '表观遗传': ['epigenetics', 'methyl', '5mc'], '表观': ['epigenetics'],
  '核酸': ['nucleic-acids'], '染色质': ['chromatin'], '基因编辑': ['genome editing', 'crispr'],
  '基因组轨道': ['genomic track'], '小分子': ['molecules-marks'], '实验器材': ['labware'],
  '耗材': ['labware'], '仪器': ['labware'], '组学': ['omics-charts'], '图表': ['omics-charts'],
  '生物信息': ['omics-charts', 'bioinformatics'], '生信': ['omics-charts', 'bioinformatics'],
  '转录': ['transcription'], '翻译': ['translation'], '代谢': ['metabolism'],
  '拼接': ['tileable'], '平铺': ['tileable'], '无缝': ['tileable'],
  '横切': ['cross-section', 'cross section'], '纵切': ['longitudinal'], '剖面': ['section', 'cutaway'],
  '切片': ['section'], '整体': ['whole'],

  '叶绿体': ['chloroplast'], '线粒体': ['mitochondrion'], '细胞核': ['nucleus'],
  '核仁': ['nucleolus'], '核孔': ['nuclear-transport-importin', 'nuclear pore'], '核膜': ['nuclear envelope'],
  '内质网': ['endoplasmic-reticulum', 'endoplasmic reticulum', 'er'],
  '高尔基体': ['golgi'], '液泡': ['vacuole'], '液泡膜': ['tonoplast', 'vacuole'], '区室化': ['compartmentalization'], '钠离子': ['na+', 'sodium'],
  '胞间连丝': ['plasmodesma'], '质壁分离': ['plasmolysis'], '质膜': ['membrane-bilayer', 'plasma membrane'],
  '细胞膜': ['membrane-bilayer', 'membrane', 'plasma membrane'], '细胞壁': ['plant-cell-wall-layers', 'cell wall'], '脂双层': ['membrane-bilayer', 'bilayer'],
  '微管': ['microtubule'], '微管蛋白': ['tubulin'], '细胞': ['cell'],
  '类囊体': ['thylakoid'], '基粒': ['granum', 'grana'], '基质': ['stroma', 'matrix'],
  '质体小球': ['plastoglobule'], '线粒体嵴': ['crista'], '嵴': ['crista'],
  '冰晶': ['ice-crystal', 'ice'], '结冰': ['freezing', 'ice'],

  '双螺旋': ['dna-b-helix', 'helix'], '双链': ['duplex'], '单链': ['single-strand'],
  '环状': ['circrna', 'plasmid'], '质粒': ['plasmid'], '核小体': ['nucleosome'],
  '组蛋白': ['histone'], '连接组蛋白': ['h1'], '染色质重塑': ['chromatin-remodeler', 'remodeler'],
  '异染色质': ['chromatin-closed'], '常染色质': ['chromatin-open'], '无核小体区': ['nfr'],
  '碱基对': ['base-pair'], '碱基': ['base'], '腺嘌呤': ['adenine'], '胞嘧啶': ['cytosine'],
  '鸟嘌呤': ['guanine'], '胸腺嘧啶': ['thymine'], '尿嘧啶': ['uracil'],
  '嘌呤': ['purine'], '嘧啶': ['pyrimidine'], '假尿苷': ['pseudouridine'], '肌苷': ['inosine'],
  '甲基转移酶': ['methyltransferase'], '甲基化': ['mark-methyl', 'methylation', 'methyl', '5mc', 'm6a'],
  '去甲基化': ['eraser', 'demethylase', 'methyl', '5mc'], '甲基': ['methyl', 'me'],
  '乙酰化': ['acetylation', 'acetyl', 'ac'], '磷酸化': ['phosphorylation', 'phospho'],
  '泛素化': ['ubiquitin', 'polyub'], '泛素': ['ubiquitin', 'polyub'],
  '糖基化': ['glycan', 'glcnac'], '棕榈酰化': ['palmitoylation'], '异戊二烯化': ['prenylation'],
  '亚硝基化': ['mark-nitrosyl', 'nitrosylation'], '二硫键': ['disulfide'], '巴豆酰化': ['crotonyl'],
  '乳酸化': ['lactyl'], '琥珀酰化': ['succinyl'], '瓜氨酸化': ['citrulline'],
  '修饰': ['modification', 'mark', 'ptm'], '标记': ['mark'],
  '读码器': ['reader'], '写码器': ['writer'], '擦除器': ['eraser'],
  '加帽': ['m7g', 'cap'], '帽子': ['cap'], '多聚腺苷酸': ['poly-a', 'polya'],

  '启动子': ['promoter'], '增强子': ['enhancer'], '外显子': ['exon'], '内含子': ['intron'],
  '终止子': ['terminator'], '编码区': ['cds'], '转录因子': ['transcription-factor', 'transcription factor'],
  '中介体': ['mediator'], '聚合酶': ['polymerase', 'pol'], '解旋酶': ['helicase'],
  '核糖体': ['ribosome'], '剪接体': ['spliceosome'], '剪接': ['splice', 'spliceosome'],
  '蛋白酶体': ['proteasome'], '滑动钳': ['pcna', 'clamp'], '抗病小体': ['resistosome', 'nlr'],
  '受体激酶': ['receptor-kinase', 'lrr'], '受体': ['receptor'], '激酶': ['kinase'],
  '单碱基编辑': ['base-editor'], '先导编辑': ['prime-editor'], '引导编辑': ['prime-editor'],
  '切割': ['cleavage', 'cut'], '切口': ['nick', 'cleavage'], '酶': ['enzyme', 'synthase', 'polymerase', 'transferase'],
  '合酶': ['synthase'], '蛋白': ['protein'], '亚基': ['subunit'], '结构域': ['domain'],
  '活性氧': ['mark-ros-burst', 'ros'], '过氧化氢': ['h2o2', 'mark-ros-burst', 'ros'],
  '超氧阴离子': ['superoxide', 'mark-ros-burst', 'ros'], '抗氧化酶': ['antioxidant', 'enzyme', 'ros'],
  '抗氧化': ['antioxidant', 'ros'], '铁氧还蛋白': ['ferredoxin', 'redox', 'nadph'],
  '氧化还原': ['redox', 'nadph', 'enzyme'], '双端测序': ['paired-end-reads'],
  '长读长': ['long-read-alignment', 'long-read'], '转座子': ['transposon-ltr', 'transposon', 'dna'],
  '逆转座子': ['transposon-ltr', 'retrotransposon'], '共线性': ['synteny-blocks', 'synteny'],
  '染色体': ['chromosome-ideogram', 'chromosome'], '核型': ['chromosome-ideogram', 'karyotype'],
  '着丝粒': ['centromere'], '端粒': ['telomere'], '结构变异': ['structural-variant', 'sv'],
  '倒位': ['sv-inversion', 'inversion'], '缺失': ['sv-deletion', 'deletion'],
  '单核苷酸多态性': ['snp-marker', 'snp'], '差异甲基化': ['methylation-track', 'dmr'],
  '甲基化轨道': ['methylation-track'], '峰轨': ['chip-peak-track', 'peak'],
  '单细胞': ['single-cell-droplet', 'scrna-seq'], '液滴': ['single-cell-droplet', 'droplet'],
  '进化树': ['phylogenetic-tree', 'phylogram'], '系统发育树': ['phylogenetic-tree', 'phylogram'],
  '聚类': ['heatmap-cluster', 'clustering'], '热图': ['heatmap-cluster', 'heatmap'],
  '火山图': ['volcano-plot-emblem', 'volcano'], '差异表达': ['volcano-plot-emblem', 'heatmap-cluster'],
  '调控网络': ['network-hub', 'grn'], '互作网络': ['network-hub', 'ppi-network'],
  '网络': ['network-hub'], '枢纽基因': ['network-hub', 'hub'],
  '起始密码子': ['utr-5p', 'atg'], '终止密码子': ['utr-3p', 'stop-codon'],
  '转座酶': ['tn5-transposome', 'transposase', 'tn5'], '转座体': ['tn5-transposome', 'transposome'],
  '染色质开放': ['atac-seq', 'dnase-seq', 'chromatin-open-nfr', 'tn5-transposome'],
  '核酸酶': ['nuclease', 'dnase-i-nuclease', 'mnase-nuclease'],
  '脱氧核糖核酸酶': ['dnase-i-nuclease', 'dnase'], '微球菌核酸酶': ['mnase-nuclease', 'mnase'],
  '抗体': ['antibody-igg', 'antibody', 'igg'], '免疫球蛋白': ['antibody-igg', 'igg'],
  '免疫沉淀': ['immunoprecipitation', 'magnetic-bead-ip', 'chip', 'merip'],
  '染色质免疫沉淀': ['chip-crosslinked-tf', 'chip-histone-ip', 'chip-seq'],
  '磁珠': ['magnetic-bead-ip', 'oligo-dt-bead', 'bead'], '捕获': ['oligo-dt-bead', 'magnetic-bead-ip', 'capture'],
  '逆转录酶': ['reverse-transcriptase'], '反转录酶': ['reverse-transcriptase'],
  '逆转录': ['reverse-transcriptase', 'cdna'], '反转录': ['reverse-transcriptase', 'cdna'],
  '超声破碎': ['sonicator-probe', 'sonication'], '超声': ['sonicator-probe', 'sonication'],
  '打断': ['sonicator-probe', 'fragmentation'], '片段化': ['sonicator-probe', 'fragmentation', 'tn5-transposome'],
  '交联': ['chip-crosslinked-tf', 'crosslink'], '接头连接': ['srna-adapter-ligation', 'adapter-ligation'],
  '接头': ['adapter', 'srna-adapter-ligation', 'library-fragment-indexed', 'tn5-transposome'],
  '文库': ['library-fragment-indexed', 'library'],
  '建库': ['library-fragment-indexed', 'tn5-transposome', 'srna-adapter-ligation', 'reverse-transcriptase'],
  '核小体梯带': ['atac-fragment-ladder', 'ladder'],
  '片段长度': ['atac-fragment-ladder', 'srna-length-profile'],
  '长度分布': ['srna-length-profile', 'atac-fragment-ladder'],
  '转录起始位点': ['metaplot-tss-profile', 'tss'], '元基因': ['metagene-m6a-profile', 'metaplot-tss-profile', 'metagene'],
  '富集曲线': ['metaplot-tss-profile', 'metagene-m6a-profile'],
  '模体': ['motif-sequence-logo', 'motif'], '序列标志': ['motif-sequence-logo', 'sequence-logo'],
  '可变剪接': ['igv-sashimi-plot', 'alternative-splicing'], '外显子跳跃': ['igv-sashimi-plot', 'exon-skipping'],
  '剪接图': ['igv-sashimi-plot', 'sashimi-plot'], '剪接位点': ['igv-sashimi-plot', 'splice-junction'],
  '足迹': ['footprinting-profile', 'ribosome-footprint-rpfs', 'footprint'],
  '三维基因组': ['hic-contact-matrix', 'chromatin-loop-cohesin', 'chromatin-ab-compartments', '3d-genome'],
  '接触矩阵': ['hic-contact-matrix', 'contact-map'], '拓扑相关结构域': ['hic-contact-matrix', 'tad'],
  '染色质环': ['chromatin-enhancer-loop', 'chromatin-loop-cohesin', 'chromatin-loop'], '黏连蛋白': ['chromatin-loop-cohesin', 'cohesin'],
  '区室': ['chromatin-ab-compartments', 'compartment'], '邻近连接': ['hic-proximity-ligation', 'proximity-ligation'],
  '生物素': ['hic-proximity-ligation', 'biotin'],
  '重亚硫酸盐': ['bisulfite-conversion-site', 'bisulfite', 'wgbs'], '亚硫酸氢盐': ['bisulfite-conversion-site', 'bisulfite', 'wgbs'],
  '脱氨基': ['bisulfite-conversion-site', 'deamination'],
  '空间转录组': ['spatial-capture-slide', 'spatial-transcriptomics'], '捕获芯片': ['spatial-capture-slide', 'capture-array'],
  '蛋白纳米孔': ['nanopore-protein-pore', 'nanopore'], '马达蛋白': ['kinesin-motor-protein', 'nanopore-protein-pore', 'motor-protein'],
  '核糖体足迹': ['ribosome-footprint-rpfs', 'ribo-codon-periodicity', 'ribo-seq'],
  '翻译组': ['ribosome-footprint-rpfs', 'ribo-codon-periodicity', 'translatome'],
  '三核苷酸周期': ['ribo-codon-periodicity', 'triplet-periodicity'], '读框': ['ribo-codon-periodicity', 'reading-frame'],
  '降维': ['single-cell-umap-cluster', 'umap'], '细胞图谱': ['single-cell-umap-cluster', 'cell-atlas'],
  '酵母双杂交': ['y2h-interaction-complex', 'y2h'], '酵母双杂': ['y2h-interaction-complex', 'y2h'],
  '双分子荧光互补': ['bifc-split-yfp', 'bifc'],
  '双荧光素酶': ['dual-luc-reporter', 'dual-luc'], '荧光素酶': ['tag-luciferase', 'dual-luc-reporter', 'luciferase'],
  '凝胶迁移': ['emsa-gel-shift', 'emsa'], '电泳迁移': ['emsa-gel-shift', 'emsa'],
  '下拉实验': ['gst-pulldown-bead', 'pull-down'], '亲和纯化': ['affinity-chromatography-column', 'gst-pulldown-bead', 'affinity'],
  '免疫共沉淀': ['coip-protein-complex', 'co-ip'], '共免疫沉淀': ['coip-protein-complex', 'co-ip'],
  '原生质体': ['plant-protoplast', 'protoplast'],
  '亚细胞定位': ['tag-gfp', 'nuclear-transport-importin', 'plant-protoplast', 'agroinfiltration-leaf', 'bifc-split-yfp'],
  '瞬时表达': ['agroinfiltration-leaf', 'plant-protoplast', 'dual-luc-reporter'],
  '瞬时转化': ['agroinfiltration-leaf', 'plant-protoplast'],
  '烟草注射': ['agroinfiltration-leaf', 'agroinfiltration'], '农杆菌注射': ['agroinfiltration-leaf', 'agroinfiltration'],
  '叶片注射': ['agroinfiltration-leaf', 'agroinfiltration'],
  '蛋白印迹': ['western-blot-membrane', 'western-blot'], '免疫印迹': ['western-blot-membrane', 'immunoblot'],
  '组织化学染色': ['gus-stained-leaf', 'histochemical-staining'], '染色': ['gus-stained-leaf', 'gus-staining'],
  '双元载体': ['tdna-binary-vector', 'binary-vector'], '载体': ['tdna-binary-vector', 'gateway-cloning-vector', 'plasmid'],
  '克隆': ['gateway-cloning-vector', 'golden-gate-assembly', 'restriction-digest-ends'],
  '粘性末端': ['restriction-digest-ends', 'golden-gate-assembly', 'sticky-ends'],
  '酶切': ['restriction-digest-ends', 'restriction-digest'], '限制性内切酶': ['restriction-digest-ends'],
  '花序浸染': ['arabidopsis-floral-dip', 'floral-dip'], '沾花': ['arabidopsis-floral-dip', 'floral-dip'],
  '遗传转化': ['arabidopsis-floral-dip', 'tdna-binary-vector', 'tissue-culture-callus', 'agrobacterium'],
  '植物组织培养': ['tissue-culture-callus', 'tissue-culture-plantlet', 'culture-jar-plant'],
  '组织培养': ['tissue-culture-callus', 'tissue-culture-plantlet', 'culture-jar-plant'],
  '组培': ['tissue-culture-callus', 'tissue-culture-plantlet'], '生根苗': ['tissue-culture-plantlet'],
  '组培苗': ['tissue-culture-plantlet'], '再生苗': ['tissue-culture-plantlet'], '培养瓶': ['culture-jar-plant'],
  '组培': ['tissue-culture-callus', 'tissue-culture-plantlet', 'culture-jar-plant'],
  '再生': ['tissue-culture-callus', 'tissue-culture-plantlet'], '生根': ['tissue-culture-plantlet', 'in-vitro-rooting'],
  '扩增曲线': ['qpcr-amplification-curve', 'amplification-curve'],
  '溶解曲线': ['qpcr-melt-curve', 'melt-curve'], '熔解曲线': ['qpcr-melt-curve', 'melt-curve'],
  '热循环': ['pcr-thermal-cycle', 'thermal-cycler'],
  '水通道蛋白': ['aquaporin-channel', 'aquaporin'], '水通道': ['aquaporin-channel', 'aquaporin'],
  '离子通道': ['ion-channel-gated', 'ion-channel'], '转运蛋白': ['abc-transporter', 'cotransporter-symport-antiport', 'proton-pump-atpase'],
  '质子泵': ['proton-pump-atpase', 'proton-pump'], '同向转运': ['carrier-symporter', 'cotransporter-symport-antiport', 'symporter'],
  '反向转运': ['carrier-antiporter', 'cotransporter-symport-antiport', 'antiporter'], '转运体': ['cotransporter-symport-antiport', 'abc-transporter'],
  '网格蛋白': ['vesicle-clathrin-coated', 'clathrin'], '胞吐': ['exocytosis-membrane-fusion', 'exocytosis'],
  '胞吞': ['vesicle-clathrin-coated', 'exocytosis-membrane-fusion', 'endocytosis'], '膜融合': ['exocytosis-membrane-fusion', 'membrane-fusion'],
  '自噬体': ['autophagosome-double-membrane', 'autophagosome'], '自噬': ['autophagosome-double-membrane', 'autophagy'],
  '过氧化物酶体': ['peroxisome'], '乙醛酸循环体': ['peroxisome', 'glyoxysome'], '植物细胞模式图': ['plant-cell-overview'],
  '曼哈顿图': ['gwas-manhattan-plot', 'manhattan'], '全基因组关联': ['gwas-manhattan-plot', 'gwas-qq-plot', 'gwas'],
  '连锁不平衡': ['ld-heatmap-triangle', 'linkage-disequilibrium'], '群体结构': ['admixture-structure-bar', 'admixture'],
  '共线性弦图': ['circos-collinearity-ring', 'circos'], '单倍型网络': ['haplotype-network', 'haplotype'], '单倍型': ['haplotype-network', 'ld-heatmap-triangle'],
  '杂交': ['genetic-cross-pedigree', 'genetic-cross'], '系谱': ['genetic-cross-pedigree', 'pedigree'], '分离群体': ['genetic-cross-pedigree', 'qtl-lod-curve'],
  '染色体交换': ['chromosomal-crossover', 'crossover'], '交叉互换': ['chromosomal-crossover', 'chiasma'], '减数分裂': ['chromosomal-crossover', 'meiosis'],
  '泛基因组': ['pangenome-pav-matrix', 'pangenome'], '核心基因': ['pangenome-pav-matrix', 'core-genome'],
  '色谱峰': ['lcms-chromatogram-peaks', 'chromatogram'], '色谱': ['lcms-chromatogram-peaks', 'affinity-chromatography-column'],
  '串联质谱': ['msms-fragment-spectrum', 'ms2'], '质谱图': ['msms-fragment-spectrum', 'lcms-chromatogram-peaks'], '碎片谱': ['msms-fragment-spectrum'],
  '主成分分析': ['pca-scatter-plot', 'pca'], '主成分': ['pca-scatter-plot', 'pca'],
  '通路富集': ['enrichment-bubble-plot'], 'GO富集': ['enrichment-bubble-plot'], 'KEGG富集': ['enrichment-bubble-plot'],
  '富集气泡图': ['enrichment-bubble-plot', 'bubble-plot'], '富集分析': ['enrichment-bubble-plot', 'enrichment'], '气泡图': ['enrichment-bubble-plot'],
  '维恩图': ['venn-diagram-three', 'venn'], '韦恩图': ['venn-diagram-three', 'venn'],
  '箱线图': ['box-violin-plot', 'boxplot'], '小提琴图': ['box-violin-plot', 'violin'],
  '相关矩阵': ['correlation-matrix-plot', 'corrplot'], '相关性矩阵': ['correlation-matrix-plot', 'correlation'],
  '胰蛋白酶': ['tryptic-peptide-digestion', 'trypsin'], '酶解': ['tryptic-peptide-digestion', 'digestion'], '肽段': ['tryptic-peptide-digestion', 'peptides'],
  '亲和层析': ['affinity-chromatography-column', 'chromatography'], '层析柱': ['affinity-chromatography-column', 'column'],
  '酶联免疫': ['elisa-sandwich-assay', 'elisa'], '夹心法': ['elisa-sandwich-assay', 'sandwich-elisa'],
  '多聚核糖体': ['polysome-translation', 'polysome'], '翻译起始': ['translation-initiation-complex', 'eif4f'],
  '氨酰合成酶': ['aminoacyl-trna-synthetase', 'aars'], '伴侣蛋白': ['chaperonin-barrel-groel', 'chaperone', 'chaperonin', 'protein'],
  '分子伴侣': ['chaperonin-barrel-groel', 'chaperone', 'protein'], '折叠桶': ['chaperonin-barrel-groel', 'groel'],
  '信号肽': ['srp-translocon-targeting', 'protein-domain-architecture', 'signal-peptide'], '易位子': ['srp-translocon-targeting', 'sec61'],
  '泛素连接酶': ['scf-ubiquitin-ligase', 'ubiquitin-e1-e2-e3', 'e3-ligase'], '泛素化级联': ['ubiquitin-e1-e2-e3'],
  '内质网应激': ['er-unfolded-protein-upr', 'er-stress'], '未折叠蛋白': ['er-unfolded-protein-upr', 'upr'],
  '相分离': ['llps-protein-condensate', 'p-body', 'llps'], '液液相分离': ['llps-protein-condensate', 'llps'], '凝聚体': ['llps-protein-condensate', 'p-body', 'condensate'],
  '蛋白结构域': ['protein-domain-architecture', 'domain'], '异源二聚体': ['protein-heterodimer-complex', 'heterodimer'],
  '同源二聚体': ['homodimer-symmetric', 'protein-heterodimer-complex', 'homodimer'], '二聚体': ['protein-heterodimer-complex', 'heterodimer'],

  '植物激素': ['hormone', 'auxin', 'abscisic', 'gibberellin', 'cytokinin', 'ethylene', 'jasmonic', 'salicylic', 'brassinolide', 'strigol'],
  '激素': ['hormone', 'auxin', 'abscisic', 'gibberellin', 'cytokinin', 'ethylene', 'jasmonic', 'salicylic', 'brassinolide', 'strigol'],
  '生长素': ['auxin', 'iaa'], '脱落酸': ['abscisic', 'aba'], '赤霉素': ['gibberellin', 'ga3'],
  '细胞分裂素': ['cytokinin'], '乙烯': ['ethylene'], '茉莉酸': ['jasmonic', 'jasmonoyl'],
  '水杨酸': ['salicylic'], '油菜素内酯': ['brassinolide'], '独脚金内酯': ['strigol'],
  '褪黑素': ['melatonin'],

  '维管束': ['vascular-bundle', 'vascular'], '维管': ['vascular'],
  '木质部': ['xylem'], '韧皮部': ['phloem'], '形成层': ['cambium'],
  '表皮': ['epidermis', 'epidermal'], '内皮层': ['endodermis-casparian-strip', 'endodermis'], '皮层': ['cortex'],
  '中柱鞘': ['pericycle'], '中柱': ['stele'], '凯氏带': ['endodermis-casparian-strip', 'casparian'],
  '角质层': ['cuticle-wax-barrier', 'cuticle'], '栅栏组织': ['palisade'], '海绵组织': ['spongy'], '叶肉': ['mesophyll'],
  '保卫细胞': ['guard'], '副卫细胞': ['subsidiary'], '气孔关闭': ['stoma-kidney-closed', 'closed stoma'], '气孔开放': ['stoma-kidney-open', 'open stoma'], '气孔张开': ['stoma-kidney-open', 'open stoma'], '气孔': ['stoma'],
  '叶脉': ['vein', 'midrib'], '中脉': ['midrib'], '叶柄': ['petiole'], '托叶': ['stipule'],
  '叶鞘': ['leaf sheath'], '假茎': ['pseudostem'], '卷叶': ['rolled leaf', 'cigar leaf'],
  '叶领': ['leaf collar'], '心叶': ['whorl'], '第一叶': ['first leaf'], '穗位叶': ['ear leaf'], '穗柄': ['ear shank', 'shank'],
  '中胚轴': ['mesocotyl'], '种子根': ['seminal root'], '冠根': ['crown root'],
  '茎秆': ['stalk', 'culm'], '穗轴': ['rachis', 'cob'], '雄花': ['male flower'], '授粉': ['pollination'],
  '节根': ['nodal root'], '支柱根': ['brace root', 'prop root'], '苞叶': ['husk'], '小穗': ['spikelet'],
  '籽粒': ['kernel', 'grain'], '雌穗': ['female ear'], '雄穗': ['tassel'],
  '吸芽': ['sucker'], '剑叶吸芽': ['sword sucker'], '球茎': ['corm'],
  '苞片': ['bract'], '花被': ['perianth'], '雌花': ['female flower'], '雄花蕾': ['male bud'],
  '果梳': ['banana hand'], '果指': ['banana finger'], '花序轴': ['rachis'],
  '叶片': ['leaf-blade', 'leaf'], '叶子': ['leaf-blade', 'leaf'], '叶': ['leaf'],
  '营养生长期': ['vegetative plant'], '幼苗期': ['plant-seedling'], '植株萎蔫': ['plant-drought-wilted'],
  '植株': ['plant-whole', 'plant'], '整株植物': ['plant-whole', 'whole plant'],
  '主根': ['taproot'], '须根': ['fibrous'], '侧根': ['root-lateral-primordium', 'lateral'], '根毛': ['root-hair-cell', 'root-hair', 'root hair'],
  '根冠': ['root-cap', 'root cap'], '根尖': ['root-tip', 'root tip'], '根瘤': ['nodule'],
  '根系': ['root'], '根': ['root'], '分生组织': ['meristem'], '茎尖': ['shoot-apex', 'shoot apex'],
  '茎': ['stem'], '幼苗': ['plant-seedling', 'seedling'], '下胚轴': ['hypocotyl'], '胚轴': ['hypocotyl'],
  '花序': ['floral', 'flower'], '花程式': ['floral-diagram'], '花图式': ['floral-diagram'],
  '花药': ['anther'], '花丝': ['filament'], '雄蕊': ['stamen'], '雌蕊': ['pistil'],
  '柱头': ['stigma'], '花柱': ['style'], '子房': ['ovary'], '胚珠': ['ovule'],
  '胚囊': ['embryo-sac', 'embryo sac'], '珠柄': ['funiculus'], '种脐': ['hilum'],
  '胎座': ['placenta'], '心皮': ['carpel'], '花瓣': ['petal'], '萼片': ['sepal', 'calyx'],
  '花萼': ['calyx', 'sepal'], '花托': ['receptacle'], '花梗': ['pedicel'], '花粉': ['pollen'],
  '花': ['flower', 'floral'],
  '外果皮': ['exocarp'], '中果皮': ['mesocarp'], '内果皮': ['endocarp'], '果皮': ['pericarp', 'exocarp', 'mesocarp', 'endocarp'],
  '果肉': ['mesocarp', 'flesh', 'pulp'], '假种皮': ['aril'], '果核': ['endocarp', 'pit'],
  '角果': ['silique'], '豆荚': ['pod'], '颖果': ['caryopsis'], '蒴果': ['capsule'],
  '棉铃': ['cotton-boll', 'boll'], '棉纤维': ['cotton-ovule-fiber', 'fiber'],
  '种皮': ['seed-coat', 'seed coat', 'testa'], '胚乳': ['endosperm'], '子叶': ['cotyledon'],
  '胚根': ['radicle'], '胚': ['embryo'], '种子': ['seed'], '果实': ['fruit'], '块茎': ['tuber'],
  '双子叶': ['dicot'], '单子叶': ['monocot'], '农杆菌': ['agrobacterium'],

  '嫁接植株': ['graft-plant-scion-stock'], '嫁接苗': ['graft-plant-scion-stock', 'graft-hypocotyl-seedling'],
  '移动mrna': ['mrna-mobile'], '可移动mrna': ['mrna-mobile'], '移动转录本': ['mrna-mobile'],
  '嫁接': ['graft'], '接穗': ['scion'], '砧木': ['rootstock', 'stock'], '愈伤组织': ['tissue-culture-callus', 'callus'],
  '愈伤': ['callus'], '劈接': ['graft-cleft', 'cleft'], '舌接': ['graft-whip-tongue', 'whip and tongue'],
  '嫁接不亲和': ['graft-union-incompatible'], '嫁接口维管重连': ['graft-union-reconnected'],
  '嫁接口包扎': ['graft-union-wrapped'], '嫁接口愈伤组织': ['graft-union-callus'],
  '芽接': ['budding'], '贴接': ['splice'],

  '复合体符号': ['complex-symbol'], '蛋白复合体': ['protein complex'], '蛋白质复合体': ['protein complex'],
  '三元复合体': ['protein-trimer'], '蛋白三聚体': ['protein-trimer'],
  '蛋白质dna复合体': ['protein-dna-complex'], '蛋白dna复合体': ['protein-dna-complex'],
  '蛋白质rna复合体': ['protein-rna-complex'], '蛋白rna复合体': ['protein-rna-complex'],
  '拟南芥': ['arabidopsis'], '水稻': ['rice'], '水稻植株': ['rice-plant'], '稻株': ['rice-plant'], '小麦': ['wheat'], '玉米': ['maize'],
  '拟南芥莲座': ['arabidopsis-rosette'], '莲座叶': ['rosette'], '本氏烟草': ['nicotiana benthamiana'],
  '基础版': ['basic'], '简版': ['basic'], '详版': ['detailed'], '精细版': ['detailed'],
  '苹果果枝': ['apple-spur'], '苹果枝': ['apple-spur'],
  '果蝇': ['drosophila'], '叶蝉': ['leafhopper'], '甲虫': ['beetle'],
  '开盖离心机': ['microcentrifuge-open'], '开盖微量离心机': ['microcentrifuge-open'],
  '闭盖离心机': ['microcentrifuge-closed'], '闭盖微量离心机': ['microcentrifuge-closed'],
  '番茄': ['tomato'], '西红柿': ['tomato'], '大豆': ['soybean'], '黄豆': ['soybean'],
  '油菜': ['rapeseed'], '棉花': ['cotton'], '本氏烟': ['nicotiana', 'benthamiana'], '烟草': ['nicotiana', 'benthamiana'],
  '马铃薯': ['potato'], '土豆': ['potato'], '洋葱': ['onion'], '胡萝卜': ['carrot'],
  '黄瓜': ['cucumber'], '辣椒': ['pepper'], '苹果': ['apple'], '梨': ['pear'], '桃子': ['peach'], '桃': ['peach'],
  '樱桃': ['cherry'], '葡萄': ['grape'], '草莓': ['strawberry'], '西瓜': ['watermelon'],
  '香蕉': ['banana'], '柑橘': ['citrus'], '橘子': ['citrus'], '橙子': ['citrus'],
  '芒果': ['mango'], '荔枝': ['lychee'], '菠萝': ['pineapple'], '凤梨': ['pineapple'],
  '咖啡': ['coffee'], '茶树': ['tea'], '茶叶': ['tea'], '茶': ['tea'], '植物': ['plant'],

  '耐盐碱': ['saline-alkali', 'saline'], '耐盐': ['salt', 'saline'], '盐碱': ['saline-alkali'], '盐胁迫': ['salt', 'saline'], '碱胁迫': ['alkali', 'alkaline'],
  '盐害': ['salt', 'saline'], '碱害': ['alkali', 'alkaline'], '干旱': ['drought'],
  '冷害': ['chilling'], '低温': ['chilling'], '冻害': ['freezing'], '胁迫': ['stress'],
  '低温冷害': ['cue-chilling'], '冰冻胁迫': ['cue-freezing'], '病原真菌侵入': ['cue-biotic-pathogen'],
  '叶片萎蔫对照': ['leaf-stress-comparison'], '碱性土壤': ['soil-alkaline'], '盐渍土壤': ['soil-saline'],
  '失绿': ['chlorosis'], '黄化': ['seedling-etiolated-dark', 'chlorosis'], '坏死': ['necrosis'], '萎蔫': ['wilted', 'drought'],
  '土壤': ['soil'], '土': ['soil'], '团聚体': ['ped'], '盐结皮': ['halite', 'crust'], '裂隙': ['cracked', 'fissure'],

  '离心机': ['microcentrifuge'], '离心管': ['centrifuge-tube', 'microcentrifuge-tube'],
  '转子': ['rotor'], '移液器': ['pipette', 'micropipette'], '移液枪': ['pipette', 'micropipette'],
  '多道移液器': ['multichannel-pipette'], '排枪': ['multichannel-pipette'],
  '枪头盒': ['pipette-tip-box'], '枪头': ['pipette-tip'], '吸头': ['pipette-tip'],
  '孔板': ['microplate-96well', 'plate'], '酶标板': ['microplate-96well'],
  '离心柱': ['spin-column'], '纯化柱': ['spin-column'], '八连管': ['pcr-tube-strip'],
  '培养皿': ['petri-dish', 'petri'], '组培瓶': ['culture-jar'], '烧杯': ['beaker'],
  '三角瓶': ['flask-erlenmeyer', 'flask'], '锥形瓶': ['flask-erlenmeyer', 'flask'],
  '试剂瓶': ['reagent-bottle'], '注射器': ['syringe'], '针筒': ['syringe'],
  '镊子': ['forceps', 'tweezers'], '手术刀': ['scalpel'], '研钵': ['mortar', 'pestle'],
  '载玻片': ['microscope-slide', 'slide'], '显微镜': ['microscope', 'microscope-compound'], '天平': ['analytical-balance', 'balance'],
  '摇床': ['shaker'], '灭菌锅': ['autoclave'], '高压灭菌': ['autoclave'],
  '超净台': ['laminar-flow-hood', 'laminar'], '超净工作台': ['laminar-flow-hood'],
  '培养箱': ['growth-chamber'], '超低温冰箱': ['freezer-ultra-low'], '冰箱': ['freezer'],
  '液氮罐': ['liquid-nitrogen-dewar', 'dewar'], '液氮': ['liquid-nitrogen-dewar'],
  '研磨仪': ['bead-mill-homogenizer', 'homogenizer'], '电泳槽': ['electrophoresis-tank'],
  '电泳': ['electrophoresis', 'agarose'], '琼脂糖': ['agarose'], '凝胶': ['gel'],
  '基因枪': ['gene-gun'], '酶标仪': ['plate-reader'], '测序仪': ['sequencer'], '测序': ['sequencer', 'reads'],
  '纳米孔': ['nanopore'], '质谱': ['lc-ms-system', 'lc-ms'], '光合仪': ['photosynthesis-meter'],
  '荧光定量': ['qpcr-system', 'qpcr'], '热循环仪': ['thermal-cycler'],
  'PCR仪': ['thermal-cycler'], 'qPCR仪': ['qpcr-system'], 'PCR管': ['pcr-tube-strip'],
  '育苗盘': ['seedling-tray-plug'], '穴盘': ['seedling-tray-plug'], '花盆': ['pot-nursery', 'pot'],
  '弯月面': ['meniscus'], '液面': ['meniscus'], '管': ['tube'], '瓶': ['bottle', 'flask', 'jar'],

  '细胞板': ['cell-plate-phragmoplast', 'cell plate'], '成膜体': ['cell-plate-phragmoplast', 'phragmoplast'],
  '纺锤体': ['mitotic-spindle-metaphase', 'spindle'], '动粒': ['mitotic-spindle-metaphase', 'kinetochore'],
  '中心体': ['centrosome-centriole', 'mitotic-spindle-metaphase', 'animal-cell-overview', 'centrosome'],
  '微丝': ['actin-filament', 'microfilament'], '肌动蛋白': ['actin-filament', 'actin'],
  '驱动蛋白': ['kinesin-motor-protein', 'kinesin'], '多泡体': ['endosome-mvb', 'mvb'],
  '有色体': ['chromoplast-carotenoid', 'chromoplast'], '类胡萝卜素': ['chromoplast-carotenoid', 'carotenoid'],
  '淀粉体': ['amyloplast-statolith', 'amyloplast'], '平衡石': ['amyloplast-statolith', 'statolith'],
  '动物细胞': ['animal-cell-overview', 'animal cell'], '原核细胞': ['prokaryotic-cell-bacterium', 'prokaryote'],
  '细菌': ['prokaryotic-cell-bacterium', 'bacterium'], '大肠杆菌': ['prokaryotic-cell-bacterium', 'e. coli'],
  '细胞骨架': ['actin-filament', 'microtubule', 'kinesin-motor-protein'],
  '质体': ['chloroplast', 'chromoplast-carotenoid', 'amyloplast-statolith', 'plastid'],
  '蛋白降解': ['scf-ubiquitin-ligase', 'proteasome-26s', 'endosome-mvb', 'ubiquitin-e1-e2-e3'],

  '光合作用': ['photosystem-ii', 'photosystem-i', 'cytochrome-b6f', 'light-harvesting-complex', 'chloroplast'],
  '光系统': ['photosystem-ii', 'photosystem-i', 'photosystem'], '放氧复合体': ['photosystem-ii', 'oec'],
  '细胞色素': ['cytochrome-b6f', 'cytochrome'], '捕光复合体': ['light-harvesting-complex', 'lhcii'],
  '光敏色素': ['phytochrome-photoreceptor', 'phytochrome'], '隐花色素': ['cryptochrome-photoreceptor', 'cryptochrome'],
  '叶绿素': ['chlorophyll-molecule', 'chlorophyll'], '葡萄糖': ['glucose-ring', 'glucose'],
  '蔗糖': ['sucrose-disaccharide', 'sucrose'], '淀粉粒': ['starch-granule', 'starch'], '淀粉': ['starch-granule', 'amyloplast-statolith', 'starch'],

  '哑铃型气孔': ['stoma-grass-dumbbell', 'dumbbell stoma'], '禾本科气孔': ['stoma-grass-dumbbell', 'grass stoma'],
  '黄化苗': ['seedling-etiolated-dark', 'etiolated'], '暗形态建成': ['seedling-etiolated-dark', 'skotomorphogenesis'],
  '种子萌发': ['seed-germination-radicle', 'germination'], '萌发': ['seed-germination-radicle', 'germination'],
  '花粉管': ['pollen-tube-ovule', 'pollen tube'], '双受精': ['pollen-tube-ovule', 'double fertilization'],
  '心形胚': ['embryo-heart-stage', 'heart-stage'], '胚胎发育': ['embryo-heart-stage', 'embryogenesis'],
  '表皮毛': ['leaf-trichome-arabidopsis', 'trichome'], '侧根原基': ['root-lateral-primordium', 'lateral root primordium'],
  '丛枝菌根': ['mycorrhiza-arbuscule', 'mycorrhiza', 'arbuscule'], '菌根': ['mycorrhiza-arbuscule', 'mycorrhiza'],
  '光照': ['cue-light-sun', 'light'], '太阳': ['cue-light-sun', 'sun'],
  '高温': ['cue-heat-stress', 'heat stress'], '热胁迫': ['cue-heat-stress', 'heat stress'],

  'G蛋白偶联受体': ['gpcr-receptor', 'gpcr'], '钙调蛋白': ['calmodulin-ca2', 'calmodulin'],
  '信号级联': ['mapk-kinase-cascade', 'kinase cascade'], '核输入': ['nuclear-transport-importin', 'nuclear import'],
  '核转运': ['nuclear-transport-importin', 'nuclear transport'], '输入蛋白': ['nuclear-transport-importin', 'importin'],
  '绿色荧光蛋白': ['tag-gfp', 'gfp'], '荧光蛋白': ['tag-gfp', 'fluorescent protein'],
  '微RNA': ['mirna-hairpin', 'mirna'], '小干扰RNA': ['sirna-duplex', 'sirna'], 'RNA干扰': ['sirna-duplex', 'rnai'],
  '双链断裂': ['dna-damage-dsb', 'double-strand break', 'dsb'], 'DNA损伤': ['dna-damage-dsb', 'dna damage'],

  '三型分泌系统': ['pathogen-bacterium-t3ss', 't3ss'], '丁香假单胞菌': ['pathogen-bacterium-t3ss', 'pseudomonas syringae'],
  '效应蛋白': ['pathogen-bacterium-t3ss', 'oomycete-haustorium', 'effector'], '效应子': ['pathogen-bacterium-t3ss', 'oomycete-haustorium', 'effector'],
  '病原菌': ['pathogen-bacterium-t3ss', 'fungal-appressorium-hypha', 'oomycete-haustorium', 'pathogen'],
  '附着胞': ['fungal-appressorium-hypha', 'appressorium'], '侵染钉': ['fungal-appressorium-hypha', 'penetration peg'],
  '稻瘟病菌': ['fungal-appressorium-hypha', 'magnaporthe oryzae'], '稻瘟病': ['fungal-appressorium-hypha', 'rice blast'],
  '分生孢子': ['fungal-appressorium-hypha', 'conidium'], '真菌': ['fungal-appressorium-hypha', 'yeast-budding-cell', 'mycorrhiza-arbuscule', 'fungi'],
  '吸器': ['oomycete-haustorium', 'haustorium'], '卵菌': ['oomycete-haustorium', 'oomycete'],
  '疫霉': ['oomycete-haustorium', 'phytophthora'], '白粉病': ['oomycete-haustorium', 'powdery mildew'], '锈菌': ['oomycete-haustorium', 'rust fungus'],
  '植物病毒': ['plant-virus-icosahedral', 'plant-virus-rod-tmv', 'plant virus'], '病毒': ['plant-virus-icosahedral', 'plant-virus-rod-tmv', 'bacteriophage-t4', 'virus'],
  '二十面体病毒': ['plant-virus-icosahedral', 'icosahedral virus'], '衣壳': ['plant-virus-icosahedral', 'capsid'],
  '烟草花叶病毒': ['plant-virus-rod-tmv', 'tobacco mosaic virus', 'tmv'],
  '噬菌体': ['bacteriophage-t4', 'bacteriophage', 'phage'], 'T4噬菌体': ['bacteriophage-t4', 't4 phage'],
  '出芽酵母': ['yeast-budding-cell', 'budding yeast'], '酿酒酵母': ['yeast-budding-cell', 'saccharomyces cerevisiae'], '酵母': ['yeast-budding-cell', 'yeast'],
  '胼胝质': ['cell-wall-callose-papilla', 'callose'], '胼胝质沉积': ['cell-wall-callose-papilla', 'callose deposition'],
  '乳突': ['cell-wall-callose-papilla', 'papilla'], '细胞壁加固': ['cell-wall-callose-papilla', 'cell wall reinforcement'],
  '过敏性坏死': ['cell-death-hypersensitive', 'hypersensitive response'], '超敏反应': ['cell-death-hypersensitive', 'hypersensitive response'],
  '程序性细胞死亡': ['cell-death-hypersensitive', 'programmed cell death', 'pcd'], '细胞死亡': ['cell-death-hypersensitive', 'cell death'],

  '拟时序': ['pseudotime-trajectory-plot', 'pseudotime'], '发育轨迹': ['pseudotime-trajectory-plot', 'trajectory'], '细胞轨迹': ['pseudotime-trajectory-plot', 'trajectory'],
  '表达点图': ['dotplot-expression-matrix', 'dotplot'], '点图': ['dotplot-expression-matrix', 'dotplot'], '标志基因点图': ['dotplot-expression-matrix', 'marker gene'],
  '空间表达图': ['spatial-expression-map', 'spatial expression'], '空间组学': ['spatial-expression-map', 'spatial-capture-slide', 'spatial transcriptomics'],
  '交集图': ['upset-intersection-plot', 'upset'], 'UpSet图': ['upset-intersection-plot', 'upset'], '多集合交集': ['upset-intersection-plot', 'set intersection'],
  '桑基图': ['sankey-alluvial-flow', 'sankey'], '冲击图': ['sankey-alluvial-flow', 'alluvial'], '流向图': ['sankey-alluvial-flow', 'flow diagram'],
  '泛基因组图': ['pangenome-variation-graph', 'pangenome graph'], '图形泛基因组': ['pangenome-variation-graph', 'variation graph'], '变异图': ['pangenome-variation-graph', 'variation graph'],
  '基因组调查': ['kmer-genome-spectrum', 'genome survey'], '杂合度': ['kmer-genome-spectrum', 'heterozygosity'], 'k-mer谱': ['kmer-genome-spectrum', 'k-mer'],
  '一代测序': ['sanger-chromatogram-trace', 'sanger sequencing'], '桑格测序': ['sanger-chromatogram-trace', 'sanger sequencing'], '测序峰图': ['sanger-chromatogram-trace', 'chromatogram'], '峰图': ['sanger-chromatogram-trace', 'chromatogram'],
  '剂量效应曲线': ['dose-response-curve', 'dose-response'], '量效曲线': ['dose-response-curve', 'dose-response'], '半数有效浓度': ['dose-response-curve', 'ec50'], '半数抑制浓度': ['dose-response-curve', 'ic50'],
  'ROC曲线': ['roc-auc-curve', 'roc'], '曲线下面积': ['roc-auc-curve', 'auc'], '受试者工作特征曲线': ['roc-auc-curve', 'roc'],

  '内吞': ['endocytosis-clathrin-pit', 'endocytosis'], '内吞作用': ['endocytosis-clathrin-pit', 'endocytosis'], '网格蛋白内吞': ['endocytosis-clathrin-pit', 'clathrin'], '动力蛋白': ['endocytosis-clathrin-pit', 'dynamin'],
  '生长素外排': ['pin-auxin-efflux-carrier', 'pin'], '生长素极性运输': ['pin-auxin-efflux-carrier', 'polar auxin transport'], 'PIN蛋白': ['pin-auxin-efflux-carrier', 'pin'], '极性运输': ['pin-auxin-efflux-carrier', 'polar auxin transport'],
  '液泡质子泵': ['v-atpase-vacuolar-pump', 'v-atpase'], 'V型质子泵': ['v-atpase-vacuolar-pump', 'v-atpase'], 'V-ATP酶': ['v-atpase-vacuolar-pump', 'v-atpase'], '液泡膜质子泵': ['v-atpase-vacuolar-pump', 'v-atpase'],
  '脂筏': ['membrane-lipid-raft', 'lipid raft'], '膜微区': ['membrane-lipid-raft', 'nanodomain'], '膜纳米微区': ['membrane-lipid-raft', 'nanodomain'], '甾醇': ['membrane-lipid-raft', 'sterol'],
  '膜接触位点': ['membrane-contact-site', 'membrane contact site'], '内质网质膜接触': ['membrane-contact-site', 'er-pm contact'], '脂质转运': ['membrane-contact-site', 'lipid transfer'],
  '脂滴': ['lipid-droplet-oleosome', 'lipid droplet'], '油体': ['lipid-droplet-oleosome', 'oil body', 'oleosome'], '油体蛋白': ['lipid-droplet-oleosome', 'oleosin'], '三酰甘油': ['lipid-droplet-oleosome', 'triacylglycerol'],
  '应激颗粒': ['stress-granule', 'stress granule'], '压力颗粒': ['stress-granule', 'stress granule'], '无膜细胞器': ['stress-granule', 'p-body', 'llps-protein-condensate'],
  '溶酶体': ['lysosome-hydrolytic', 'lysosome'], '酸性水解酶': ['lysosome-hydrolytic', 'acid hydrolase'],
  '中心粒': ['centrosome-centriole', 'centriole'], '微管组织中心': ['centrosome-centriole', 'mtoc'],
  '根毛细胞': ['root-hair-cell', 'root hair cell'], '顶端生长': ['root-hair-cell', 'pollen-tube-ovule', 'tip growth'],

  '流动槽': ['illumina-flow-cell', 'flow cell'], '测序芯片': ['illumina-flow-cell', 'flow cell'], 'Illumina芯片': ['illumina-flow-cell', 'illumina'],
  '桥式扩增': ['bridge-amplification-cluster', 'bridge amplification'], '桥式PCR': ['bridge-amplification-cluster', 'bridge pcr'], '克隆簇': ['bridge-amplification-cluster', 'clonal cluster'],
  '边合成边测序': ['sbs-reversible-terminator', 'sbs'], '可逆终止子': ['sbs-reversible-terminator', 'reversible terminator'],
  '哑铃文库': ['pacbio-smrtbell-hifi', 'smrtbell'], '三代测序': ['pacbio-smrtbell-hifi', 'nanopore-protein-pore', 'long-read-alignment'], 'HiFi测序': ['pacbio-smrtbell-hifi', 'hifi'], '零模波导': ['pacbio-smrtbell-hifi', 'zmw'],
  '电流信号': ['nanopore-squiggle-signal', 'squiggle'], '纳米孔信号': ['nanopore-squiggle-signal', 'nanopore squiggle'], '纳米孔电流': ['nanopore-squiggle-signal', 'ionic current'],
  '滚环扩增': ['dnbseq-rolling-circle', 'rolling circle amplification'], 'DNA纳米球': ['dnbseq-rolling-circle', 'dna nanoball', 'dnb'], '纳米球': ['dnbseq-rolling-circle', 'dnb'], '华大测序': ['dnbseq-rolling-circle', 'dnbseq'],
  '凝胶珠': ['barcoded-gel-bead-umi', 'single-cell-droplet', 'gel bead'], '细胞条形码': ['barcoded-gel-bead-umi', 'cell barcode'], '分子标签': ['barcoded-gel-bead-umi', 'umi'],
  '模板转换': ['smart-seq-template-switch', 'template switching'], '全长转录组': ['smart-seq-template-switch', 'pacbio-smrtbell-hifi', 'iso-seq'], '全长cDNA': ['smart-seq-template-switch', 'full-length cdna'],
  '靶向标签化': ['cut-and-tag-patn5', 'cut&tag'], '蛋白A转座酶': ['cut-and-tag-patn5', 'pa-tn5'],
  '杂交捕获': ['hybrid-capture-bait-probe', 'hybrid capture'], '外显子捕获': ['hybrid-capture-bait-probe', 'exome capture'], '诱饵探针': ['hybrid-capture-bait-probe', 'bait probe'], '靶向富集': ['hybrid-capture-bait-probe', 'target enrichment'],

  'Y型接头': ['sequencing-adapter-y-fork', 'y-adapter'], '测序接头': ['sequencing-adapter-y-fork', 'library-fragment-indexed', 'adapter'], '分叉接头': ['sequencing-adapter-y-fork', 'forked adapter'], '加A尾': ['sequencing-adapter-y-fork', 'a-tailing'],
  'UMI去重': ['umi-error-correction', 'umi deduplication'], '分子去重': ['umi-error-correction', 'umi deduplication'], '共识纠错': ['umi-error-correction', 'consensus read'], 'PCR去重': ['umi-error-correction', 'pcr duplicate removal'],
  '空间条形码': ['spatial-barcode-array', 'spatial barcode'], '空间捕获点阵': ['spatial-barcode-array', 'spot capture'], '空间点阵': ['spatial-barcode-array', 'spatial-expression-map', 'visium'], '空间转录组捕获': ['spatial-barcode-array', 'spatial transcriptomics'],
  '自适应采样': ['nanopore-adaptive-sampling', 'adaptive sampling'], '电压翻转': ['nanopore-adaptive-sampling', 'voltage reversal'], '实时靶向富集': ['nanopore-adaptive-sampling', 'read until'],
  '双链测序': ['duplex-sequencing-consensus', 'duplex sequencing'], '双链一致性': ['duplex-sequencing-consensus', 'duplex consensus'], '双链共识': ['duplex-sequencing-consensus', 'dcs'],
  '端粒到端粒': ['t2t-genome-assembly', 'telomere to telomere'], 'T2T组装': ['t2t-genome-assembly', 't2t'], '无缺口基因组': ['t2t-genome-assembly', 'gapless genome'], '基因组组装': ['t2t-genome-assembly', 'genome assembly'],
  '单细胞多组学': ['single-cell-multiome', 'single-cell multiome'], '多组学联合': ['multiomics-integration'], '核内多组学': ['single-cell-multiome', 'snatac-seq', 'snrna-seq'],
  '多组学': ['multiomics-integration', 'multi-omics'], '多组学整合': ['multiomics-integration'], '多组学融合': ['multiomics-integration'],
  '转录组': ['omics-feature-matrix', 'transcriptome'], '蛋白质组': ['omics-feature-matrix', 'proteome'], '蛋白组': ['omics-feature-matrix', 'proteome'],
  '代谢组': ['omics-feature-matrix', 'metabolome'], '表达矩阵': ['omics-feature-matrix', 'expression matrix'],
  '基因表达矩阵': ['omics-feature-matrix', 'gene expression matrix'], '特征矩阵': ['omics-feature-matrix'],
  'RNA结合蛋白': ['rna-binding-rrm', 'rna-binding protein'], 'RNA识别基序': ['rna-binding-rrm'],
  '深度神经网络': ['neural-network-deep'], '表型预测': ['neural-network-deep', 'phenotype prediction'],
  '链特异性建库': ['strand-specific-rnaseq', 'strand-specific rna-seq'], '链特异性转录组': ['strand-specific-rnaseq', 'directional rna-seq'], 'dUTP建库': ['strand-specific-rnaseq', 'dutp method'], '方向性RNA测序': ['strand-specific-rnaseq', 'directional rna-seq'],
  'DAP测序': ['dap-seq-tf-binding', 'dap-seq'], 'DNA亲和纯化测序': ['dap-seq-tf-binding', 'dna affinity purification sequencing'], '顺反组': ['dap-seq-tf-binding', 'cistrome'], '体外转录因子结合': ['dap-seq-tf-binding', 'dap-seq'],
  '双标签索引': ['multiplex-dual-indexing', 'dual indexing'], '文库混池': ['multiplex-dual-indexing', 'library pooling'], '多重混样': ['multiplex-dual-indexing', 'multiplexing'], '双端标签': ['multiplex-dual-indexing', 'unique dual index'],

  '抗体标签': ['cite-seq-adt-antibody', 'adt'], '表面蛋白测序': ['cite-seq-adt-antibody', 'cite-seq'], 'CITE测序': ['cite-seq-adt-antibody', 'cite-seq'], '蛋白转录组联合': ['cite-seq-adt-antibody', 'cite-seq'],
  '单细胞CRISPR筛选': ['perturb-seq-crispr-screen', 'perturb-seq'], '基因扰动测序': ['perturb-seq-crispr-screen', 'perturb-seq'], 'Perturb测序': ['perturb-seq-crispr-screen', 'perturb-seq'], 'sgRNA捕获': ['perturb-seq-crispr-screen', 'sgrna capture'],
  '酶法甲基化': ['em-seq-enzymatic-methylation', 'em-seq'], 'EM测序': ['em-seq-enzymatic-methylation', 'em-seq'], '酶促甲基化转化': ['em-seq-enzymatic-methylation', 'tet2', 'apobec'], '甲基化酶法测序': ['em-seq-enzymatic-methylation', 'enzymatic methyl-seq'],
  '染色质开放性': ['atac-seq-tn5-chromatin', 'atac-fragment-ladder', 'open chromatin'], 'ATAC转座': ['atac-seq-tn5-chromatin', 'atac-seq'], '开放染色质插标': ['atac-seq-tn5-chromatin', 'tn5 tagmentation'], '核小体游离区测序': ['atac-seq-tn5-chromatin', 'nfr'],
  '染色质纤维测序': ['fiber-seq-longread-chromatin', 'fiber-seq'], 'Fiber测序': ['fiber-seq-longread-chromatin', 'fiber-seq'], '单分子染色质': ['fiber-seq-longread-chromatin', 'single-molecule chromatin'], '6mA足迹': ['fiber-seq-longread-chromatin', 'nucleosome footprint'],
  '细胞哈希': ['single-cell-cell-hashing', 'cell hashing'], '样本哈希': ['single-cell-cell-hashing', 'hto'], '双胞剔除': ['single-cell-cell-hashing', 'doublet detection'], '哈希标签': ['single-cell-cell-hashing', 'hashtag oligo'],
  '分池条形码': ['split-pool-barcoding', 'split-pool'], '组合分池': ['split-pool-barcoding', 'split-seq'], '组合索引': ['split-pool-barcoding', 'combinatorial indexing'], '免液滴单细胞': ['split-pool-barcoding', 'split-pool'],
  '直接RNA测序': ['direct-rna-sequencing', 'direct rna sequencing'], '原生RNA测序': ['direct-rna-sequencing', 'native rna sequencing'], 'dRNA测序': ['direct-rna-sequencing', 'drna-seq'], 'polyA尾长': ['direct-rna-sequencing', 'polya tail length'],
  'RNA速率': ['rna-velocity-splicing', 'rna velocity'], '剪接动力学': ['rna-velocity-splicing', 'splicing dynamics'], '剪接相图': ['rna-velocity-splicing', 'phase portrait'], '未剪接mRNA': ['rna-velocity-splicing', 'unspliced spliced'],
  'CLIP测序': ['rip-clip-rna-binding', 'clip-seq'], '紫外交联测序': ['rip-clip-rna-binding', 'uv crosslinking'], 'RNA结合蛋白测序': ['rip-clip-rna-binding', 'rbp binding'], '逆转录截断': ['rip-clip-rna-binding', 'rt truncation'],

  '光学空间转录组': ['merfish-spatial-barcoding', 'merfish'], '原位杂交测序': ['merfish-spatial-barcoding', 'in situ hybridization'], 'MERFISH编码': ['merfish-spatial-barcoding', 'merfish'], '空间多轮成像': ['merfish-spatial-barcoding', 'optical barcoding'],
  '单倍型分相': ['haplotype-phased-assembly', 'haplotype phasing'], '二倍体分相': ['haplotype-phased-assembly', 'diploid assembly'], '分相组装': ['haplotype-phased-assembly', 'phased assembly'], '单倍型组装': ['haplotype-phased-assembly', 'hap1 hap2'],
  '碱基质量': ['base-quality-phred-plot', 'base quality'], '测序质量分布': ['base-quality-phred-plot', 'fastqc'], 'Phred质量': ['base-quality-phred-plot', 'phred score'], 'Q30质量': ['base-quality-phred-plot', 'q30'],
  '微球菌核酸酶互作': ['micro-c-nucleosome-contacts', 'micro-c'], 'Micro-C互作': ['micro-c-nucleosome-contacts', 'micro-c'], '核小体三维互作': ['micro-c-nucleosome-contacts', 'nucleosome contact'], '精细染色质环': ['micro-c-nucleosome-contacts', 'fine-scale loop'],
  '空间蛋白组': ['spatial-protein-codex', 'spatial proteomics'], '循环免疫荧光': ['spatial-protein-codex', 'multiplex immunofluorescence'], 'CODEX成像': ['spatial-protein-codex', 'codex'], '多重蛋白成像': ['spatial-protein-codex', 'cyclic imaging'],
  '单细胞核分离': ['single-nucleus-isolation', 'single-nucleus isolation'], '细胞核分选': ['single-nucleus-isolation', 'facs nuclei sorting'], '抽核建库': ['single-nucleus-isolation', 'snrna-seq'], 'FANS分选': ['single-nucleus-isolation', 'fans'],
  '宏基因组分箱': ['metagenomic-binning-mag', 'metagenomic binning'], '宏基因组组装基因组': ['metagenomic-binning-mag', 'metagenome-assembled genome'], 'MAG重建': ['metagenomic-binning-mag', 'mag'], '微生物组分箱': ['metagenomic-binning-mag', 'contig binning'],
  '扩增子测序': ['amplicon-16s-its-primer', 'amplicon sequencing'], '16S扩增子': ['amplicon-16s-its-primer', '16s amplicon'], '高变区测序': ['amplicon-16s-its-primer', 'hypervariable region'], 'ITS扩增子': ['amplicon-16s-its-primer', 'its sequencing'],
  'R环测序': ['rloop-drip-seq-hybrid', 'r-loop sequencing'], 'DRIP测序': ['rloop-drip-seq-hybrid', 'drip-seq'], 'DNA-RNA杂合体测序': ['rloop-drip-seq-hybrid', 'dna-rna hybrid'], 'S9.6抗体': ['rloop-drip-seq-hybrid', 's9.6 antibody'],
  'CRISPR文库': ['crispr-guide-library-pool', 'crispr library'], '向导RNA文库': ['crispr-guide-library-pool', 'guide library'], '混合敲除文库': ['crispr-guide-library-pool', 'pooled crispr screen'], 'sgRNA文库': ['crispr-guide-library-pool', 'sgrna library'],

  'STARR测序': ['starr-seq-enhancer-assay', 'starr-seq'], '增强子活性测序': ['starr-seq-enhancer-assay', 'enhancer assay'], '自转录增强子': ['starr-seq-enhancer-assay', 'self-transcribing enhancer'], 'MPRA测序': ['starr-seq-enhancer-assay', 'mpra'],
  'CUT&RUN测序': ['cut-and-run-mnase', 'cut&run'], '蛋白A微球菌核酸酶': ['cut-and-run-mnase', 'pa-mnase'], '染色质靶向切割': ['cut-and-run-mnase', 'in situ cleavage'], 'pA-MNase': ['cut-and-run-mnase', 'pa-mnase'],
  'PRO测序': ['pro-seq-nascent-rna', 'pro-seq'], 'GRO测序': ['pro-seq-nascent-rna', 'gro-seq'], '新生RNA测序': ['pro-seq-nascent-rna', 'nascent rna sequencing'], '聚合酶暂停测序': ['pro-seq-nascent-rna', 'pol ii pausing'],
  '免疫组库': ['tcr-bcr-vdj-repertoire', 'immune repertoire'], 'VDJ重排测序': ['tcr-bcr-vdj-repertoire', 'vdj sequencing'], 'TCR测序': ['tcr-bcr-vdj-repertoire', 'tcr-seq'], 'BCR测序': ['tcr-bcr-vdj-repertoire', 'bcr-seq'],
  '空间ATAC': ['spatial-atac-epigenomics', 'spatial-atac-seq'], '空间表观组': ['spatial-atac-epigenomics', 'spatial epigenomics'], '微流控交叉编码': ['spatial-atac-epigenomics', 'microfluidic cross-barcoding'], 'DBiT测序': ['spatial-atac-epigenomics', 'dbit-seq'],
  '差异甲基化区': ['methylation-clock-dmr', 'dmr'], 'DMR区域': ['methylation-clock-dmr', 'differentially methylated region'], '低甲基化区': ['methylation-clock-dmr', 'hypomethylation'], '高甲基化区': ['methylation-clock-dmr', 'hypermethylation'],
  '全长异构体': ['long-read-isoform-fusion', 'full-length isoform'], '长读长剪接': ['long-read-isoform-fusion', 'long-read transcriptomics'], '外显子跳跃异构体': ['long-read-isoform-fusion', 'exon skipping'], 'Iso-Seq异构体': ['long-read-isoform-fusion', 'iso-seq'],
  '游离DNA': ['cell-free-dna-fragmentomics', 'cfdna'], '循环肿瘤DNA': ['cell-free-dna-fragmentomics', 'ctdna'], 'cfDNA片段组学': ['cell-free-dna-fragmentomics', 'fragmentomics'], '液体活检测序': ['cell-free-dna-fragmentomics', 'liquid biopsy'],
  '光学图谱': ['optical-genome-mapping', 'optical genome mapping'], '光学基因组图谱': ['optical-genome-mapping', 'ogm'], '纳米通道DNA': ['optical-genome-mapping', 'nanochannel'], 'Bionano图谱': ['optical-genome-mapping', 'bionano'],
  '片段筛选': ['dna-library-size-selection', 'size selection'], '文库电泳质控': ['dna-library-size-selection', 'tapestation'], '接头二聚体': ['dna-library-size-selection', 'adapter dimer'], '生物分析仪峰图': ['dna-library-size-selection', 'bioanalyzer'],

  '亲合力测序': ['element-avidity-sequencing', 'avidity sequencing'], 'AVITI测序': ['element-avidity-sequencing', 'aviti'], '多价亲合体': ['element-avidity-sequencing', 'avidite'], 'Element测序': ['element-avidity-sequencing', 'element biosciences'],
  'RNA结构探测': ['shape-map-rna-structure', 'rna structure probing'], 'SHAPE测序': ['shape-map-rna-structure', 'shape-map'], 'DMS结构测序': ['shape-map-rna-structure', 'dms-mapseq'], '突变谱测序': ['shape-map-rna-structure', 'mutational profiling'],
  'RNA编辑': ['rna-editing-adar', 'rna editing'], 'A到I编辑': ['rna-editing-adar', 'a-to-i editing'], 'ADAR编辑': ['rna-editing-adar', 'adar'], 'A转G错配': ['rna-editing-adar', 'a-to-g mismatch'],
  '单细胞拷贝数': ['single-cell-dna-cnv', 'cnv profile'], '单细胞DNA测序': ['single-cell-dna-cnv', 'scdna-seq'], 'CNV谱图': ['single-cell-dna-cnv', 'copy number variation'], '拷贝数变异谱': ['single-cell-dna-cnv', 'copy number variation'],
  '多重置换扩增': ['mda-single-cell-wga', 'multiple displacement amplification'], '全基因组扩增': ['mda-single-cell-wga', 'whole-genome amplification'], 'MDA扩增': ['mda-single-cell-wga', 'mda'], '单细胞WGA': ['mda-single-cell-wga', 'single-cell wga'],
  '单细胞三维甲基化': ['snm3c-methyl-hic', 'snm3c-seq'], 'snm3C测序': ['snm3c-methyl-hic', 'snm3c-seq'], '甲基化Hi-C': ['snm3c-methyl-hic', 'methyl-hic'], '单核三维表观': ['snm3c-methyl-hic', '3d methylome'],
  '代谢标记测序': ['nascent-slam-seq-4su', 'metabolic rna labeling'], 'SLAM测序': ['nascent-slam-seq-4su', 'slam-seq'], '4sU标记': ['nascent-slam-seq-4su', '4su labeling'], 'T转C转化': ['nascent-slam-seq-4su', 't-to-c conversion'],
  'CAGE测序': ['cap-cage-seq-tss', 'cage-seq'], '5端帽捕获': ['cap-cage-seq-tss', '5-prime cap capture'], '转录起始位点测序': ['cap-cage-seq-tss', 'tss-seq'], 'TSS测序': ['cap-cage-seq-tss', 'tss-seq'],
  '空间代谢组': ['spatial-metabolomics-maldi', 'spatial metabolomics'], '质谱成像': ['spatial-metabolomics-maldi', 'mass spectrometry imaging'], 'MALDI成像': ['spatial-metabolomics-maldi', 'maldi-msi'], '空间质谱': ['spatial-metabolomics-maldi', 'msi'],
  '环状DNA测序': ['circ-dna-eccdna-seq', 'circle-seq'], 'eccDNA测序': ['circ-dna-eccdna-seq', 'eccdna'], '染色体外环状DNA': ['circ-dna-eccdna-seq', 'extrachromosomal circular dna'], '核酸外切酶富集': ['circ-dna-eccdna-seq', 'exov'],

  '时空组学': ['stereo-seq-nanoball-chip', 'stereo-seq'], '亚细胞空间转录组': ['stereo-seq-nanoball-chip', 'subcellular spatial transcriptomics'], 'Stereo测序': ['stereo-seq-nanoball-chip', 'stereo-seq'], '纳米球芯片': ['stereo-seq-nanoball-chip', 'nanoball chip'],
  '半导体测序': ['ion-torrent-semiconductor', 'semiconductor sequencing'], '离子半导体测序': ['ion-torrent-semiconductor', 'ion torrent'], 'IonTorrent': ['ion-torrent-semiconductor', 'ion torrent'], '氢离子测序': ['ion-torrent-semiconductor', 'ph sequencing'],
  '多聚腺苷酸尾': ['polya-tail-length-seq', 'polya tail sequencing'], 'PolyA尾测序': ['polya-tail-length-seq', 'tail-seq'], '尾长测序': ['polya-tail-length-seq', 'paiso-seq'], '末端尿苷酸化': ['polya-tail-length-seq', '3-prime uridylation'],
  'HiChIP测序': ['hichip-plac-seq', 'hichip'], 'PLAC测序': ['hichip-plac-seq', 'plac-seq'], '蛋白介导三维环': ['hichip-plac-seq', 'protein-centric 3d genome'], 'ChIA-PET': ['hichip-plac-seq', 'chia-pet'],
  'DamID测序': ['damid-methylation-tagging', 'damid'], '腺嘌呤甲基化标记': ['damid-methylation-tagging', '6ma tagging'], '无抗体染色质定位': ['damid-methylation-tagging', 'antibody-free chromatin'], '核纤层互作': ['damid-methylation-tagging', 'lamina associated domains'],
  '基因编辑扩增子': ['crispr-amplicon-indel', 'crispr amplicon sequencing'], 'CRISPR扩增子': ['crispr-amplicon-indel', 'crispresso'], '编辑效率测序': ['crispr-amplicon-indel', 'editing efficiency'], '插入缺失谱': ['crispr-amplicon-indel', 'indel spectrum'],
  '邻近延伸分析': ['pea-proximity-extension', 'proximity extension assay'], 'Olink蛋白组': ['pea-proximity-extension', 'olink'], 'PEA检测': ['pea-proximity-extension', 'pea'], '抗体DNA测序': ['pea-proximity-extension', 'antibody-dna proteomics'],
  'Cas9靶向测序': ['cas9-targeted-sequencing', 'cas9 targeted sequencing'], '无扩增靶向测序': ['cas9-targeted-sequencing', 'amplification-free enrichment'], 'nCATS测序': ['cas9-targeted-sequencing', 'ncats'], 'CRISPR富集测序': ['cas9-targeted-sequencing', 'crispr target capture'],
  'CRISPR谱系追踪': ['crispr-lineage-tracing', 'crispr lineage tracing'], '细胞谱系追踪': ['crispr-lineage-tracing', 'gestalt'], '分子记录器': ['crispr-lineage-tracing', 'molecular recorder'], '克隆疤痕条形码': ['crispr-lineage-tracing', 'heritable scar'],
  '微滴数字PCR': ['ddpcr-droplet-digital', 'droplet digital pcr'], '数字PCR': ['ddpcr-droplet-digital', 'digital pcr'], 'ddPCR': ['ddpcr-droplet-digital', 'ddpcr'], '绝对定量PCR': ['ddpcr-droplet-digital', 'absolute copy number'],

  '核小体定位测序': ['mnase-seq-nucleosome', 'mnase-seq'], 'MNase测序': ['mnase-seq-nucleosome', 'mnase-seq'], '微球菌核酸酶测序': ['mnase-seq-nucleosome', 'micrococcal nuclease'], '核小体占位': ['mnase-seq-nucleosome', 'nucleosome positioning'],
  'ChIP-exo': ['chip-exo-footprint', 'chip-exo'], '外切酶足迹': ['chip-exo-footprint', 'lambda exonuclease'], '单碱基足迹': ['chip-exo-footprint', 'base-resolution chip'], 'ChIP-nexus': ['chip-exo-footprint', 'chip-nexus'],
  'RNA互作组': ['rna-interactome-paris', 'rna-rna interactome'], 'PARIS测序': ['rna-interactome-paris', 'paris'], '补骨脂素交联': ['rna-interactome-paris', 'psoralen crosslinking'], 'RNA双链互作': ['rna-interactome-paris', 'rna duplex mapping'],
  '微小残留病灶': ['ctdna-mrd-tracking', 'minimal residual disease'], 'MRD监测': ['ctdna-mrd-tracking', 'ctdna mrd'], 'ctDNA追踪': ['ctdna-mrd-tracking', 'liquid biopsy tracking'], '分子复发监测': ['ctdna-mrd-tracking', 'molecular relapse'],
  '抗原特异性TCR': ['tcr-pmhc-tetramer-seq', 'antigen-specific tcr'], 'pMHC四聚体': ['tcr-pmhc-tetramer-seq', 'pmhc tetramer-seq'], '四聚体测序': ['tcr-pmhc-tetramer-seq', 'libra-seq'], 'BEAM-T': ['tcr-pmhc-tetramer-seq', 'beam-t'],
  '简化基因组甲基化': ['methyl-seq-rrbs-mspi', 'reduced representation bisulfite sequencing'], 'RRBS测序': ['methyl-seq-rrbs-mspi', 'rrbs'], 'MspI酶切': ['methyl-seq-rrbs-mspi', 'mspi'], 'CpG岛富集': ['methyl-seq-rrbs-mspi', 'cpg island enrichment'],
  '光裂解空间标记': ['spatial-rna-slide-tags', 'photocleavable spatial tagging'], 'Slide-tags': ['spatial-rna-slide-tags', 'slide-tags'], '空间单核标记': ['spatial-rna-slide-tags', 'spatial single-nucleus'], '紫外释放标签': ['spatial-rna-slide-tags', 'uv spatial barcode'],
  '单分子蛋白测序': ['protein-nanopore-seq', 'single-molecule proteomics'], '纳米孔蛋白测序': ['protein-nanopore-seq', 'nanopore protein sequencing'], '氨基酸测序': ['protein-nanopore-seq', 'amino acid sequencing'], '蛋白质测序': ['protein-nanopore-seq', 'protein-seq'],
  '全长转录本测序': ['isoseq-full-length', 'full-length cdna sequencing'], 'Iso-Seq': ['isoseq-full-length', 'iso-seq'], '互斥外显子定相': ['isoseq-full-length', 'mutually exclusive exons'], 'MAS-Seq': ['isoseq-full-length', 'mas-seq'],
  '原位测序': ['xenium-padlock-iss', 'in situ sequencing'], '锁式探针': ['xenium-padlock-iss', 'padlock probe'], 'Xenium空间': ['xenium-padlock-iss', 'xenium'], '滚环原位解码': ['xenium-padlock-iss', 'rolling circle amplicon'],

  '人工智能': ['ai-ml', 'artificial intelligence', 'deep learning'], '机器学习': ['ai-ml', 'machine learning'], '深度学习': ['neural-network-deep', 'ai-ml', 'deep learning'],
  '大模型': ['transformer-encoder-block', 'moe-sparse-router', 'rag-retrieval-pipeline', 'kv-cache-buffer', 'scaling-law-plot', 'llm'],
  '大语言模型': ['transformer-encoder-block', 'kv-cache-buffer', 'beam-search-decoding', 'rlhf-reward-loop', 'llm'],
  '语言模型': ['transformer-encoder-block', 'protein-language-model', 'genomic-foundation-model', 'language model'],
  '基础模型': ['genomic-foundation-model', 'single-cell-foundation-model', 'protein-language-model', 'transformer-encoder-block', 'foundation model'],
  '变换器': ['transformer-encoder-block', 'vit-image-patches', 'multi-head-attention', 'transformer'],
  '神经网络': ['mlp-feedforward-network', 'neural network', 'ai-ml'], '多层感知机': ['mlp-feedforward-network', 'mlp'], '全连接层': ['mlp-feedforward-network', 'feedforward'],
  '卷积神经网络': ['cnn-feature-pyramid', 'conv-kernel-filter', 'cnn'], '卷积核': ['conv-kernel-filter', 'convolution kernel'], '卷积': ['conv-kernel-filter', 'cnn-feature-pyramid', 'convolution'], '特征图': ['cnn-feature-pyramid', 'tensor-cube-3d', 'feature map'],
  '三维张量': ['tensor-cube-3d', '3d tensor'], '张量': ['tensor-cube-3d', 'matrix-multiplication-block', 'tensor'], '残差连接': ['residual-skip-block', 'residual', 'skip connection'], '残差块': ['residual-skip-block', 'resnet'], '残差': ['residual-skip-block', 'residual'],
  '编码器解码器': ['encoder-decoder-hourglass', 'encoder-decoder'], '编解码器': ['encoder-decoder-hourglass', 'unet-skip-architecture', 'encoder-decoder'],
  '编码器': ['transformer-encoder-block', 'encoder-decoder-hourglass', 'multimodal-fusion-encoder', 'encoder'], '解码器': ['encoder-decoder-hourglass', 'beam-search-decoding', 'kv-cache-buffer', 'causal-attention-mask', 'decoder'],
  'U型网络': ['unet-skip-architecture', 'u-net', 'unet'], '跳跃连接': ['unet-skip-architecture', 'residual-skip-block', 'skip connection'],
  '变分自编码器': ['autoencoder-vae-latent', 'vae', 'variational autoencoder'], '自编码器': ['autoencoder-vae-latent', 'encoder-decoder-hourglass', 'autoencoder'], '自编码': ['autoencoder-vae-latent', 'encoder-decoder-hourglass', 'autoencoder'], '潜空间': ['autoencoder-vae-latent', 'latent space'],
  '图神经网络': ['gnn-message-passing', 'molecular-graph-network', 'spatial-graph-tissue-gnn', 'gnn'], '图注意力': ['gnn-message-passing', 'spatial-graph-tissue-gnn', 'gnn'], '知识图谱': ['gnn-message-passing', 'bayes-probabilistic-graph', 'graph'], '消息传递': ['gnn-message-passing', 'message passing'],
  '循环神经网络': ['rnn-recurrent-unrolled', 'rnn', 'lstm'], '状态空间模型': ['rnn-recurrent-unrolled', 'state space', 'mamba'], '序列模型': ['rnn-recurrent-unrolled', 'transformer-encoder-block', 'sequence'],
  '注意力机制': ['multi-head-attention', 'attention-matrix-heatmap', 'cross-attention-bridge', 'attention'], '多头注意力': ['multi-head-attention', 'multi-head attention'],
  '自注意力': ['multi-head-attention', 'attention-matrix-heatmap', 'self-attention'], '交叉注意力': ['cross-attention-bridge', 'cross-attention'],
  '注意力热图': ['attention-matrix-heatmap', 'attention matrix'], '因果掩码': ['causal-attention-mask', 'causal mask'], '注意力掩码': ['causal-attention-mask', 'attention mask'], '注意力': ['multi-head-attention', 'attention-matrix-heatmap', 'cross-attention-bridge', 'causal-attention-mask', 'attention'],
  '词元': ['token-embedding-matrix', 'token'], '词嵌入': ['token-embedding-matrix', 'embedding'], '向量嵌入': ['token-embedding-matrix', 'vector-database-index', 'embedding'], '嵌入': ['token-embedding-matrix', 'vector-database-index', 'embedding'], '分词': ['token-embedding-matrix', 'tokenization', 'token'], '位置编码': ['positional-encoding-wave', 'positional encoding'],
  '混合专家': ['moe-sparse-router', 'mixture of experts', 'moe'], '专家混合': ['moe-sparse-router', 'mixture of experts', 'moe'], '稀疏路由': ['moe-sparse-router', 'router'],
  '低秩适配': ['lora-lowrank-adapter', 'lora'], '参数高效微调': ['lora-lowrank-adapter', 'peft', 'lora'], '微调': ['lora-lowrank-adapter', 'rlhf-reward-loop', 'fine-tuning'],
  '键值缓存': ['kv-cache-buffer', 'kv cache'], '层归一化': ['layer-norm-module', 'layer normalization'], '批归一化': ['layer-norm-module', 'normalization'], '归一化': ['layer-norm-module', 'normalization'],
  '束搜索': ['beam-search-decoding', 'beam search'], '自回归解码': ['beam-search-decoding', 'kv-cache-buffer', 'autoregressive'],
  '扩散模型': ['diffusion-denoising-process', 'protein-diffusion-design', 'diffusion'], '去噪扩散': ['diffusion-denoising-process', 'denoising'], '扩散': ['diffusion-denoising-process', 'protein-diffusion-design', 'diffusion'],
  '对比学习': ['contrastive-learning-clip', 'contrastive learning', 'clip'], '知识蒸馏': ['knowledge-distillation-pair', 'knowledge distillation'], '蒸馏': ['knowledge-distillation-pair', 'distillation'], '师生模型': ['knowledge-distillation-pair', 'teacher student'],
  '人类反馈强化学习': ['rlhf-reward-loop', 'rlhf'], '奖励模型': ['rlhf-reward-loop', 'reward model'], '偏好对齐': ['rlhf-reward-loop', 'rlhf'], '对齐': ['rlhf-reward-loop', 'contrastive-learning-clip', 'alignment'], '强化学习': ['rlhf-reward-loop', 'reinforcement learning'],
  '检索增强生成': ['rag-retrieval-pipeline', 'rag', 'retrieval augmented'], '检索增强': ['rag-retrieval-pipeline', 'rag', 'retrieval augmented'], '向量数据库': ['vector-database-index', 'rag-retrieval-pipeline', 'vector database'], '向量检索': ['vector-database-index', 'rag-retrieval-pipeline', 'ann'], '知识库': ['vector-database-index', 'rag-retrieval-pipeline', 'retrieval'],
  '智能体': ['ai-agent-tool-loop', 'ai agent', 'tool use'], '工具调用': ['ai-agent-tool-loop', 'tool use'], '提示词': ['token-embedding-matrix', 'ai-agent-tool-loop', 'rag-retrieval-pipeline', 'prompt'], '幻觉': ['calibration-reliability-plot', 'rag-retrieval-pipeline', 'calibration'],
  '多模态融合': ['multimodal-fusion-encoder', 'multimodal'], '多模态': ['multimodal-fusion-encoder', 'contrastive-learning-clip', 'multimodal'],
  '联邦学习': ['federated-learning-hub', 'federated learning'], '生成对抗网络': ['gan-generator-discriminator', 'gan'], '生成对抗': ['gan-generator-discriminator', 'gan'],
  '激活函数': ['activation-relu-gelu', 'relu', 'gelu', 'activation'], '归一化指数': ['softmax-probability-bars', 'softmax'],
  '池化层': ['pooling-downsample-grid', 'max pooling', 'pooling'], '池化': ['pooling-downsample-grid', 'pooling'], '随机失活': ['dropout-pruned-layer', 'dropout'], '网络剪枝': ['dropout-pruned-layer', 'pruning'], '剪枝': ['dropout-pruned-layer', 'pruning'], '量化': ['dropout-pruned-layer', 'lora-lowrank-adapter', 'knowledge-distillation-pair', 'pruning'], '模型压缩': ['knowledge-distillation-pair', 'dropout-pruned-layer', 'lora-lowrank-adapter', 'pruning'],
  '视觉变换器': ['vit-image-patches', 'vision transformer', 'vit'], '图像分块': ['vit-image-patches', 'image patches'],
  '矩阵乘法': ['matrix-multiplication-block', 'matrix multiplication', 'matmul'],
  '决策树': ['decision-tree-ensemble', 'decision tree'], '随机森林': ['decision-tree-ensemble', 'random forest'],
  '贝叶斯网络': ['bayes-probabilistic-graph', 'bayesian network', 'probabilistic graph'], '概率图模型': ['bayes-probabilistic-graph', 'pgm'],
  '损失曲线': ['loss-convergence-curve', 'loss curve', 'training loss'], '损失函数': ['loss-convergence-curve', 'gradient-descent-landscape', 'loss'], '过拟合': ['loss-convergence-curve', 'overfitting'], '欠拟合': ['loss-convergence-curve', 'loss curve'],
  '梯度下降': ['gradient-descent-landscape', 'gradient descent'], '梯度': ['gradient-descent-landscape', 'gradient'], '反向传播': ['mlp-feedforward-network', 'gradient-descent-landscape', 'backpropagation'], '损失地形': ['gradient-descent-landscape', 'loss landscape'],
  '混淆矩阵': ['confusion-matrix-grid', 'confusion matrix'], '交叉验证': ['confusion-matrix-grid', 'precision-recall-curve', 'ablation-bar-chart', 'validation'], '精确率召回率': ['precision-recall-curve', 'precision recall'], 'PR曲线': ['precision-recall-curve', 'pr curve'],
  '决策边界': ['decision-boundary-svm', 'decision boundary'], '支持向量机': ['decision-boundary-svm', 'svm'],
  '特征归因': ['feature-attribution-shap', 'shap', 'feature importance'], '特征重要性': ['feature-attribution-shap', 'feature importance'],
  '缩放定律': ['scaling-law-plot', 'scaling law'], '尺度定律': ['scaling-law-plot', 'scaling law'],
  '模型校准': ['calibration-reliability-plot', 'calibration', 'reliability diagram'],
  '消融实验': ['ablation-bar-chart', 'ablation study'], '学习率调度': ['learning-rate-schedule', 'learning rate', 'cosine annealing'], '学习率': ['learning-rate-schedule', 'learning rate'], '优化器': ['gradient-descent-landscape', 'learning-rate-schedule', 'optimizer'],
  '蛋白语言模型': ['protein-language-model', 'protein language model', 'esm'], '蛋白质语言模型': ['protein-language-model', 'plm'],
  '多序列比对表征': ['msa-pair-representation', 'msa', 'evoformer'], '配对表征': ['msa-pair-representation', 'pair representation'],
  '分子图神经网络': ['molecular-graph-network', 'molecular graph', 'mpnn'], '分子图': ['molecular-graph-network', 'molecular graph'], '分子生成': ['molecular-graph-network', 'diffusion-denoising-process', 'drug-target-interaction-ml', 'molecular graph'], '分子对接': ['drug-target-interaction-ml', 'binding affinity', 'molecular docking'],
  '蛋白质结构预测': ['protein-structure-prediction', 'protein structure prediction', 'alphafold'], '蛋白结构预测': ['protein-structure-prediction', 'protein structure prediction', 'alphafold'], '蛋白质折叠': ['protein-structure-prediction', 'protein folding', 'alphafold'], '蛋白折叠': ['protein-structure-prediction', 'protein folding', 'alphafold'], '结构预测': ['protein-structure-prediction', 'structure prediction'],
  '基因组基础模型': ['genomic-foundation-model', 'genomic foundation model', 'dna language model'], 'DNA语言模型': ['genomic-foundation-model', 'dna language model'],
  '单细胞基础模型': ['single-cell-foundation-model', 'single-cell foundation model', 'scgpt', 'geneformer'],
  '药物靶点互作': ['drug-target-interaction-ml', 'drug target interaction', 'dti'], '亲和力预测': ['drug-target-interaction-ml', 'binding affinity'], '药物发现': ['drug-target-interaction-ml', 'molecular-graph-network', 'active-learning-wetlab-loop', 'drug'], '虚拟筛选': ['drug-target-interaction-ml', 'molecular-graph-network', 'drug target interaction'],
  '空间图神经网络': ['spatial-graph-tissue-gnn', 'spatial gnn', 'tissue graph'],
  '蛋白从头设计': ['protein-diffusion-design', 'rfdiffusion', 'de novo protein'], '蛋白质设计': ['protein-diffusion-design', 'protein-language-model', 'de novo protein'], '蛋白设计': ['protein-diffusion-design', 'protein-language-model', 'de novo protein'], '蛋白扩散设计': ['protein-diffusion-design', 'protein diffusion'],
  '主动学习': ['active-learning-wetlab-loop', 'active learning', 'dbtl'], '干湿闭环': ['active-learning-wetlab-loop', 'active learning', 'dbtl'],

  '生长素受体': ['tir1-auxiaa-complex', 'auxin receptor', 'tir1'], '分子胶': ['tir1-auxiaa-complex', 'coi1-jaz-complex', 'molecular glue'], '生长素响应因子': ['arf-auxin-factor', 'auxin response factor', 'arf'],
  '脱落酸受体': ['pyr1-pp2c-snrk2', 'aba receptor', 'pyr1'], '赤霉素受体': ['gid1-della-complex', 'gibberellin receptor', 'gid1'], '茉莉酸受体': ['coi1-jaz-complex', 'jasmonate receptor', 'coi1'],
  '油菜素内酯受体': ['bri1-bak1-receptor', 'brassinosteroid receptor', 'bri1'], '水杨酸受体': ['npr1-tga-complex', 'salicylic acid receptor', 'npr1'], '乙烯受体': ['etr1-ctr1-ein2', 'ethylene receptor', 'etr1'],
  '独脚金内酯受体': ['d14-max2-smxl', 'strigolactone receptor', 'd14'], '细胞分裂素受体': ['ahk-cytokinin-receptor', 'cytokinin receptor', 'ahk'], '光敏色素互作因子': ['pif-transcription-factor', 'pif'], '紫外光受体': ['uvr8-uvb-photoreceptor', 'uv-b photoreceptor', 'uvr8'],

  '钠氢逆向转运蛋白': ['sos1-na-antiporter', 'nhx-vacuolar-antiporter', 'na+/h+ antiporter', 'sos1'], '耐盐转运': ['sos1-na-antiporter', 'hkt1-na-transporter', 'nhx-vacuolar-antiporter', 'salt tolerance'], '钠离子转运蛋白': ['hkt1-na-transporter', 'sos1-na-antiporter', 'sodium transporter', 'hkt1'],
  '液泡钠氢交换': ['nhx-vacuolar-antiporter', 'vacuolar na+/h+ exchanger', 'nhx1'], '硝酸盐转运蛋白': ['nrt1-nitrate-transporter', 'nitrate transporter', 'nrt1.1'], '铵转运蛋白': ['amt-ammonium-transporter', 'ammonium transporter', 'amt1'],
  '磷酸盐转运蛋白': ['pht1-phosphate-transporter', 'phosphate transporter', 'pht1'], '钾离子通道': ['akt1-potassium-channel', 'potassium channel', 'akt1'], '糖转运蛋白': ['sweet-sugar-transporter', 'sut-sucrose-symporter', 'sugar transporter', 'sweet'],
  '蔗糖转运蛋白': ['sut-sucrose-symporter', 'sweet-sugar-transporter', 'sucrose transporter', 'sut1'], '渗透压钙通道': ['osca1-calcium-channel', 'osmosensor calcium channel', 'osca1'], '呼吸爆发氧化酶': ['rbohd-nadph-oxidase', 'respiratory burst oxidase', 'rbohd'], '几丁质受体': ['cerk1-chitin-receptor', 'chitin receptor', 'cerk1'],

  '茶树胚根': ['radicle'], '茶树胚芽': ['plumule'], '茶树幼苗': ['tea-seedling'],
  '茶树嫩梢': ['tea-shoot'], '茶梢': ['tea-shoot'], '一芽二叶': ['tea-shoot'], '一芽两叶': ['tea-shoot'],
  '茶树顶芽': ['tea-bud'], '茶芽': ['tea-bud'], '茶树叶柄': ['tea-leaf-2-petiole'],
  '茶树叶脉': ['tea-leaf-2-midrib'], '茶树主脉': ['tea-leaf-2-midrib'], '茶树侧脉': ['tea-leaf-2-vein-1'],
  '茶树叶缘': ['tea-leaf-2-blade'], '茶树花梗': ['flower-1-stalk'], '茶树果梗': ['fruit-1-stalk'],
  '茶树花': ['tea-flower'], '茶花': ['tea-flower'], '茶树雄蕊': ['stamen-anthers'], '茶树雌蕊': ['central-pistil'],
  '茶树蒴果': ['tea-capsule'], '茶果': ['tea-capsule'], '茶果横切': ['tea-capsule'],
  '茶籽': ['tea-seeds'], '茶树种子': ['tea-seeds'], '茶树果皮': ['capsule-pericarp'],
  '油菜胚根': ['radicle'], '油菜子叶': ['cotyledons'], '油菜莲座叶': ['rosette'],
  '油菜花序': ['cluster-1'], '油菜花瓣': ['cluster-1-flower-1-petal-1'], '油菜花蕾': ['cluster-1-bud-1'],
  '油菜花梗': ['cluster-1-stalk-1'], '油菜果梗': ['raceme-1-silique-1-pedicel'],
  '油菜果序': ['raceme-1'], '油菜长角果': ['rapeseed-silique'], '油菜角果': ['rapeseed-silique'],
  '油菜果瓣': ['silique-valve-left'], '油菜假隔膜': ['false-septum'], '油菜果喙': ['silique-beak'],
  '油菜种柄': ['funiculus-1'], '油菜珠柄': ['funiculus-1'],
  '大豆胚根': ['radicle'], '大豆子叶': ['cotyledons'], '大豆三出复叶': ['trifoliolate'],
  '大豆花序': ['raceme-1'], '大豆荚簇': ['pod-cluster-1'], '大豆总花梗': ['peduncle-1'],
  '大豆荚柄': ['pod-1-pedicel'], '大豆果梗': ['pod-1-pedicel'],
  '大豆荚果': ['soybean-pod'], '大豆荚': ['soybean-pod'], '毛豆': ['edamame'],
  '大豆荚壁': ['pod-valve-upper'], '大豆种脐': ['seed-hilum-1'], '大豆珠柄': ['funiculus-1'],
  '稻穗': ['rice-panicle-grain', 'rice panicle'], '水稻穗': ['rice panicle'],
  '稻穗轴': ['rachis-axis', 'rice rachis'], '水稻穗轴': ['rachis-axis', 'rice rachis'],
  '稻穗颈': ['panicle-neck'], '水稻穗颈': ['panicle-neck'],
  '一次枝梗': ['primary branch', 'rachis-branch-1'], '二次枝梗': ['secondary branch', 'secondary-branch-1'],
  '小穗梗': ['pedicel'], '水稻小穗梗': ['rice pedicel', 'pedicel-front-12'],
  '稻谷': ['paddy grain', 'hulled-grain'], '带壳稻谷': ['paddy grain', 'hulled-grain'],
  '稻粒': ['paddy grain', 'hulled-grain'], '糙米': ['brown rice', 'caryopsis-grain'],
  '水稻颖果': ['rice caryopsis', 'caryopsis-grain'], '内稃': ['palea'], '不育外稃': ['sterile lemma'],
  '水稻种子根': ['rice seminal root', 'radicle'], '水稻胚芽鞘': ['rice coleoptile', 'coleoptile'],
  '麦穗': ['wheat-spike-head', 'wheat spike'],
  '小麦穗': ['wheat-spike-head', 'wheat spike'], '麦芒': ['wheat awns', 'spike-awns'],
  '小麦穗轴': ['wheat rachis', 'rachis'], '麦穗轴': ['wheat rachis', 'rachis'],
  '小麦穗下节间': ['peduncle', 'spike-peduncle'], '小麦芒': ['wheat awns', 'spike-awns'],
  '小麦粒': ['wheat grain', 'grain-body'], '麦粒': ['wheat grain', 'grain-body'], '小麦麦粒': ['wheat grain', 'grain-body'],
  '颖片': ['glume'], '外稃': ['lemma'], '旗叶': ['flag leaf'], '穗下节间': ['peduncle'],
  '分蘖': ['tillering', 'tiller'], '种子根': ['seminal root'], '顶生小穗': ['terminal spikelet'],
  '玉米果穗': ['maize-ear-cob', 'maize ear'], '玉米雄穗': ['maize-tassel', 'maize tassel'],
  '玉米棒': ['maize-ear-cob'], '玉米棒子': ['maize-ear-cob'], '玉米芯': ['maize-ear-cob', 'cob-base'],
  '玉米须': ['maize silks', 'silks'], '玉米花丝': ['maize silks', 'silks'],
  '单子叶幼苗': ['seedling-monocot-shoot', 'monocot seedling'], '胚芽鞘': ['seedling-monocot-shoot', 'coleoptile'], '地钱': ['marchantia-gemma-cups-detailed', 'marchantia', 'liverwort'], '胞芽杯': ['marchantia-gemma-cups-detailed', 'gemma cup'],
  '狗尾草': ['setaria-fruiting-detailed', 'setaria viridis'], '谷子': ['foxtail millet', 'setaria italica'],
  '蒺藜苜蓿': ['medicago-fruiting-detailed', 'medicago truncatula'], '杨树': ['populus-vegetative-detailed', 'populus', 'poplar'], '棉株': ['cotton-fruiting-detailed', 'cotton plant', 'gossypium'], '高粱': ['sorghum-fruiting-detailed', 'sorghum bicolor', 'sorghum'],

  '花环结构': ['leaf-cross-section-c4', 'kranz anatomy', 'c4 leaf'], '维管束鞘': ['leaf-cross-section-c4', 'bundle sheath'], '木质部导管': ['xylem-vessel-tracheid', 'xylem vessel'], '管胞': ['xylem-vessel-tracheid', 'tracheid'], '具缘纹孔': ['xylem-vessel-tracheid', 'bordered pit'],
  '维管形成层': ['woody-stem-cambium', 'vascular cambium'], '次生木质部': ['woody-stem-cambium', 'secondary xylem'], '根冠柱细胞': ['columella-statocyte-root', 'columella statocyte'], '重力感应': ['columella-statocyte-root', 'gravitropism', 'statolith'],
  '绒毡层': ['pollen-tetrad-tapetum', 'tapetum'], '四分体': ['pollen-tetrad-tapetum', 'microspore tetrad'], '叶片衰老': ['leaf-senescence-stages', 'leaf senescence'], '细胞壁质膜': ['cell-wall-pm-track', 'cell wall plasma membrane'],
  '筛板': ['sieve-plate-pore', 'sieve plate'], '通气组织': ['aerenchyma-root-cortex', 'aerenchyma'],
  // Keep the full section name together so a species or section plane
  // does not become a second, unrelated requirement for a catalog hit.
  '双子叶植物根横切面': ['root-cross-section-dicot'], '双子叶根横切面': ['root-cross-section-dicot'],
  '叶片横切面': ['leaf-cross-section', 'leaf cross section'], '花药横切面': ['anther-cross-section'],
  '颖果纵切面': ['caryopsis-longitudinal'], '双子叶植物花纵切面': ['flower-dicot-longitudinal'],
  '番茄果实横切面': ['fruit-tomato-cross-section'],
  '玉米叶横切面': ['leaf-cross-section-c4'], 'C4叶片横切面': ['leaf-cross-section-c4'], 'C4叶横切面': ['leaf-cross-section-c4'],
  '丛枝菌根结构': ['mycorrhiza-arbuscule'], '蓼型胚囊': ['ovule-embryo-sac-polygonum'], '雌蕊纵切面': ['pistil-longitudinal'],
  '小孢子四分体': ['pollen-tetrad-tapetum'], '花粉管进入胚珠': ['pollen-tube-ovule'], '大豆根瘤切面': ['root-nodule-section'],
  '拟南芥根尖纵切面': ['root-tip-longitudinal'], '根尖纵切面': ['root-tip-longitudinal'],
  '拟南芥种子纵切面': ['seed-arabidopsis-longitudinal'], '茎尖纵切面': ['shoot-apex-longitudinal'],
  '筛板与筛孔': ['sieve-plate-pore'], '长角果横切面': ['silique-cross-section'],
  '双子叶植物茎横切面': ['stem-cross-section-dicot'], '双子叶茎横切面': ['stem-cross-section-dicot'],
  '单子叶植物茎横切面': ['stem-cross-section-monocot'], '单子叶茎横切面': ['stem-cross-section-monocot'],
  '禾本科哑铃型气孔': ['stoma-grass-dumbbell'], '肾形气孔关闭': ['stoma-kidney-closed'], '肾形气孔开放': ['stoma-kidney-open'],
  '丁字形芽接': ['graft-t-budding'], '淹水缺氧': ['cue-hypoxia-flooding'], '光照信号': ['cue-light-sun'],
  '盐碱复合胁迫': ['cue-saline-alkali'], '氯化钠盐胁迫': ['cue-salt-nacl'], '干旱龟裂土壤': ['soil-drought-cracked'],
  '湿润土壤': ['soil-hydrated'], '叶片衰老过程': ['leaf-senescence-stages'],
  '导管与管胞': ['xylem-vessel-tracheid'], '导管和管胞': ['xylem-vessel-tracheid'],
  '根冠平衡细胞': ['columella-statocyte-root'], '木本茎次生生长': ['woody-stem-cambium'],
  '直根系': ['root-system-taproot'], '须根系': ['root-system-fibrous'],
  '口针': ['root-knot-nematode', 'stylet'],
  '根结线虫': ['root-knot-nematode', 'root-knot nematode', 'meloidogyne'], '根际微生物组': ['rhizosphere-biofilm-exudate', 'rhizosphere microbiome'], '根系分泌物': ['rhizosphere-biofilm-exudate', 'root exudates'], '生物膜': ['rhizosphere-biofilm-exudate', 'biofilm'], '菟丝子': ['cuscuta-haustorium-stem', 'cuscuta', 'dodder'],

  '左右边界': ['tdna-border-pair', 't-dna border', 'left border', 'right border'], '向导RNA表达盒': ['grna-scaffold-cassette', 'grna expression cassette', 'u6 grna'], '重组酶位点': ['cre-loxp-cassette', 'cre-loxp', 'loxp'], '病毒诱导基因沉默': ['vigs-trv-system', 'vigs', 'trv'],
  '水培': ['hydroponic-culture-box', 'hydroponics', 'hydroponic'], '水培盒': ['hydroponic-culture-box', 'hydroponic culture box'], '营养液培养': ['hydroponic-culture-box', 'nutrient solution', 'hoagland'],
  '无人机表型': ['uav-phenotyping-drone', 'uav phenotyping', 'drone'], '多光谱无人机': ['uav-phenotyping-drone', 'multispectral drone', 'uav'], '高通量表型': ['phenotyping-imaging-chamber', 'uav-phenotyping-drone', 'high-throughput phenotyping'],
  '表型成像舱': ['phenotyping-imaging-chamber', 'phenotyping chamber'], '叶绿素荧光成像': ['chlorophyll-fluorescence-leaf', 'chlorophyll fluorescence', 'fv/fm', 'pam'], '叶绿素荧光': ['chlorophyll-fluorescence-leaf', 'photosynthesis-meter', 'chlorophyll fluorescence', 'fv/fm']
};
const ZH_TERMS_LOW = Object.fromEntries(
  Object.entries(ZH_TERMS).map(([k, v]) => [k.toLowerCase(), v])
);
const ZH_KEYS = Object.keys(ZH_TERMS_LOW).sort((a, b) => b.length - a.length);

const ZH_BY_FIRST = new Map();
for (const key of ZH_KEYS) {
  if (!ZH_BY_FIRST.has(key[0])) ZH_BY_FIRST.set(key[0], []);
  ZH_BY_FIRST.get(key[0]).push(key);
}

function zhAt(low, i) {
  const keys = ZH_BY_FIRST.get(low[i]);
  if (keys) for (const key of keys) if (low.startsWith(key, i)) return key;
}

// Treat "RNA 结合蛋白" and "RNA结合蛋白" as the same dictionary entry.
function joinMixedTerms(raw) {
  return String(raw || '').replace(/([a-z0-9]+)[ -]+([\u3400-\u9fff]+)/gi,
    (all, en, zh) => zhAt((en + zh).toLowerCase(), 0) ? en + zh : all);
}

function extractZhBioHits(raw) {
  raw = joinMixedTerms(raw);
  const low = String(raw || '').toLowerCase(), hits = new Set();
  for (let i = 0; i < low.length;) {
    const key = zhAt(low, i);
    if (key) hits.add(key);
    i += key ? key.length : 1;
  }
  return [...hits];
}

const RELATED = new Map([
  ['microscope', 'microscope-compound'], ['centrifuge', 'microcentrifuge'],
  ['h2o2', 'mark-ros-burst'], ['superoxide', 'mark-ros-burst'], ['ros', 'mark-ros-burst'],
  ['antioxidant', 'ros'], ['demethylation', 'methyl'], ['chaperone', 'chaperonin-barrel-groel'],
  ['ferredoxin', 'nadph'], ['redox', 'nadph']
]);
const RE_NORM_QUOTE = /[′’'`]/g;
const RE_NORM_DASH = /[–—]/g;
const RE_TOK_CHUNK = /[a-z0-9'+°-]+/g;
const RE_TOK_PAREN = /[a-z0-9]+\([a-z0-9]+\)[a-z0-9]*/g;
const RE_TOK_SIGN = /[+-]$/;
const STEM_CACHE = new Map();
const EMPTY_SET = new Set();
const EMPTY_ARR = [];

function normSearchText(s) {
  return String(s || '')
    .toLowerCase()
    .replace(RE_NORM_QUOTE, "'")
    .replace(RE_NORM_DASH, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function quickNormRaw(s) {
  let c = String(s || '').toLowerCase();
  if (c.indexOf('′') >= 0 || c.indexOf('’') >= 0 || c.indexOf('`') >= 0) c = c.replace(RE_NORM_QUOTE, "'");
  if (c.indexOf('–') >= 0 || c.indexOf('—') >= 0) c = c.replace(RE_NORM_DASH, '-');
  return c;
}

function stemSearchToken(tok) {
  let cached = STEM_CACHE.get(tok);
  if (cached) return cached;
  const out = [tok];
  if (Object.hasOwn(BIO_LEMMA, tok)) out.push(BIO_LEMMA[tok]);
  if (tok.length >= 5 && tok.endsWith('ies')) out.push(tok.slice(0, -3) + 'y');
  else if (tok.length >= 4 && tok.endsWith('s') && !tok.endsWith('ss') && !tok.endsWith('us') && !tok.endsWith('is')) {
    out.push(tok.slice(0, -1));
  }
  if (tok === "5'") out.push('5p');
  if (tok === "3'") out.push('3p');
  if (tok === '5p') out.push("5'");
  if (tok === '3p') out.push("3'");
  if (STEM_CACHE.size < 40000) STEM_CACHE.set(tok, out);
  return out;
}

function addStemmedToSet(set, tok) {
  const list = stemSearchToken(tok);
  for (let i = 0; i < list.length; i++) set.add(list[i]);
}

function tokenizeSearchSet(s) {
  const set = new Set();
  if (!s) return set;
  const clean = quickNormRaw(s);
  const chunks = clean.match(RE_TOK_CHUNK);
  if (chunks) {
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      addStemmedToSet(set, chunk);
      if (chunk.indexOf('-') >= 0) {
        const sub = chunk.split('-');
        let col = '';
        for (let j = 0; j < sub.length; j++) {
          const p = sub[j];
          if (p) {
            addStemmedToSet(set, p);
            col += p;
          }
        }
        if (col.length >= 3) addStemmedToSet(set, col);
      }
      if (chunk.length >= 2 && RE_TOK_SIGN.test(chunk)) set.add(chunk.slice(0, -1));
    }
  }
  if (clean.indexOf('(') >= 0) {
    const pm = clean.match(RE_TOK_PAREN);
    if (pm) {
      for (let i = 0; i < pm.length; i++) set.add(pm[i].replace(/[()]/g, ''));
    }
  }
  return set;
}

function cleanScopeText(s) {
  return String(s || '')
    .split(/(?<=[.;])\s+/)
    .filter(c => !NEG_SCOPE_RE.test(c))
    .join(' ');
}

function hydrateDocPrim(doc) {
  if (!doc._lazy || doc._primDone) return;
  const item = doc.item;
  const idStr = normSearchText(item.id);
  const nameStr = normSearchText(item.name);
  const mainNameStr = nameStr.split('(')[0].trim();
  const aliasStrs = (item.aliases || []).map(normSearchText);
  const idTokSet = tokenizeSearchSet(idStr);
  const nameTokSet = tokenizeSearchSet(nameStr);
  const mainTitleSet = new Set([...idTokSet, ...tokenizeSearchSet(mainNameStr)]);
  const aliasTokSet = new Set();
  for (const a of aliasStrs) for (const t of tokenizeSearchSet(a)) aliasTokSet.add(t);
  const catSet = tokenizeSearchSet(doc._catStr);
  doc.idStr = idStr;
  doc.idFlat = idStr.replace(/-/g, '');
  doc.nameStr = nameStr;
  doc.aliasSet = new Set(aliasStrs);
  doc.aliasJoined = aliasStrs.join(' ');
  doc.idTokSet = idTokSet;
  doc.idTokList = Array.from(idTokSet);
  doc.nameTokSet = nameTokSet;
  doc.nameTokList = Array.from(nameTokSet);
  doc.mainTitleSet = mainTitleSet;
  doc.aliasTokSet = aliasTokSet;
  doc.aliasTokList = Array.from(aliasTokSet);
  doc.catSet = catSet;
  doc.catList = Array.from(catSet);
  doc._primDone = true;
}

function makePart(id, descToks) {
  const idToks = tokenizeSearchSet(id);
  return { id, idLow: id.toLowerCase(), idFlat: id.toLowerCase().replace(/-/g, ''),
    idToks, idTokList: Array.from(idToks), descToks, descTokList: Array.from(descToks) };
}

function hydrateSearchDoc(doc) {
  if (doc.parts) return;
  hydrateDocPrim(doc);
  const entry = doc._entry || {};
  const packed = entry.e === 1;
  const tokens = t => packed ? new Set(t ? t.split(' ') : []) : tokenizeSearchSet(t);
  doc.parts = (packed ? entry.p || [] : Object.entries(entry.p || {})).map(([id, desc]) => makePart(id, tokens(desc)));
  doc.bioSet = tokens(entry.b);
  doc.scopeSet = tokens(packed ? entry.s : cleanScopeText(entry.s));
  doc.palSet = tokens(packed ? entry.l : (entry.l || []).join(' '));
  doc.bioList = Array.from(doc.bioSet);
  doc.scopeList = Array.from(doc.scopeSet);
  doc.palList = Array.from(doc.palSet);
}

function addPosting(map, key, i) {
  const list = map.get(key);
  if (!list) map.set(key, [i]);
  else if (list[list.length - 1] !== i) list.push(i);
}

function buildSearchDocs(manifest, searchIndex, options = {}) {
  const edge = options.lazy && searchIndex?._postings;
  const exactMap = new Map(), partOnlyMap = new Map(), prefixMap = new Map(), flatHay = [];
  const docs = manifest.map((item, idxPos) => {
    if (edge) {
      const idFlat = item.id.replace(/-/g, '');
      const nameStr = quickNormRaw(item.name);
      const primary = idFlat + ' ' + nameStr + ' ' + quickNormRaw(item.aliases.join(' '));
      flatHay.push(primary + ' ' + edge.rows[idxPos].replace(/-/g, ''));
      const _flatIds = edge.parts[idxPos].map(id => id.replace(/-/g, ''));
      const _aliasPhrases = item.aliases.map(alias => normSearchText(alias).replace(/-/g, ' '));
      return { item, idxPos, idStr: item.id, nameStr, _ids: edge.parts[idxPos], _primaryText: primary, _flatIds, _aliasPhrases };
    }
    const cat = item.categories || [];
    const doc = { item, idxPos, _lazy: true,
      _catStr: [...cat, ...cat.map(fmtCategory), item.tiling ? 'tile tileable seamless repeat' : ''].join(' ') };
    doc._entry = searchIndex?.[item.id];
    if (!options.lazy) hydrateSearchDoc(doc);
    return doc;
  });
  let built = false;
  function build() {
    if (built || edge) return;
    built = true;
    for (const doc of docs) {
      hydrateSearchDoc(doc);
      const i = doc.idxPos;
      function add(tokens, part = false) {
        for (const t of tokens) {
          addPosting(exactMap, t, i);
          if (part) addPosting(partOnlyMap, t, i);
          if (t.length >= 2) addPosting(prefixMap, t.slice(0, 2), i);
          if (t.length >= 3) addPosting(prefixMap, t.slice(0, 3), i);
        }
      }
      for (const set of [doc.idTokSet, doc.nameTokSet, doc.aliasTokSet, doc.aliasSet,
        doc.catSet, doc.bioSet, doc.palSet, doc.scopeSet, [doc.nameStr]]) add(set);
      for (const p of doc.parts) {
        add(p.idToks, true);
        add(p.descToks, true);
      }
      flatHay.push([doc.idFlat, doc.nameStr, doc.aliasJoined, ...doc.parts.map(p => p.idFlat)].join(' '));
    }
  }
  if (!options.lazy) build();
  const inv = { exactMap, partOnlyMap, prefixMap, flatHay, build, edge };
  if (edge) {
    // A batch often repeats a word across different phrases. Cache its
    // field hits independently of the query, category and page size.
    inv.wordHits = new Map();
    inv.flatText = flatHay.join('\n');
    inv.ends = [];
    let pos = 0;
    for (const line of flatHay) inv.ends.push(pos += line.length + 1);
  }
  Object.defineProperty(docs, '_inv', { value: inv });
  return docs;
}

// Candidate rows retain which fields matched, so an Edge query need never
// materialize the descriptions of 6,350 unrelated parts.
function wordCandidates(docs, v, partOnly, context) {
  const { exactMap, partOnlyMap, prefixMap, flatHay, edge } = docs._inv;
  const indices = new Set();
  if (edge) {
    const cache = docs._inv.wordHits;
    let hits = context.get(v) ?? cache.get(v);
    if (!hits) {
      hits = new Map();
      const hit = i => {
        let h = hits.get(i);
        if (!h) hits.set(i, h = { parts: null, sec: 0, primary: 0 });
        return h;
      };
      edge.lookup(v, (i, f, name, exact, rank) => {
        const h = hit(i);
        if (name && !f) {
          const score = exact ? [480, 420, 420, 300, 190][rank]
            : [270, 240, 240, 210, 190][rank];
          if (!exact && rank > 2 && v.length < 3) return;
          if (score > h.primary) {
            h.primary = score;
            h.main = rank <= 1 || (!exact && rank === 2);
          }
        }
        else if (f >= 3) {
          const pid = edge.parts[i][f - 3];
          const score = name ? (pid === v ? 150 : exact ? 130 : v.length >= 4 ? 95 : 70) : exact ? 85 : 42;
          if (!h.parts) h.parts = new Map();
          h.parts.set(f, Math.max(h.parts.get(f) || 0, score));
        } else {
          const sc = exact ? [26, 12, 18][f] : [18, 9, 13][f];
          if (sc > h.sec || (sc === h.sec && !f)) {
            h.sec = sc;
            h.source = ['biology', 'scope', 'palette'][f];
          }
        }
      });
      if (v.length >= 4) {
        const { flatText, ends } = docs._inv;
        let i = 0;
        for (let pos = flatText.indexOf(v); pos >= 0; pos = flatText.indexOf(v, ends[i])) {
          while (ends[i] <= pos) i++;
          const h = hit(i);
          if (!h.primary && docs[i]._primaryText.includes(v)) h.primary = 150;
          if (!flatHay[i].includes(v, docs[i]._primaryText.length)) continue;
          if (!h.parts) h.parts = new Map();
          const ids = docs[i]._flatIds;
          for (let j = 0; j < ids.length; j++) {
            if (!h.parts.has(j + 3) && ids[j].includes(v)) h.parts.set(j + 3, 75);
          }
        }
      }
      if (hits.size && v.length <= 48) {
        if (cache.size === 64) cache.delete(cache.keys().next().value);
        cache.set(v, hits);
      }
    }
    // Scoring needs every word in this query even if the cache evicts it.
    context.set(v, hits);
    for (const [i, h] of hits) if (!partOnly || h.parts?.size) indices.add(i);
  } else {
    for (const i of (partOnly ? partOnlyMap : exactMap).get(v) || EMPTY_ARR) indices.add(i);
    if (v.length >= 2) {
      for (const i of prefixMap.get(v.slice(0, 3)) || EMPTY_ARR) {
        if (indices.has(i)) continue;
        const doc = docs[i];
        const starts = t => t.startsWith(v);
        if ((!partOnly && (doc.idTokList.some(starts) || doc.nameTokList.some(starts)
          || (v.length >= 3 && (doc.aliasTokList.some(starts) || doc.catList.some(starts)))
          || (v.length >= 4 && (doc.bioList.some(starts) || doc.palList.some(starts) || doc.scopeList.some(starts)))))
          || doc.parts.some(p => p.idTokList.some(starts) || (v.length >= 4 && p.descTokList.some(starts)))) indices.add(i);
      }
    }
    if (v.length >= 4) {
      for (let i = 0; i < flatHay.length; i++) {
        if (flatHay[i].includes(v) && (!partOnly || docs[i].parts.some(p => p.idFlat.includes(v)))) indices.add(i);
      }
    }
  }
  return indices;
}

function groupCandidates(docs, group, context) {
  if (group.variants.length === 1 && !group.variants[0].includes(' ')) {
    return wordCandidates(docs, group.variants[0], group.partOnly, context);
  }
  const result = new Set();
  for (const variant of group.variants) {
    let common;
    for (const v of variant.split(/\s+/)) {
      const items = wordCandidates(docs, v, group.partOnly, context);
      if (!common) common = items;
      else for (const i of common) if (!items.has(i)) common.delete(i);
      if (!common.size) break;
    }
    for (const i of common) result.add(i);
  }
  return result;
}

function pushAsciiRun(run, groups) {
  const partOnly = run.startsWith('#') && run.length > 1;
  const body = normSearchText(partOnly ? run.slice(1) : run);
  if (!body) return;
  const vars = new Set(stemSearchToken(body));
  if (!partOnly && RELATED.has(body)) vars.add(RELATED.get(body));
  if (body.includes('-')) {
    const col = body.replace(/-/g, '');
    if (col.length >= 3) vars.add(col);
  }
  if (/[()]/.test(body)) vars.add(body.replace(/[()]/g, ''));
  groups.push({ variants: Array.from(vars), partOnly });
}

function parseSearchQuery(raw) {
  const groups = [];
  const chunks = joinMixedTerms(raw).trim().split(/\s+/).filter(Boolean);
  for (const chunk of chunks) {
    if (!/[\u3400-\u9fff]/.test(chunk)) {
      pushAsciiRun(chunk, groups);
      continue;
    }
    const low = chunk.toLowerCase();
    let i = 0;
    let literalBuf = '';
    while (i < low.length) {
      const hit = zhAt(low, i);
      if (hit) {
        if (literalBuf) { groups.push({ variants: [literalBuf], partOnly: false }); literalBuf = ''; }
        groups.push({ variants: ZH_TERMS_LOW[hit], partOnly: false });
        i += hit.length;
      } else if (!/[\u3400-\u9fff]/.test(low[i])) {
        if (literalBuf) { groups.push({ variants: [literalBuf], partOnly: false }); literalBuf = ''; }
        let j = i + 1;
        while (j < low.length && !/[\u3400-\u9fff]/.test(low[j])) j++;
        pushAsciiRun(chunk.slice(i, j), groups);
        i = j;
      } else if (ZH_STOP.has(low[i])) {
        if (literalBuf) { groups.push({ variants: [literalBuf], partOnly: false }); literalBuf = ''; }
        i += 1;
      } else {
        literalBuf += low[i];
        i += 1;
      }
    }
    if (literalBuf) groups.push({ variants: [literalBuf], partOnly: false });
  }
  return groups;
}

function scoreSingleToken(doc, v, partOnly, singleGroup, context) {
  const h = context?.get(v)?.get(doc.idxPos);
  const checkPrim = !partOnly && (!context || h?.primary);
  if (checkPrim && !context) hydrateDocPrim(doc);
  const parts = doc.parts;
  let checkSec = !partOnly;
  let idScore = 0;
  let mainTitleHit = false;
  let primary = 0;
  if (checkPrim) {
    if (singleGroup && (doc.idStr === v || doc.nameStr === v)) { idScore = 1000; primary = 1000; mainTitleHit = true; }
    else if (singleGroup && doc.idStr.startsWith(v + '-')) { idScore = primary = 870; mainTitleHit = true; }
    else if (context) {
      primary = h.primary;
      mainTitleHit = h.main || false;
      if (singleGroup && primary === 480) primary = 800;
      else if (singleGroup && mainTitleHit && primary === 420) primary = 720;
      else if (singleGroup && doc.item.aliases.some(a => quickNormRaw(a) === v)) primary = 650;
      if (primary === 800 || primary === 480 || primary === 270) idScore = primary;
    }
    else if (singleGroup && doc.idTokSet.has(v)) { idScore = primary = 800; mainTitleHit = true; }
    else if (singleGroup && doc.mainTitleSet.has(v)) { primary = 720; mainTitleHit = true; }
    else if (singleGroup && doc.aliasSet.has(v)) { primary = 650; }
    else if (doc.idTokSet.has(v)) { idScore = 480; primary = 480; mainTitleHit = true; }
    else if (doc.nameTokSet.has(v)) { primary = 420; mainTitleHit = doc.mainTitleSet.has(v); }
    else if (doc.aliasTokSet.has(v)) { primary = 300; }
    else if (v.length >= 2 && doc.idTokList.some(t => t.startsWith(v))) { idScore = 270; primary = 270; mainTitleHit = true; }
    else if (v.length >= 2 && doc.nameTokList.some(t => t.startsWith(v))) { primary = 240; mainTitleHit = true; }
    else if (v.length >= 3 && doc.aliasTokList.some(t => t.startsWith(v))) { primary = 210; }
    else if (doc.catSet.has(v) || (v.length >= 3 && doc.catList.some(t => t.startsWith(v)))) { primary = 190; }
    else if (v.length >= 4 && (doc.idFlat.includes(v) || doc.nameStr.includes(v) || doc.aliasJoined.includes(v))) { primary = 150; }
  }

  let bestPart = 0;
  let bestPartIdHit = 0;
  const partHits = new Map();
  if (h?.parts?.size) {
    for (const f of [...h.parts.keys()].sort((a, b) => a - b)) {
      const sc = h.parts.get(f);
      partHits.set(doc._ids[f - 3], sc);
      bestPart = Math.max(sc, bestPart);
      if (sc >= 95) bestPartIdHit = Math.max(sc, bestPartIdHit);
    }
  }
  const partsList = parts || EMPTY_ARR;
  for (const p of partsList) {
    let ps = 0;
    if (p.idLow === v) ps = 150;
    else if (p.idToks.has(v)) ps = 130;
    else if (v.length >= 4 && p.idTokList.some(t => t.startsWith(v))) ps = 95;
    else if (p.descToks.has(v)) ps = 85;
    else if (v.length >= 2 && p.idTokList.some(t => t.startsWith(v))) ps = 70;
    else if (v.length >= 4 && p.idFlat.includes(v)) ps = 75;
    else if (v.length >= 4 && p.descTokList.some(t => t.startsWith(v))) ps = 42;
    if (ps > 0) {
      partHits.set(p.id, ps);
      if (ps > bestPart) bestPart = ps;
      if (ps >= 95 && ps > bestPartIdHit) bestPartIdHit = ps;
    }
  }

  let secondary = 0;
  let secSource = null;
  if (primary || bestPart) checkSec = false;
  if (checkSec && context) {
    secondary = h?.sec || 0;
    secSource = h?.source || null;
    checkSec = false;
  }
  if (checkSec) {
    const bioSet = doc.bioSet || EMPTY_SET;
    const bioList = doc.bioList || EMPTY_ARR;
    const palSet = doc.palSet || EMPTY_SET;
    const palList = doc.palList || EMPTY_ARR;
    const scopeSet = doc.scopeSet || EMPTY_SET;
    const scopeList = doc.scopeList || EMPTY_ARR;
    if (bioSet.has(v)) { secondary = 26; secSource = 'biology'; }
    else if (v.length >= 4 && bioList.some(t => t.startsWith(v))) { secondary = 18; secSource = 'biology'; }
    else if (palSet.has(v)) { secondary = 18; secSource = 'palette'; }
    else if (v.length >= 4 && palList.some(t => t.startsWith(v))) { secondary = 13; secSource = 'palette'; }
    else if (scopeSet.has(v)) { secondary = 12; secSource = 'scope'; }
    else if (v.length >= 4 && scopeList.some(t => t.startsWith(v))) { secondary = 9; secSource = 'scope'; }
  }

  const best = Math.max(primary, bestPart, secondary);
  return { best, idScore, mainTitleHit, primary, bestPart, bestPartIdHit, secondary, secSource, partHits };
}

function scoreVariant(doc, variant, partOnly, singleGroup, context) {
  if (!variant.includes(' ')) return scoreSingleToken(doc, variant, partOnly, singleGroup, context);
  const words = variant.split(/\s+/).filter(Boolean);
  let totalBest = 0;
  let minId = Infinity;
  let minPrimary = Infinity;
  let allMainTitle = true;
  let minBest = Infinity;
  let secSource = null;
  let combinedPartHits = null;
  for (const w of words) {
    const r = scoreSingleToken(doc, w, partOnly, false, context);
    if (r.best === 0) {
      return { best: 0, idScore: 0, mainTitleHit: false, primary: 0, bestPart: 0, bestPartIdHit: 0, secondary: 0, secSource: null, partHits: new Map() };
    }
    totalBest += r.best;
    minId = Math.min(minId, r.idScore);
    minPrimary = Math.min(minPrimary, r.primary);
    allMainTitle = allMainTitle && r.mainTitleHit;
    minBest = Math.min(minBest, r.best);
    if (!secSource && r.secSource) secSource = r.secSource;
    if (combinedPartHits === null) {
      combinedPartHits = new Map(r.partHits);
    } else {
      const next = new Map();
      for (const [pid, sc] of combinedPartHits) {
        if (r.partHits.has(pid)) next.set(pid, sc + r.partHits.get(pid));
      }
      combinedPartHits = next;
    }
  }
  const bestPart = combinedPartHits && combinedPartHits.size ? Math.max(...combinedPartHits.values()) : 0;
  return {
    best: Math.round(totalBest / words.length) + (bestPart ? 20 : 0),
    idScore: minId === Infinity ? 0 : minId,
    mainTitleHit: allMainTitle,
    primary: minPrimary === Infinity ? 0 : minPrimary,
    bestPart,
    bestPartIdHit: bestPart >= 140 ? bestPart : 0,
    secondary: minBest,
    secSource,
    partHits: combinedPartHits || new Map()
  };
}

// A partial match on "fruit" or "leaf" alone changes the requested organism.
// A missing state word can similarly turn a closed instrument into an open one.
const REQUIRED_SUBJECT_TERM = /^(?:fly|flies|fruit-?fly|drosophila|beetle|leafhopper|weevil|moth|caterpillar|aphid|whitefly|wingless|winged|closed|closed-lid)$/;

// Prefer the isolated subject over incidental mentions in an assay or a part.
// Only exact, unqualified queries get this preference, and only among full hits.
const DEFAULT_SUBJECTS = new Map([
  ['complex-symbol', ['complex symbol', 'protein complex', '复合体符号', '蛋白复合体', '蛋白质复合体']],
  ['protein-trimer', ['protein trimer', 'ternary complex', '三元复合体', '蛋白三聚体']],
  ['protein-dna-complex', ['protein dna complex', 'dna protein complex', '蛋白质dna复合体', '蛋白dna复合体']],
  ['protein-rna-complex', ['protein rna complex', 'rna protein complex', '蛋白质rna复合体', '蛋白rna复合体']],
  ['plant-whole', ['plant', 'whole plant', '植物', '植株', '整株植物']],
  ['leaf-blade', ['leaf', 'leaf blade', '叶片', '叶子', '叶']],
  ['plant-seedling', ['plant seedling', 'seedling', '幼苗']],
  ['tea-germination', ['茶树胚根', '茶树胚芽', 'tea radicle', 'tea plumule']],
  ['tea-seedling', ['茶树幼苗', 'tea seedling']],
  ['tea-vegetative', ['茶树', 'tea plant', 'tea shrub', 'tea bush', 'camellia sinensis']],
  ['tea-flowering', ['茶树花梗', 'tea pedicel', 'tea flower stalk']],
  ['tea-fruiting', ['茶树果梗', 'tea fruit stalk', 'tea fruiting branch']],
  ['tea-shoot', ['茶树嫩梢', '茶梢', '一芽二叶', '一芽两叶', '茶树顶芽', '茶芽', '茶树叶柄', '茶叶',
    '茶树叶脉', '茶树主脉', '茶树侧脉', '茶树叶缘', 'tea shoot', 'tea flush', 'tea leaf', 'tea bud',
    'tea petiole', 'tea midrib', 'tea leaf vein', 'tea leaf venation', 'one bud two leaves', 'one bud and two leaves']],
  ['tea-flower', ['茶树花', '茶花', '茶树雄蕊', '茶树雌蕊', 'tea flower', 'tea blossom', 'tea stamens']],
  ['tea-capsule', ['茶树蒴果', '茶果', '茶果横切', '茶籽', '茶树种子', '茶树果皮', 'tea capsule', 'tea fruit', 'tea seed', 'tea pericarp']],
  ['rapeseed-germination', ['油菜胚根', 'rapeseed radicle']],
  ['rapeseed-seedling', ['油菜子叶', 'rapeseed cotyledons']],
  ['rapeseed-vegetative', ['油菜莲座叶', 'rapeseed rosette', 'canola rosette']],
  ['rapeseed-flowering', ['油菜', '甘蓝型油菜', '油菜花', '油菜花序', '油菜花瓣', '油菜花蕾', '油菜花梗',
    'canola', 'rapeseed', 'oilseed rape', 'brassica napus', 'canola flower', 'rapeseed flower', 'rapeseed raceme', 'rapeseed petal']],
  ['rapeseed-fruiting', ['油菜果梗', '油菜果序', 'rapeseed pedicel', 'canola fruit stalk', 'rapeseed fruiting raceme']],
  ['rapeseed-silique', ['油菜长角果', '油菜角果', '油菜果瓣', '油菜假隔膜', '油菜果喙', '油菜种柄', '油菜珠柄',
    'rapeseed silique', 'canola silique', 'rapeseed pod', 'canola pod', 'oilseed rape pod', 'rapeseed beak', 'rapeseed valve', 'rapeseed septum', 'rapeseed funiculus']],
  ['soybean-germination', ['大豆胚根', 'soybean radicle']],
  ['soybean-seedling', ['大豆子叶', 'soybean cotyledons']],
  ['soybean-vegetative', ['大豆三出复叶', 'soybean trifoliolate']],
  ['soybean-flowering', ['大豆花序', 'soybean raceme']],
  ['soybean-fruiting', ['大豆', '黄豆', '大豆荚簇', '大豆荚柄', '大豆果梗', '大豆总花梗', 'soybean', 'soybean plant',
    'glycine max', 'soybean peduncle', 'soybean pedicel', 'soybean pod stalk', 'soybean pod cluster']],
  ['soybean-pod', ['大豆荚果', '大豆荚', '毛豆', '大豆荚壁', '大豆种脐', '大豆珠柄',
    'soybean pod', 'edamame', 'soybean pod wall', 'soybean hilum', 'soybean funiculus']],
  ['rice-plant', ['水稻', '稻株', '水稻植株', 'rice', 'rice plant', 'paddy rice', 'oryza sativa']],
  ['rice-germination', ['水稻种子根', '水稻胚芽鞘', 'rice seminal root', 'rice radicle', 'rice coleoptile']],
  ['rice-seedling', ['水稻叶鞘', 'rice leaf sheath']],
  ['rice-flowering', ['水稻旗叶', '水稻花药', 'rice flag leaf', 'rice anthers']],
  ['rice-panicle-grain', ['稻穗', '水稻穗', '水稻小穗', '水稻小穗梗', '水稻穗轴', '稻穗轴', '稻谷', '稻粒', '带壳稻谷', '糙米', '水稻颖果',
    'rice panicle', 'rice pedicel', 'rice rachis', 'rice spikelet', 'rice grain', 'rice caryopsis', 'brown rice', 'paddy grain']],
  ['wheat-fruiting', ['小麦', 'wheat', 'bread wheat']],
  ['wheat-germination', ['小麦胚芽鞘', '小麦种子根', '小麦种子', '小麦粒', '麦粒', '小麦麦粒', '小麦籽粒', 'wheat coleoptile', 'wheat seminal roots']],
  ['wheat-vegetative', ['小麦叶鞘', 'wheat leaf sheath']],
  ['wheat-flowering', ['小麦旗叶', '小麦花药', 'wheat flag leaf', 'wheat anthers']],
  ['wheat-spike-head', ['小麦麦穗', '小麦小穗', '小麦穗轴', '麦穗轴', '小麦穗下节间', '小麦颖片', '小麦外稃', '小麦芒', '小麦麦芒',
    'wheat ear', 'wheat spike', 'wheat spikelet', 'wheat rachis', 'wheat glume', 'wheat lemma', 'wheat awns']],
  ['maize-germination', ['玉米胚芽鞘', 'maize coleoptile', 'corn coleoptile']],
  ['maize-vegetative', ['玉米叶鞘', '玉米心叶', '玉米茎秆', 'maize leaf sheath', 'corn leaf sheath', 'maize whorl']],
  ['maize-flowering', ['玉米', 'maize', 'corn', '玉米雌穗', 'maize female ear', 'corn female ear']],
  ['maize-ear-cob', ['玉米籽粒', 'maize kernels', 'corn kernels', 'maize cob', 'corn cob']],
  ['plant-cell-overview', ['plant cell', '植物细胞']],
  ['rna-binding-rrm', ['rna binding protein', 'rna结合蛋白', 'rbp']],
  ['tissue-culture-callus', ['callus', '愈伤组织']],
  ['omics-feature-matrix', ['feature matrix', 'expression matrix', 'gene expression matrix']],
  ['multiomics-integration', ['multi omics', 'multiomics', 'multi omics integration', '多组学']],
  ['neural-network-deep', ['deep learning', '深度学习']]
].flatMap(([id, terms]) => terms.map(term => [term, id])));

// Keep retired object IDs addressable without indexing duplicate artwork.
const RETIRED_ICONS = Object.freeze({
  'rice-plant': 'rice-plant-detailed',
  'wheat-plant': 'wheat-fruiting-detailed',
  'maize-plant': 'maize-flowering-detailed',
  'sorghum-panicle-plant': 'sorghum-fruiting-detailed',
  'setaria-viridis-plant': 'setaria-fruiting-detailed',
  'arabidopsis-bolting': 'arabidopsis-fruiting-detailed',
  'nicotiana-benthamiana': 'nicotiana-flowering-detailed',
  'rapeseed-plant': 'rapeseed-flowering-detailed',
  'tomato-plant': 'tomato-fruiting-detailed',
  'soybean-plant': 'soybean-fruiting-detailed',
  'cotton-plant-bolling': 'cotton-fruiting-detailed',
  'medicago-truncatula-plant': 'medicago-fruiting-detailed',
  'populus-tree-sapling': 'populus-vegetative-detailed',
  'marchantia-thallus-gemma': 'marchantia-gemma-cups-detailed',
  'prc1-disc': 'complex-symbol',
  'prc2-disc': 'complex-symbol'
});

function canonicalIconId(id) {
  return Object.hasOwn(RETIRED_ICONS, id) ? RETIRED_ICONS[id] : id;
}

// Only match a complete species + stage phrase. Keep organ names, #parts,
// experimental conditions and more specific queries on the normal search path.
const plantNames = {
  apple: '苹果 苹果树 Malus_domestica', pear: '梨 梨树 Pyrus_communis',
  peach: '桃 桃树 Prunus_persica', cherry: '樱桃 甜樱桃 Prunus_avium',
  grape: '葡萄 葡萄藤 Vitis_vinifera', lychee: '荔枝 Litchi_chinensis',
  citrus: '柑橘 甜橙 橙树 Citrus_sinensis sweet_orange', mango: '芒果 Mangifera_indica',
  tea: '茶 茶树 Camellia_sinensis', coffee: '咖啡 咖啡树 Coffea_arabica',
  populus: '杨树 毛果杨 poplar Populus_trichocarpa',
  arabidopsis: '拟南芥 Arabidopsis_thaliana thale_cress', nicotiana: '本氏烟草 Nicotiana_benthamiana',
  tomato: '番茄 西红柿 Solanum_lycopersicum', pepper: '辣椒 Capsicum_annuum',
  cotton: '棉花 棉株 Gossypium_hirsutum', rapeseed: '油菜 甘蓝型油菜 Brassica_napus canola',
  soybean: '大豆 黄豆 Glycine_max', medicago: '蒺藜苜蓿 Medicago_truncatula barrel_medic',
  rice: '稻 水稻 Oryza_sativa', wheat: '小麦 Triticum_aestivum', maize: '玉米 corn Zea_mays',
  sorghum: '高粱 Sorghum_bicolor', setaria: '狗尾草 Setaria_viridis green_foxtail',
  potato: '马铃薯 土豆 Solanum_tuberosum', banana: '香蕉 Musa', pineapple: '菠萝 凤梨 Ananas_comosus',
  cucumber: '黄瓜 Cucumis_sativus', watermelon: '西瓜 Citrullus_lanatus',
  strawberry: '草莓 garden_strawberry Fragaria_×_ananassa', carrot: '胡萝卜 Daucus_carota',
  onion: '洋葱 Allium_cepa', dodder: '菟丝子 Cuscuta',
  marchantia: '地钱 liverwort Marchantia_polymorpha',
  'broadleaf-plant': '阔叶植物 双子叶植物 broadleaf_plant'
};
const stageTerms = {
  germination: '萌发 发芽 种子萌发 germinating seed_germination', sprouting: '萌芽 出芽 抽芽 sprout',
  seedling: '幼苗 苗 幼株 苗期 seedlings', establishment: '定植 建株 生根',
  vegetative: '营养期 营养生长 营养生长期 vegetative_growth',
  attachment: '附着 寄生', flowering: '开花 花期 盛花 bloom blooming in_flower',
  fruiting: '结果 结实 果期 挂果 fruit_set fruit_bearing',
  'tuber-bulking': '块茎膨大 块茎形成 结薯 tuber_formation tuberization',
  runner: '匍匐茎 子株 stolon', gemma: '胞芽 芽体', thallus: '叶状体', 'gemma-cups': '胞芽杯 gemma_cup',
  female: '雌托 archegoniophore', male: '雄托 antheridiophore',
  spore: '孢子', protonema: '原丝体', gametophore: '配子体 gametophyte', sporophyte: '孢子体'
};
const stageOrder = Object.keys(stageTerms);
function compareSeries(a, b) {
  return stageOrder.indexOf(a.series.stage) - stageOrder.indexOf(b.series.stage)
    || Number(a.detail === 'detailed') - Number(b.detail === 'detailed');
}
const plantKey = text => text.toLowerCase().replace(/[-_\s]+/g, '');
function termMap(terms) {
  return new Map(Object.entries(terms).flatMap(([id, synonyms]) =>
    [id, ...synonyms.split(' ')].map(s => [plantKey(s), id])));
}
const stageNames = termMap(stageTerms);
const speciesNames = [...termMap(plantNames)].sort((a, b) => b[0].length - a[0].length);
const taxonStages = {
  arabidopsis: { vegetative: /^(莲座期|rosettestage)$/, flowering: /^(抽薹|抽苔|bolting)$/, fruiting: /^(结荚|长角果期)$/ },
  banana: { sprouting: /^(剑叶吸芽|吸芽|swordsucker)$/, flowering: /^抽蕾$/ },
  maize: { vegetative: /^(拔节|stemelongation)$/, flowering: /^(吐丝|抽雄|散粉|silking|tasseling|anthesis|r1)$/ },
  wheat: { vegetative: /^(拔节|stemelongation)$/, flowering: /^(扬花|anthesis)$/ },
  soybean: { fruiting: /^(鼓粒|结荚鼓粒|seedfill|seedfilling|fullseed)$/ },
  rapeseed: { vegetative: /^(莲座|rosette)$/, flowering: /^(盛花|初花|花|bloom)$/, fruiting: /^(结角|结角果|角果期|长角果期|角果发育|podfill|podfilling)$/ },
  rice: { flowering: /^(扬花|抽穗扬花|anthesis)$/ },
  cotton: { fruiting: /^(结铃|吐絮|bolling)$/ },
  strawberry: { runner: /^(走茎|匍匐枝|runners)$/ }
};
function namedStage(id, term) {
  const short = term.replace(/期$/, '');
  for (const [stage, pattern] of Object.entries(taxonStages[id] || {})) {
    if (pattern.test(term) || pattern.test(short)) return stage;
  }
  if (['soybean', 'medicago', 'rapeseed'].includes(id) && /^(结荚|podset|podding)$/.test(short)) return 'fruiting';
  if (['rice', 'maize', 'wheat', 'sorghum', 'setaria'].includes(id)) {
    if (/^(灌浆|grainfilling)$/.test(short)) return 'fruiting';
    if (/^(分蘖|tillering)$/.test(short) && ['rice', 'wheat'].includes(id)) return 'vegetative';
  }
  if (['banana', 'potato', 'pineapple'].includes(id)) {
    if (/^(发芽|萌发)$/.test(short)) return 'sprouting';
    if (/^(幼苗|幼株|苗)$/.test(short)) return 'establishment';
  }
  if (/^(树|树苗|整株|树整株|植株全貌|sapling)$/.test(term)) return 'vegetative';
  return stageNames.get(term) || stageNames.get(short);
}
function plantIntent(query) {
  const key = plantKey(query).replace(/(基础版?|简版|精细版?|详细版?|basic|detailed)$/, '');
  const detail = key === plantKey(query) ? null : /(?:基础版?|简版|basic)$/i.test(query) ? 'basic' : 'detailed';
  for (const [name, id] of speciesNames) {
    const term = key.startsWith(name) ? key.slice(name.length) : key.endsWith(name) ? key.slice(0, -name.length) : '';
    if (key === name && /树$/.test(key)) return { id, stage: 'vegetative', detail };
    if (!term) continue;
    const stage = namedStage(id, term);
    if (stage) return { id, stage, detail };
  }
  return null;
}


function filterSearchItems(manifest, searchDocs, query, category, mixed = false, excluded = []) {
  const matchById = new Map();
  const q = String(query || '').trim();
  const target = canonicalIconId(q);
  const intent = q && q === target && plantIntent(q);
  if (intent || q !== target) {
    const items = manifest.filter(it => !excluded.includes(it.categories[0])
      && (category === 'all' || it.categories.includes(category))
      && (intent ? it.series?.id === intent.id && it.series.stage === intent.stage
        && (!intent.detail || it.detail === intent.detail) : it.id === target));
    if (intent) items.sort(compareSeries);
    for (const it of items) matchById.set(it.id, {
      score: 1000, highlightOnOpen: false, badgeSource: 'primary', matchedParts: []
    });
    return { items, matchById };
  }
  // Never soften an explicit request for foxtail millet into green foxtail.
  if (/谷子|(?:foxtail[ -]millet|setaria[ -]italica)\b/i.test(q)) return { items: [], matchById };
  const groups = q ? parseSearchQuery(q) : [];

  if (!groups.length) {
    return {
      items: manifest.filter(item => !excluded.includes(item.categories[0]) && (category === 'all' || item.categories.includes(category))),
      matchById
    };
  }

  const fullNorm = normSearchText(q);
  const singleGroup = groups.length === 1;
  const phrase = fullNorm.replace(/[- ]+/g, ' ');
  // MCP separates adjacent glossary hits with spaces, e.g. 玉米 雌穗.
  // Normalize only the exact preference key, leaving token groups intact.
  const preferred = DEFAULT_SUBJECTS.get(joinMixedTerms(phrase).replace(/([\u3400-\u9fff]) +(?=[\u3400-\u9fff])/g, '$1'));
  // Preserve the requested organism among partial results for multi-topic
  // searches, even when many assays mention the same stress.
  const words = mixed ? new Set(phrase.split(' ')) : null;
  const subject = mixed && speciesNames.find(([name]) => words.has(name))?.[1];
  const strictScored = [], softScored = [];
  const allowSoft = !singleGroup && !groups.some(g => g.partOnly) && (mixed || !/[\u3400-\u9fff]/.test(q));
  const qualifier = /(?:^|-)(incompatible|chilling|freezing|necrosis|gun|crispr|amplicon|upset|active|repressed)(?:-|$)/;
  const inv = searchDocs._inv;
  inv.build();
  const context = inv.edge ? new Map() : null;
  const candCount = new Map();
  let unknown = 0;
  for (const g of groups) {
    const candidates = groupCandidates(searchDocs, g, context);
    if (!candidates.size) {
      if (!allowSoft) return { items: [], matchById };
      unknown++;
    }
    for (const i of candidates) candCount.set(i, (candCount.get(i) || 0) + 1);
  }
  const tolerance = Math.min(2, groups.length - 2);
  const minHits = mixed ? 1 : allowSoft ? groups.length - (unknown === 2 && tolerance === 2 ? 2 : 1) : groups.length;
  candidate: for (const [i, count] of candCount) {
    if (count < minHits) continue;
    const doc = searchDocs[i];
    const item = doc.item;
    if (excluded.includes(item.categories[0])) continue;
    if (category !== 'all' && !item.categories.includes(category)) continue;

    let total = 0;
    let allPrimary = true;
    let partFocusedGroup = false;
    let secSource = null;
    let focusedPartScores, allPartScores, partGroupCount;
    let idScore = 0;
    let mainHits = 0;
    let matched = 0;
    let ok = true;

    for (const g of groups) {
      let bestG = null;
      for (const v of g.variants) {
        const r = scoreVariant(doc, v, g.partOnly, singleGroup, context);
        if (r.best > 0 && (!bestG || r.best > bestG.best)) bestG = r;
      }
      if (!bestG) {
        if (g.variants.some(v => REQUIRED_SUBJECT_TERM.test(v))) continue candidate;
        ok = false;
        if (!allowSoft) break;
        continue;
      }
      matched++;
      idScore += bestG.idScore;
      if (bestG.mainTitleHit) mainHits++;
      total += bestG.best;

      const isPartFocused = g.partOnly
        || (bestG.primary === 0 && bestG.bestPart > 0)
        || (bestG.primary < 600 && !bestG.mainTitleHit && bestG.bestPartIdHit > 0);

      if (bestG.primary === 0) {
        allPrimary = false;
        if (!secSource && bestG.secSource) secSource = bestG.secSource;
      }
      if (isPartFocused) partFocusedGroup = true;

      if (!bestG.partHits.size) continue;
      if (singleGroup) {
        allPartScores = bestG.partHits;
        continue;
      }
      if (!allPartScores) {
        focusedPartScores = new Map();
        allPartScores = new Map();
        partGroupCount = new Map();
      }
      for (const [pid, sc] of bestG.partHits) {
        allPartScores.set(pid, (allPartScores.get(pid) || 0) + sc);
        partGroupCount.set(pid, (partGroupCount.get(pid) || 0) + 1);
        if (isPartFocused) {
          focusedPartScores.set(pid, (focusedPartScores.get(pid) || 0) + sc);
        }
      }
    }
    if (!ok) {
      if (!allowSoft || matched < minHits) continue;
      if (!mixed) {
        if (unknown && groups.length >= 3) {
          if (unknown > tolerance || matched < 2 || (!mainHits && idScore < 270)) continue;
        } else if (!mainHits || (!idScore && mainHits < matched)) continue;
      }
      total = mixed ? Math.round(Math.min(499, total + mainHits * 100) * matched / groups.length)
        : Math.min(399, Math.round(total * 0.55 * matched / groups.length));
      if (subject && item.series?.id === subject && item.series.stage === (subject === 'rice' ? 'fruiting' : 'vegetative')) {
        total = Math.max(total, item.detail === 'basic' ? 350 : 345);
      }
      allPrimary = false;
    } else if (groups.length > 1) {
      if (doc._lazy && !doc._primDone) hydrateDocPrim(doc);
      if (allPrimary) total += 350;
      const idPhrase = doc.idStr.replace(/-/g, ' ');
      if (idPhrase === phrase || doc.nameStr === fullNorm) total += 850;
      else if (idPhrase.startsWith(phrase + ' ')) total += 650;
      else if (doc._aliasPhrases ? doc._aliasPhrases.includes(phrase)
        : Array.from(doc.aliasSet || item.aliases.map(normSearchText)).some(a => a.replace(/-/g, ' ') === phrase)) total += 500;
      total += mainHits * 100;
      if (partGroupCount) for (const cnt of partGroupCount.values()) {
        if (cnt === groups.length) { total += 120; break; }
      }
    }

    if (ok && preferred) {
      if (item.id === preferred || item.id === preferred + '-basic') total += 1000;
      if (item.id === preferred + '-detailed') total += 850;
    }
    const state = item.id.match(qualifier);
    // A species-specific alias should not outrank a general anatomical match.
    if (item.id.includes('-grass-') && !/grass|monocot|poaceae|rice|maize|wheat|dumbbell/.test(phrase) &&
        !mainHits && !groups.some(g => g.partOnly)) total = Math.round(total * 0.9);
    if (state && !groups.some(g => g.partOnly || g.variants.some(v => v.includes(state[1]))) &&
        !phrase.includes(state[1]) && total < 2000 && !/[\u3400-\u9fff]/.test(q)) {
      total = Math.round(total * 0.65);
    }
    if (!ok && !mixed && unknown && groups.length >= 3) total = Math.max(160, total);
    const srcPartMap = focusedPartScores?.size ? focusedPartScores : allPartScores;
    let rankedParts = srcPartMap ? Array.from(srcPartMap.entries()).sort((a, b) => b[1] - a[1]) : EMPTY_ARR;
    if (rankedParts.length > 1 && rankedParts[0][1] >= 120) {
      const cutoff = Math.max(95, rankedParts[0][1] - 35);
      rankedParts = rankedParts.filter(([, sc]) => sc >= cutoff);
    }
    const matchedParts = rankedParts.map(([pid]) => pid);
    const highlightOnOpen = matchedParts.length > 0 && partFocusedGroup;
    const badgeSource = highlightOnOpen ? 'part' : (!allPrimary && secSource ? secSource : 'primary');

    matchById.set(item.id, {
      score: total,
      highlightOnOpen,
      badgeSource,
      matchedParts
    });
    (ok ? strictScored : softScored).push({ item, score: total, idScore, mainHits, idLength: item.id.split('-').length, idxPos: doc.idxPos });
  }

  const scored = strictScored.length ? strictScored : softScored;
  if (strictScored.length) for (const row of softScored) matchById.delete(row.item.id);
  scored.sort((a, b) => b.score - a.score || b.idScore - a.idScore || b.mainHits - a.mainHits ||
    Number(b.item.kind === 'base') - Number(a.item.kind === 'base') ||
    a.idLength - b.idLength || a.idxPos - b.idxPos);
  return { items: scored.map(s => s.item), matchById };
}

function stripTileSuffix(eid) {
  return eid ? eid.replace(/-t\d+$/, '') : '';
}

const API = {
  VERSION,
  CREDIT_STANDARD,
  CREDIT_COMPACT,
  ACRONYMS,
  FILLABLE,
  GRAY_CLS,
  LEAF_SHAPES,
  NEUTRAL_OUTLINE,
  CATEGORY_ORDER,
  CATEGORY_LABELS,
  REL_LABELS,
  MINERAL_TOKENS,
  MATERIAL_TOKENS,
  MINERAL_TOKEN_META,
  MINERAL_TOKEN_SET,
  ROLE_FAMILIES,
  escHtml,
  fmtRichText,
  fmtCategory,
  toSvgDataUri,
  stripTileSuffix,
  hexToHsl,
  hslToHex,
  tonalOutline,
  remapToMineralToken,
  parseSvgTree,
  serializeSvgNode,
  cloneSvgNode,
  getAttr,
  setAttr,
  removeAttr,
  elementChildren,
  walkElements,
  parseSvgStyleRules,
  applyPaletteToSvg,
  composeTiledSvg,
  flattenSvgClassesToInline,
  BIO_LEMMA,
  NEG_SCOPE_RE,
  ZH_STOP,
  ZH_TERMS,
  ZH_TERMS_LOW,
  ZH_KEYS,
  extractZhBioHits,
  normSearchText,
  stemSearchToken,
  tokenizeSearchSet,
  cleanScopeText,
  buildSearchDocs,
  parseSearchQuery,
  scoreSingleToken,
  scoreVariant,
  RETIRED_ICONS, canonicalIconId, compareSeries, plantIntent,
  filterSearchItems
};

global.SVGCASE_CORE = API;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = API;
}
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
