/* svgcase Mineral Plate validator & token/outline helper (MIT License) */
import '../catalog-core.js';

const CORE = globalThis.SVGCASE_CORE;
const ID_RE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const HEX6_RE = /^#[0-9a-f]{6}$/i;
const FORBIDDEN_TAGS = new Set([
  'tspan', 'textpath', 'title', 'desc', 'clippath',
  'lineargradient', 'radialgradient', 'filter', 'image', 'foreignobject', 'script'
]);
const SHAPE_TAGS = new Set(['g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polygon', 'polyline', 'text']);
const COLOR_ATTRS = new Set(['fill', 'stroke', 'style', 'stop-color', 'flood-color']);
const ALLOWED_LABEL_SIZES = new Set([12, 14, 24]);
const EXPECTED_FONT_FAMILY = 'Liberation Sans, Arial, sans-serif';

export function analyzeColors(colors, mode = 'snap_tokens') {
  const list = Array.isArray(colors) ? colors : [];
  const results = [];
  for (const raw of list.slice(0, 64)) {
    const norm = String(raw || '').trim().toLowerCase();
    if (!HEX6_RE.test(norm)) {
      results.push({ input: raw, error: 'Invalid hex color; expected #rrggbb' });
      continue;
    }
    if (mode === 'tonal_outline') {
      results.push({
        input: norm,
        tonalOutline: CORE.tonalOutline(norm),
        isMineralToken: CORE.MINERAL_TOKEN_SET.has(norm)
      });
    } else {
      results.push(CORE.remapToMineralToken(norm));
    }
  }
  return { mode, count: results.length, results };
}

// Optional meta.provenance rules (keep in sync with scripts/sync_repo.py validate_provenance).
export const PROVENANCE_HANDLING = ['faithful-restoration', 'traced-adapted', 'redrawn-from-reference'];
export const LICENSED_HANDLING = ['faithful-restoration', 'traced-adapted'];
export const TRACEABLE_LICENSES = ['CC0-1.0', 'public-domain', 'CC-BY-4.0', 'CC-BY-3.0', 'CC-BY-2.5', 'CC-BY-2.0'];
const PROVENANCE_REQUIRED = ['title', 'rightsHolder', 'license', 'handling', 'figure'];
const PROVENANCE_OPTIONAL = ['doi', 'url', 'version'];
const DOI_RE = /^10\.\d{4,9}\/\S+$/;

export function validateProvenance(provenance) {
  const errors = [];
  if (!Array.isArray(provenance) || !provenance.length) {
    return { valid: false, errors: ['provenance must be a non-empty array of source records'] };
  }
  const seen = new Set();
  provenance.forEach((rec, i) => {
    const at = 'provenance[' + i + ']';
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) {
      errors.push(at + ' must be an object');
      return;
    }
    const keys = Object.keys(rec);
    for (const k of PROVENANCE_REQUIRED) if (!keys.includes(k)) errors.push(at + ' missing "' + k + '"');
    for (const k of keys) {
      if (!PROVENANCE_REQUIRED.includes(k) && !PROVENANCE_OPTIONAL.includes(k)) errors.push(at + ' has unknown key "' + k + '"');
      if (typeof rec[k] !== 'string' || !rec[k] || rec[k].trim() !== rec[k]) errors.push(at + '.' + k + ' must be a trimmed non-empty string');
    }
    if (!rec.doi && !rec.url) errors.push(at + ' needs a doi or url');
    if (rec.doi && !DOI_RE.test(rec.doi)) errors.push(at + '.doi is not a valid DOI');
    if (rec.url && !String(rec.url).startsWith('https://')) errors.push(at + '.url must use https://');
    if (rec.handling && !PROVENANCE_HANDLING.includes(rec.handling)) errors.push(at + '.handling must be one of ' + PROVENANCE_HANDLING.join(' | '));
    if (LICENSED_HANDLING.includes(rec.handling) && !TRACEABLE_LICENSES.includes(rec.license)) {
      errors.push(at + ': ' + rec.handling + ' sources must be CC0, public domain, or CC BY (got ' + JSON.stringify(rec.license) + ')');
    }
    const key = (rec.doi || rec.url) + '#' + rec.figure;
    if (seen.has(key)) errors.push(at + ' duplicates another record');
    seen.add(key);
  });
  return { valid: errors.length === 0, errors };
}

export function validateMineralPlateSvg(svgText, edition = 'auto') {
  const errors = [];
  const warnings = [];
  const tokenSuggestions = [];
  const src = String(svgText || '').trim();
  if (!src) {
    return { valid: false, errors: ['Empty SVG input'], warnings, tokenSuggestions };
  }
  if (!src.includes('<svg') || !src.includes('</svg>')) {
    return { valid: false, errors: ['Input does not appear to be a complete <svg>...</svg> document'], warnings, tokenSuggestions };
  }

  const root = CORE.parseSvgTree(src);
  if (!root || root.tag.toLowerCase() !== 'svg') {
    return { valid: false, errors: ['Failed to parse root <svg> element'], warnings, tokenSuggestions };
  }

  const vb = CORE.getAttr(root, 'viewBox');
  if (vb !== '0 0 256 256') {
    warnings.push(`Expected canonical plate viewBox="0 0 256 256", found ${JSON.stringify(vb)} (acceptable only for tiled plates or composite figures)`);
  }

  const topGs = CORE.elementChildren(root).filter(c => c.tag.toLowerCase() === 'g');
  if (topGs.length !== 1) {
    errors.push(`Expected exactly 1 root <g id="..."> wrapper inside <svg>, found ${topGs.length}`);
  }

  const styleEl = CORE.elementChildren(root).find(c => c.tag.toLowerCase() === 'style');
  const hasStyle = Boolean(styleEl);
  const detectedEdition = edition !== 'auto'
    ? edition
    : (hasStyle && /\.c1\b/.test(styleEl.children.map(c => c.raw || '').join('')) ? 'color' : (hasStyle ? 'mono' : 'color'));

  const seenIds = new Set();
  const seenNonTokens = new Set();
  let textCount = 0;

  CORE.walkElements(root, el => {
    const tag = el.tag.toLowerCase();
    if (FORBIDDEN_TAGS.has(tag)) {
      errors.push(`Forbidden element <${el.tag}> (Mineral Plate prohibits gradients, filters, clipPath, tspan, bitmaps, scripts, title/desc)`);
    }
    const tf = CORE.getAttr(el, 'transform') || '';
    if (/scale\s*\(/i.test(tf)) {
      errors.push(`Forbidden scale() transform on <${el.tag}${CORE.getAttr(el, 'id') ? '#' + CORE.getAttr(el, 'id') : ''}>`);
    }
    if (SHAPE_TAGS.has(tag)) {
      const eid = CORE.getAttr(el, 'id') || '';
      if (!eid) {
        errors.push(`Missing id attribute on <${el.tag}>`);
      } else {
        if (!ID_RE.test(eid) || eid.endsWith('-0')) {
          errors.push(`Invalid kebab-case id "${eid}" on <${el.tag}> (must be lowercase kebab-case, 1-indexed)`);
        }
        if (seenIds.has(eid)) {
          errors.push(`Duplicate id "${eid}"`);
        }
        seenIds.add(eid);
      }
    }
    if (tag === 'text') {
      textCount++;
      const ff = CORE.getAttr(el, 'font-family') || '';
      if (ff !== EXPECTED_FONT_FAMILY) {
        warnings.push(`<text id="${CORE.getAttr(el, 'id') || ''}"> font-family should be "${EXPECTED_FONT_FAMILY}", got "${ff}"`);
      }
      const fw = CORE.getAttr(el, 'font-weight') || '';
      if (fw !== '700') {
        warnings.push(`<text id="${CORE.getAttr(el, 'id') || ''}"> should use font-weight="700"`);
      }
      const fs = Number(CORE.getAttr(el, 'font-size'));
      if (!ALLOWED_LABEL_SIZES.has(fs)) {
        warnings.push(`<text id="${CORE.getAttr(el, 'id') || ''}"> font-size=${fs} is outside L2 tiers (24 / 14 / 12)`);
      }
    }

    for (const [ak, av] of el.attrs) {
      const low = ak.toLowerCase();
      if (detectedEdition === 'mono' && COLOR_ATTRS.has(low)) {
        if (!(low === 'fill' && av === 'none')) {
          errors.push(`Mono edition forbids inline ${ak}="${av}" on <${el.tag} id="${CORE.getAttr(el, 'id') || ''}">`);
        }
      }
      if (detectedEdition === 'color' && low === 'fill' && HEX6_RE.test(av)) {
        const hx = av.toLowerCase();
        if (!CORE.MINERAL_TOKEN_SET.has(hx) && !seenNonTokens.has(hx)) {
          seenNonTokens.add(hx);
          const snap = CORE.remapToMineralToken(hx);
          warnings.push(`Fill ${hx} is not a canonical Mineral token; suggested ${snap.token} (${snap.tokenName}) with tonal outline ${snap.tonalOutline}`);
          tokenSuggestions.push(snap);
        }
      }
      if (detectedEdition === 'color' && low === 'stroke' && (av.toLowerCase() === '#000000' || av.toLowerCase() === '#1a1a1a')) {
        const fillVal = (CORE.getAttr(el, 'fill') || '').toLowerCase();
        if (HEX6_RE.test(fillVal) && fillVal !== '#ffffff' && fillVal !== '#d8d8d8' && fillVal !== '#8f8f8f') {
          warnings.push(`Element #${CORE.getAttr(el, 'id') || tag} uses dark/black stroke ${av} on colored fill ${fillVal}; Mineral Plate B2 requires tonal outline ${CORE.tonalOutline(fillVal)}`);
        }
      }
    }
  });

  if (hasStyle) {
    const tagRe = /<([a-zA-Z0-9]+)\b([^>]*?)>/g;
    let tm;
    while ((tm = tagRe.exec(src)) !== null) {
      if (tm[2].includes('class="') && !/\bid="[^"]+"\s+class="[^"]+"/.test(tm[2])) {
        errors.push(`Element <${tm[1]}> must place id="..." immediately before class="..."`);
      }
    }
    const css = styleEl.children.map(c => c.raw || '').join('');
    if (detectedEdition === 'color') {
      for (const m of css.matchAll(/\.c\d+\s*\{\s*fill\s*:\s*(#[0-9a-fA-F]{6})\s*\}/g)) {
        const hx = m[1].toLowerCase();
        if (!CORE.MINERAL_TOKEN_SET.has(hx) && !seenNonTokens.has(hx)) {
          seenNonTokens.add(hx);
          const snap = CORE.remapToMineralToken(hx);
          warnings.push(`Palette fill ${hx} is not a canonical Mineral token; suggested ${snap.token} (${snap.tokenName})`);
          tokenSuggestions.push(snap);
        }
      }
    }
  }

  // Integer coordinate check on geometry attributes
  const geomRe = /\b(?:d|points|cx|cy|r|rx|ry|x|y|x1|y1|x2|y2|width|height)="([^"]+)"/g;
  let gm;
  let nonIntCount = 0;
  while ((gm = geomRe.exec(src)) !== null) {
    const nums = gm[1].match(/-?\d+\.\d+/g);
    // Decimal coordinates (up to 2 places) are accepted for plants, labware, and faithful restorations;
    // more than 2 decimal places is still reported.
    if (nums) nonIntCount += nums.filter(n => n.split('.')[1].length > 2).length;
  }
  if (nonIntCount > 0) {
    errors.push(`Found ${nonIntCount} coordinate value(s) with more than 2 decimal places; Mineral Plate requires integer coordinates (plants, labware, and faithful restorations: at most 2 decimals)`);
  }

  if (textCount > 6) {
    warnings.push(`Found ${textCount} <text> elements; DESIGN.md §9 caps labels at 3 groups per plate (short canonical notation only)`);
  }

  return {
    valid: errors.length === 0,
    edition: detectedEdition,
    elementCount: seenIds.size,
    errors,
    warnings,
    tokenSuggestions
  };
}
