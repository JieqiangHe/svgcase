/* svgcase declarative figure hydrator (MIT License)
 * Deterministically resolves <g data-svgcase-ref="..." data-box="x y w h" .../>
 * placeholders into collision-free inline-styled svgcase vector groups with
 * bbox/canvas port-aware fitting, publication optical stroke guard, and CC BY 4.0 credits.
 */
import '../catalog-core.js';

const CORE = globalThis.SVGCASE_CORE;
const HEX6_RE = /^#[0-9a-f]{6}$/i;
const MAX_HYDRATE_ICONS = 30;

// Resolve the edits before both box calculation and rendering. Old symbol
// requests retain their names, with color defaults only in the color edition.
export function resolveLegacyEdits(ref, args) {
  const target = CORE.canonicalIconId(ref);
  if (target === ref) return args;
  if (target === 'complex-symbol') {
    const name = ref.slice(0, 4);
    const mono = args.edition === 'mono' || args.edition === 'gray';
    const label = args.text_overrides?.['label-' + name] ?? name.toUpperCase();
    return {
      ...args,
      ...(!mono && { overrides: { 'disc-body': name === 'prc1' ? '#c0cedd' : '#e3caba', ...args.overrides } }),
      text_overrides: { 'label-complex': label, ...args.text_overrides }
    };
  }
  if (Array.isArray(args.hide_parts) &&
      /^(arabidopsis-bolting|nicotiana-benthamiana|rapeseed-plant|tomato-plant|soybean-plant)$/.test(ref)) {
    return { ...args, hide_parts: args.hide_parts.map(id => id === 'root-system' ? 'roots' : id) };
  }
  return args;
}

function fmtNum(v) {
  const rounded = Math.round(v * 1000) / 1000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function parseLengthMm(raw) {
  if (!raw) return null;
  const m = /^\s*([0-9]+(?:\.[0-9]+)?)\s*(mm|cm|in|pt|pc|px)?\s*$/i.exec(String(raw));
  if (!m) return null;
  const val = parseFloat(m[1]);
  if (!(val > 0)) return null;
  const unit = (m[2] || '').toLowerCase();
  if (unit === 'mm') return val;
  if (unit === 'cm') return val * 10;
  if (unit === 'in') return val * 25.4;
  if (unit === 'pt') return val * (25.4 / 72);
  if (unit === 'pc') return val * (25.4 / 6);
  return null;
}

function detectUnitsPerMm(svgRoot) {
  const vbRaw = CORE.getAttr(svgRoot, 'viewBox');
  if (!vbRaw) return null;
  const parts = vbRaw.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || !(parts[2] > 0) || !(parts[3] > 0)) return null;
  const wMm = parseLengthMm(CORE.getAttr(svgRoot, 'width'));
  if (wMm && wMm > 0) return parts[2] / wMm;
  const hMm = parseLengthMm(CORE.getAttr(svgRoot, 'height'));
  if (hMm && hMm > 0) return parts[3] / hMm;
  return null;
}

function parseBox(el) {
  const boxStr = CORE.getAttr(el, 'data-box') || CORE.getAttr(el, 'box');
  if (boxStr) {
    const nums = boxStr.trim().split(/[\s,]+/).map(Number);
    if (nums.length === 4 && nums.every(Number.isFinite) && nums[2] > 0 && nums[3] > 0) {
      return nums;
    }
  }
  const x = Number(CORE.getAttr(el, 'data-x') ?? CORE.getAttr(el, 'x'));
  const y = Number(CORE.getAttr(el, 'data-y') ?? CORE.getAttr(el, 'y'));
  const w = Number(CORE.getAttr(el, 'data-w') ?? CORE.getAttr(el, 'data-width') ?? CORE.getAttr(el, 'width'));
  const h = Number(CORE.getAttr(el, 'data-h') ?? CORE.getAttr(el, 'data-height') ?? CORE.getAttr(el, 'height'));
  if ([x, y, w, h].every(Number.isFinite) && w > 0 && h > 0) {
    return [x, y, w, h];
  }
  return null;
}

function parseOverrideObject(raw) {
  if (!raw) return null;
  let parsed = null;
  try {
    parsed = JSON.parse(raw);
  } catch (_) {
    try {
      parsed = JSON.parse(raw.replace(/&quot;/g, '"').replace(/&#39;/g, "'"));
    } catch (__) {
      return null;
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  return parsed;
}

function parseOverrides(raw) {
  const clean = {};
  for (const [k, v] of Object.entries(parseOverrideObject(raw) || {})) {
    if (k.trim() && typeof v === 'string' && HEX6_RE.test(v.trim())) {
      clean[k.trim()] = v.trim().toLowerCase();
    }
  }
  return Object.keys(clean).length ? clean : null;
}

function parseTextOverrides(raw) {
  const clean = {};
  for (const [k, v] of Object.entries(parseOverrideObject(raw) || {})) {
    if (k.trim() && (typeof v === 'string' || typeof v === 'number')) {
      clean[k.trim()] = String(v).slice(0, 32);
    }
  }
  return Object.keys(clean).length ? clean : null;
}

function parseHideParts(raw) {
  if (!raw) return null;
  const list = String(raw).split(/[\s,]+/).map(s => s.trim()).filter(Boolean);
  return list.length ? list : null;
}

function parseAnchor(el) {
  const raw = CORE.getAttr(el, 'data-anchor') || CORE.getAttr(el, 'anchor');
  if (!raw) return null;
  const nums = raw.trim().split(/[\s,]+/).map(Number);
  if (nums.length >= 2 && Number.isFinite(nums[0]) && Number.isFinite(nums[1])) {
    return [nums[0], nums[1]];
  }
  return null;
}

function parseAlign(raw) {
  const parts = String(raw || '').trim().toLowerCase().split(/[\s,]+/).filter(Boolean);
  let ax = 0.5;
  let ay = 0.5;
  for (const p of parts) {
    if (p === 'left' || p === 'start') ax = 0;
    else if (p === 'right' || p === 'end') ax = 1;
    else if (p === 'top') ay = 0;
    else if (p === 'bottom') ay = 1;
  }
  return [ax, ay];
}

function makeMissingPlaceholder(refId, box) {
  const [x, y, w, h] = box || [0, 0, 120, 120];
  const cx = fmtNum(x + w / 2);
  const cy = fmtNum(y + h / 2);
  const fs = fmtNum(Math.max(8, Math.min(18, Math.min(w, h) * 0.14)));
  const safeId = CORE.escHtml(refId);
  return CORE.parseSvgTree(
    `<svg><g data-svgcase-missing="${safeId}">` +
    `<rect x="${fmtNum(x)}" y="${fmtNum(y)}" width="${fmtNum(w)}" height="${fmtNum(h)}" rx="4" fill="#f5e7e6" stroke="#98473e" stroke-width="1.5" stroke-dasharray="6 4" />` +
    `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" font-family="Liberation Sans, Arial, sans-serif" font-size="${fs}" font-weight="700" fill="#98473e">missing: ${safeId}</text>` +
    `</g></svg>`
  ).children.find(c => c.type === 'element');
}

function computeOpticalStrokeScale(scaleAbs, upm) {
  if (!upm || !(upm > 0) || !(scaleAbs > 0)) return 1;
  // Base .ink stroke is 2 svgcase units. Physical width in pt = (2 * scale / upm) * (72 / 25.4).
  const inkPt = (2 * scaleAbs / upm) * (72 / 25.4);
  const MIN_PT = 0.38;
  const MAX_PT = 1.15;
  if (inkPt < MIN_PT) return Math.min(2.2, MIN_PT / inkPt);
  if (inkPt > MAX_PT) return MAX_PT / inkPt;
  return 1;
}

// Reserve whole namespaces before starting parallel renders. Preserve user IDs.
function collectIds(root, stage) {
  const ids = new Set();
  CORE.walkElements(root, el => {
    const raw = CORE.getAttr(el, 'id');
    // The mini parser keeps entities escaped for serialization. Compare the
    // decoded numeric characters that an SVG viewer sees in user IDs.
    const id = stage === 'rendered asset' ? raw : raw?.replace(/&#(x[0-9a-f]+|[0-9]+);/gi,
      (_, n) => String.fromCodePoint(/^x/i.test(n) ? parseInt(n.slice(1), 16) : Number(n)));
    if (!id) return;
    if (ids.has(id)) throw new Error(`Duplicate ${stage} ID "${id}"`);
    ids.add(id);
  });
  return ids;
}

// The rendered outer group is flattened into the positioned holder. References
// to that group follow the holder, while only internal part IDs are prefixed.
function placeIds(group, prefix, holder, alreadyPrefixed) {
  const names = new Map();
  for (const id of collectIds(group, 'rendered asset')) {
    const raw = alreadyPrefixed && id.startsWith(prefix) ? id.slice(prefix.length) : id;
    const next = id === CORE.getAttr(group, 'id') ? holder : prefix + raw;
    names.set(id, next);
    if (raw !== id) names.set(raw, next);
  }
  const urls = value => value.replace(/url\(\s*(['"]?)#([^\s'")]+)\1\s*\)/gi,
    (all, quote, id) => names.has(id) ? `url(#${names.get(id)})` : all);
  CORE.walkElements(group, el => {
    for (const attr of el.attrs) {
      const [key, value] = attr;
      if (key === 'id') attr[1] = names.get(value);
      else if (/^(?:xlink:)?href$/.test(key) && value.startsWith('#') && names.has(value.slice(1))) {
        attr[1] = '#' + names.get(value.slice(1));
      } else if (/^aria-(labelledby|describedby)$/.test(key)) {
        attr[1] = value.replace(/\S+/g, id => names.get(id) || id);
      } else if (/url\(/i.test(value)) attr[1] = urls(value);
    }
    if (el.tag === 'style') {
      for (const child of el.children) {
        if (child.type !== 'text') continue;
        // Rewrite selectors separately to leave color literals alone.
        child.raw = urls(child.raw.replace(/([^{}]+)\{/g, selector =>
          selector.replace(/#([\w-]+)/g, (all, id) => names.has(id) ? '#' + names.get(id) : all)));
      }
    }
  });
}

export async function hydrateFigureSvg(svgText, provider, options = {}) {
  const src = String(svgText || '');
  const root = CORE.parseSvgTree(src);
  if (!root || root.tag.toLowerCase() !== 'svg') {
    throw new Error('Input must be a valid <svg>...</svg> document');
  }

  const defaultEdition = options.defaultEdition === 'mono' || options.defaultEdition === 'gray' ? 'mono' : 'color';
  const defaultStrokeMode = options.strokeMode === 'proportional' ? 'proportional' : 'optical';
  const hasInkscapeNs = Boolean(CORE.getAttr(root, 'xmlns:inkscape'));
  const upm = detectUnitsPerMm(root);

  // Collect all placeholder nodes with their parent & child index
  const slots = [];
  function scan(node) {
    if (!node.children) return;
    for (let i = 0; i < node.children.length; i++) {
      const ch = node.children[i];
      if (ch.type !== 'element') continue;
      const tagLow = ch.tag.toLowerCase();
      const refAttr = CORE.getAttr(ch, 'data-svgcase-ref')
        || (tagLow === 'svgcase' ? CORE.getAttr(ch, 'id') : null);
      if (refAttr && refAttr.trim()) {
        slots.push({ parent: node, index: i, el: ch, refId: refAttr.trim() });
      } else {
        scan(ch);
      }
    }
  }
  scan(root);

  if (slots.length > MAX_HYDRATE_ICONS) {
    throw new Error(`Too many svgcase placeholders (${slots.length}); maximum is ${MAX_HYDRATE_ICONS} per figure`);
  }

  const occupied = collectIds(root, 'input');
  const reserved = new Set();
  for (const id of occupied) {
    const ns = /^(sc\d+)(?:__|$)/.exec(id);
    if (ns) reserved.add(ns[1]);
  }
  let seq = 0;
  for (const slot of slots) {
    do { slot.namespace = 'sc' + (++seq); } while (reserved.has(slot.namespace));
  }

  const resolved = [];
  const thirdParty = new Map();
  const missing = [];
  const warnings = [];

  // Only the built-in renderer guarantees self-contained, inline artwork.
  // External providers retain their original per-slot prefix contract.
  const seen = new Set();
  const repeated = new Set();
  if (options.reuseTemplates) {
    for (const { refId } of slots) {
      if (seen.has(refId)) repeated.add(refId);
      seen.add(refId);
    }
  }
  const templates = new Map();
  async function renderGroup(params, prefix) {
    const { svg, palette, warning } = await provider.renderIcon({ ...params, id_prefix: prefix });
    const root = CORE.parseSvgTree(`<svg>${svg}</svg>`);
    return { group: CORE.elementChildren(root)[0], palette, warning };
  }

  // Resolve each slot in parallel
  const renderedSlots = await Promise.all(slots.map(async (slot, idx) => {
    const el = slot.el;
    let iconId = CORE.canonicalIconId(slot.refId);
    const rawEd = (CORE.getAttr(el, 'data-edition') || CORE.getAttr(el, 'edition') || defaultEdition).toLowerCase();
    const edition = rawEd === 'mono' || rawEd === 'gray' ? 'mono' : 'color';
    const palette = (CORE.getAttr(el, 'data-palette') || CORE.getAttr(el, 'palette') || '').trim();
    const tiles = Math.max(1, Math.min(4, parseInt(CORE.getAttr(el, 'data-tiles') || CORE.getAttr(el, 'tiles') || '1', 10) || 1));
    const flip = (CORE.getAttr(el, 'data-flip') || CORE.getAttr(el, 'flip') || '').toLowerCase();
    const rotate = parseFloat(CORE.getAttr(el, 'data-rotate') || CORE.getAttr(el, 'rotate') || '0') || 0;
    const strokeMode = (CORE.getAttr(el, 'data-stroke') || defaultStrokeMode).toLowerCase();
    const rawColors = parseOverrides(CORE.getAttr(el, 'data-overrides') || CORE.getAttr(el, 'overrides'));
    const rawText = parseTextOverrides(CORE.getAttr(el, 'data-text') || CORE.getAttr(el, 'text-overrides'));
    const edits = resolveLegacyEdits(slot.refId, {
      edition, overrides: rawColors, text_overrides: rawText,
      hide_parts: parseHideParts(CORE.getAttr(el, 'data-hide') || CORE.getAttr(el, 'hide'))
    });
    const { overrides, text_overrides: textOverrides } = edits;
    let hideParts = edits.hide_parts;
    const keepFlux = CORE.getAttr(el, 'data-keep-flux') === '1';
    const badges = CORE.getAttr(el, 'data-strip-badges');
    if (/^soil-(saline|saline-alkali|alkaline)$/.test(iconId) &&
        (badges === '1' || (badges !== '0' && (slots.length > 1 || tiles > 1)))) {
      hideParts = [...(hideParts || []), 'pore-ions', 'alkaline-ions', 'saline-alkali-ions'];
    }
    const stripSchematic = CORE.getAttr(el, 'data-strip-schematic') === '1';
    const stripRaw = (CORE.getAttr(el, 'data-strip-membrane') || CORE.getAttr(el, 'strip-membrane') || '').trim().toLowerCase();
    const stripMembrane = stripRaw === '1' || stripRaw === 'true' || stripRaw === 'yes';
    const anchor = parseAnchor(el);
    const anchorSize = parseFloat(CORE.getAttr(el, 'data-size') || CORE.getAttr(el, 'size') || '0') || 0;
    const [alignX, alignY] = parseAlign(CORE.getAttr(el, 'data-align') || CORE.getAttr(el, 'align'));
    const box = parseBox(el);
    const holderId = CORE.getAttr(el, 'id') || slot.namespace;
    const missingGroup = () => {
      const group = makeMissingPlaceholder(slot.refId, box);
      CORE.setAttr(group, 'id', holderId);
      return group;
    };
    const existingTransform = CORE.getAttr(el, 'transform') || '';
    const opacity = CORE.getAttr(el, 'opacity');

    let info = await provider.getIndexEntry(iconId, hideParts, stripMembrane, keepFlux, stripSchematic);
    const noteAttribution = entry => {
      if (entry && Array.isArray(entry.attribution) && entry.attribution.length) thirdParty.set(entry.id, [...new Set(entry.attribution)]);
    };
    if (!info && typeof provider.searchFallback === 'function') {
      const candidate = await provider.searchFallback(iconId);
      if (candidate && candidate.score >= 650) {
        warnings.push(`Auto-resolved unknown ref "${iconId}" to "${candidate.id}" (score ${candidate.score})`);
        iconId = candidate.id;
        info = await provider.getIndexEntry(iconId, hideParts, stripMembrane, keepFlux, stripSchematic);
      }
    }
    if (!info) {
      missing.push(slot.refId);
      warnings.push(`svgcase icon "${slot.refId}" not found; rendered dashed placeholder`);
      return { slot, replacement: missingGroup() };
    }
    noteAttribution(info);

    const effTiles = info.tiling ? tiles : 1;
    if (tiles > 1 && !info.tiling) {
      warnings.push(`Icon "${iconId}" is not tileable; ignored data-tiles="${tiles}"`);
    }

    const isY = info.tiling && info.tiling.axis === 'y';
    const step = info.tiling ? info.tiling.step : 0;
    const totalW = info.tiling && effTiles > 1 && !isY ? 256 + (effTiles - 1) * step : 256;
    const totalH = info.tiling && effTiles > 1 && isY ? 256 + (effTiles - 1) * step : 256;

    const fit = (CORE.getAttr(el, 'data-fit') || CORE.getAttr(el, 'fit') ||
      (info.portFamily === 'genomic-track' ? 'canvas' : 'bbox')).toLowerCase();
    const baseBox = (stripMembrane && info.strippedBbox) || info.bbox || [18, 18, 238, 238];
    const [sx1, sy1, sx2, sy2] = fit === 'canvas'
      ? [0, 0, totalW, totalH]
      : [
          baseBox[0],
          baseBox[1],
          isY ? baseBox[2] : baseBox[2] + (effTiles - 1) * step,
          isY ? baseBox[3] + (effTiles - 1) * step : baseBox[3]
        ];

    const sw = Math.max(1, sx2 - sx1);
    const sh = Math.max(1, sy2 - sy1);
    const scx = (sx1 + sx2) / 2;
    const scy = (sy1 + sy2) / 2;

    let tfStr = existingTransform;
    let strokeScale = 1;
    let renderedBox = box ? box.slice() : [sx1, sy1, sw, sh];
    const ap = info.relations && info.relations.anchorPort;

    if (anchor && ap && typeof ap.x === 'number' && typeof ap.y === 'number') {
      const targetH = anchorSize > 0 ? anchorSize : (box ? box[3] : 40);
      const u = targetH / sh;
      const fx = flip.includes('x') ? -1 : 1;
      const fy = flip.includes('y') ? -1 : 1;
      if (strokeMode === 'optical') {
        strokeScale = computeOpticalStrokeScale(u, upm);
      }
      const parts = [
        `translate(${fmtNum(anchor[0])} ${fmtNum(anchor[1])})`,
        ...(rotate ? [`rotate(${fmtNum(rotate)})`] : []),
        `scale(${fmtNum(u * fx)} ${fmtNum(u * fy)})`,
        `translate(${fmtNum(-ap.x)} ${fmtNum(-ap.y)})`
      ];
      tfStr = existingTransform ? `${existingTransform} ${parts.join(' ')}` : parts.join(' ');
      const rw = sw * u;
      const rh = sh * u;
      renderedBox = [
        Number((anchor[0] + (sx1 - ap.x) * u).toFixed(1)),
        Number((anchor[1] + (sy1 - ap.y) * u).toFixed(1)),
        Number(rw.toFixed(1)),
        Number(rh.toFixed(1))
      ];
    } else if (box) {
      const [tx, ty, tw, th] = box;
      const fx = flip.includes('x') ? -1 : 1;
      const fy = flip.includes('y') ? -1 : 1;
      let sx, sy;
      if (fit === 'stretch') {
        sx = tw / sw;
        sy = th / sh;
      } else {
        const u = Math.min(tw / sw, th / sh);
        sx = u;
        sy = u;
      }
      const rw = sw * Math.abs(sx);
      const rh = sh * Math.abs(sy);
      const rx = tx + (tw - rw) * alignX;
      const ry = ty + (th - rh) * alignY;
      const tcx = rx + rw / 2;
      const tcy = ry + rh / 2;
      renderedBox = [Number(rx.toFixed(1)), Number(ry.toFixed(1)), Number(rw.toFixed(1)), Number(rh.toFixed(1))];
      if (strokeMode === 'optical') {
        strokeScale = computeOpticalStrokeScale(Math.min(Math.abs(sx), Math.abs(sy)), upm);
      }
      const parts = [
        `translate(${fmtNum(tcx)} ${fmtNum(tcy)})`,
        ...(rotate ? [`rotate(${fmtNum(rotate)})`] : []),
        `scale(${fmtNum(sx * fx)} ${fmtNum(sy * fy)})`,
        `translate(${fmtNum(-scx)} ${fmtNum(-scy)})`
      ];
      tfStr = existingTransform ? `${existingTransform} ${parts.join(' ')}` : parts.join(' ');
    } else if (flip || rotate) {
      const fx = flip.includes('x') ? -1 : 1;
      const fy = flip.includes('y') ? -1 : 1;
      const parts = [
        `translate(${fmtNum(scx)} ${fmtNum(scy)})`,
        ...(rotate ? [`rotate(${fmtNum(rotate)})`] : []),
        ...(flip ? [`scale(${fx} ${fy})`] : []),
        `translate(${fmtNum(-scx)} ${fmtNum(-scy)})`
      ];
      tfStr = existingTransform ? `${existingTransform} ${parts.join(' ')}` : parts.join(' ');
    }

    const idPrefix = slot.namespace + '__';
    const params = {
      id: iconId,
      edition,
      palette,
      harmonize_tokens: Boolean(options.harmonize_tokens),
      overrides,
      ...(hideParts ? { hide_parts: hideParts } : {}),
      strip_membrane: stripMembrane, strip_schematic: stripSchematic, keep_flux: keepFlux,
      ...(textOverrides ? { text_overrides: textOverrides } : {}),
      tiles: effTiles,
      css_mode: 'inline',
      strip_outer_svg: true,
      stroke_scale: strokeScale
    };

    let rendered;
    if (repeated.has(slot.refId)) {
      // Cache the pending render as well as the parsed tree. Placement is
      // independent, but palette, stroke scale, hidden parts and labels are not.
      const key = JSON.stringify(params);
      if (!templates.has(key)) templates.set(key, renderGroup(params, ''));
      rendered = await templates.get(key);
    } else {
      rendered = await renderGroup(params, idPrefix);
    }
    if (rendered.warning) warnings.push(rendered.warning);
    let innerG = rendered.group;
    if (!innerG) {
      missing.push(slot.refId);
      return { slot, replacement: missingGroup() };
    }

    if (repeated.has(slot.refId)) {
      innerG = CORE.cloneSvgNode(innerG);
    }
    placeIds(innerG, idPrefix, holderId, !repeated.has(slot.refId));

    const wrapperAttrs = [
      ['id', holderId],
      ['data-svgcase', iconId],
      ['data-svgcase-attribution', CORE.escHtml(JSON.stringify(thirdParty.get(iconId) || []))]
    ];
    if (rendered.palette) wrapperAttrs.push(['data-svgcase-palette', rendered.palette]);
    if (effTiles > 1) wrapperAttrs.push(['data-svgcase-tiles', String(effTiles)]);
    if (hasInkscapeNs) wrapperAttrs.push(['inkscape:label', info.name]);
    if (tfStr) wrapperAttrs.push(['transform', tfStr]);
    if (opacity) wrapperAttrs.push(['opacity', opacity]);

    // Flatten double <g> cleanly: keep inner children directly inside the positioned data-svgcase group
    const replacement = {
      type: 'element',
      tag: 'g',
      attrs: wrapperAttrs,
      children: innerG.children
    };

    resolved[idx] = {
      slotId: holderId,
      id: iconId,
      name: info.name,
      edition,
      palette: rendered.palette,
      tiles: effTiles,
      fit,
      box,
      renderedBox,
      strokeScale: Number(strokeScale.toFixed(3))
    };
    return { slot, replacement };
  }));

  for (const { slot, replacement } of renderedSlots) {
    if (replacement) {
      slot.parent.children[slot.index] = replacement;
    }
  }

  collectIds(root, 'output');
  const placed = resolved.filter(Boolean);
  const usedIds = [...new Set(placed.map(row => row.id))];
  const credits = usedIds.length
    ? {
        count: usedIds.length,
        ids: usedIds,
        standard: CORE.CREDIT_STANDARD,
        compact: `${CORE.CREDIT_COMPACT} [${usedIds.join(', ')}]`,
        ...(thirdParty.size
          ? { thirdParty: usedIds.filter(id => thirdParty.has(id)).map(id => ({ id, attribution: thirdParty.get(id) })) }
          : {})
      }
    : null;

  return {
    svg: CORE.serializeSvgNode(root) + '\n',
    resolved: placed,
    missing,
    warnings,
    credits
  };
}
