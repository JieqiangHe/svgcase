/* svgcase transport-agnostic MCP Server core (MIT License)
 * Implements Model Context Protocol (2025-06-18 / 2025-03-26 / 2024-11-05) over
 * JSON-RPC 2.0 with zero external dependencies. Runs identically over:
 *   1. Remote Streamable HTTP (EdgeOne Pages Functions / Cloudflare Workers)
 *   2. Local stdio CLI (Node.js 22+, offline-ready)
 *   3. Browser/iframe fallback transport (svguest static fallback)
 */
import '../catalog-core.js';
import { hydrateFigureSvg } from './hydrate.mjs';
import { analyzeColors, validateMineralPlateSvg } from './validate.mjs';

const CORE = globalThis.SVGCASE_CORE;
const SUPPORTED_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const DEFAULT_PROTOCOL_VERSION = '2025-06-18';
const ID_RE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const HEX6_RE = /^#[0-9a-f]{6}$/i;

const SERVER_INSTRUCTIONS = [
  'svgcase is a scientific illustration vector library of 546+ editable Mineral Plate elements (plants, anatomy, cells, organelles, nucleic acids, proteins, molecules, labware, omics charts).',
  'Workflow for multi-element scientific figures (pathways, mechanisms, schematics):',
  '1. Call batch_search_icons (preferred for 2+ concepts) or search_icons first to find matching elements, their true bbox/aspect, palettes, and tileability. Because catalog metadata is English-only, always translate Chinese or other non-English biological concepts into concise standard English scientific terms (e.g. 凯氏带 -> "casparian strip", 盐碱土 -> "saline soil") so newly added icons match immediately without relying on the Chinese alias dictionary.',
  '2. Optionally call get_icon_details when you need part #ids for custom recoloring or port/relation info.',
  '3. In your composed <svg>, place matched icons via lightweight <g data-svgcase-ref="<id>" data-box="x y w h" data-edition="color|mono" data-palette="<palette-id>" data-fit="bbox|canvas" data-tiles="1..4" data-flip="x|y|xy" data-rotate="deg" data-overrides=\'{"part-id":"#hex"}\' /> placeholders instead of copying raw path coordinates.',
  '4. Hydrate the figure with hydrate_figure_svg (in svguest SVG Chat, the editor hydrates placeholders locally automatically).',
  '5. For custom objects not in svgcase, draw them using Mineral Plate tokens (flat fills, tonal outlines, no gradients/shadows); call list_catalog_overview(section="mineral_tokens") or validate_mineral_plate_svg(mode="tonal_outline") if needed.',
  '6. Use render_icon_svg only when you need raw SVG markup of a single element.'
].join('\n');

const PORT_FAMILIES_SPEC = {
  'genomic-track': {
    description: 'Linear gene/transcript modules sharing one horizontal backbone axis; use data-fit="canvas" to snap adjacent modules seamlessly.',
    axisY: 128,
    exonY: [104, 152],
    gridPx: 4
  },
  'lipid-bilayer': {
    description: 'Phospholipid bilayer and transmembrane proteins/channels aligned to the same vertical membrane span.',
    membraneY: [104, 152],
    extracellularSide: 'up',
    cytosolicSide: 'down'
  },
  'soil-strip': {
    description: 'Seamlessly horizontally tileable pedology strips (1x-4x via tiles parameter, step 216 px).',
    axis: 'x',
    step: 216,
    span: [20, 236],
    surfaceY: 84,
    crustSeamY: 94,
    baseY: 216
  },
  'plant-strip': {
    description: 'Seamlessly horizontally tileable abiotic-stress / field-row plant strips docking onto shared ground horizon.',
    axis: 'x',
    step: 216,
    span: [20, 236],
    surfaceY: 174,
    rimY: 179,
    baseY: 236
  },
  'anchor-mark': {
    description: 'Attachable PTM/covalent marks, tags, and handheld tools declaring exact relations.anchorPort coordinates.'
  }
};

export const TOOL_DEFINITIONS = [
  {
    name: 'search_icons',
    title: 'Search svgcase Icons',
    description: 'Search 546+ scientific SVG elements using standard English biology terms (preferred — translate Chinese/non-English terms into English first so newly added icons always match), icon IDs, aliases, #part IDs (prefix with #), category, kind, or tileability. Returns compact metadata including bbox, aspect ratio, palettes, and matched parts (no raw SVG paths).',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Concise standard English biology query (translate Chinese/non-English user terms to English first, e.g. "chloroplast", "saline soil", "casparian strip", "#thylakoid", "CRISPR Cas9"; Chinese fallback also supported). Omit to browse by filter.'
        },
        category: {
          type: 'string',
          enum: CORE.CATEGORY_ORDER,
          description: 'Filter to one of the 8 canonical categories.'
        },
        kind: {
          type: 'string',
          enum: ['base', 'complex', 'variant'],
          description: 'Filter by element complexity kind.'
        },
        tileable_only: {
          type: 'boolean',
          description: 'If true, return only seamlessly tileable strip icons (soil-*, plant-*, etc.).'
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 25,
          default: 10,
          description: 'Maximum results to return (default 10, max 25).'
        },
        offset: {
          type: 'integer',
          minimum: 0,
          default: 0,
          description: 'Pagination offset.'
        }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: 'batch_search_icons',
    title: 'Batch Search svgcase Icons',
    description: 'Search multiple biological concepts in a single round-trip (up to 15 queries at once). Always translate Chinese or other non-English concepts into concise standard English scientific terms first so newly added catalog icons match immediately.',
    inputSchema: {
      type: 'object',
      properties: {
        queries: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: 15,
          description: 'List of concise standard English scientific entity/concept queries (translate non-English terms first, e.g. ["chloroplast", "saline soil", "proton pump", "vacuole"]).'
        },
        limit_per_query: {
          type: 'integer',
          minimum: 1,
          maximum: 8,
          default: 3,
          description: 'Max candidates returned per query (default 3, max 8).'
        },
        category: {
          type: 'string',
          enum: CORE.CATEGORY_ORDER,
          description: 'Optional category filter applied to all queries.'
        }
      },
      required: ['queries'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: 'get_icon_details',
    title: 'Get Icon Metadata, Parts & Palettes',
    description: 'Inspect detailed metadata for 1 to 8 svgcase icons: full part #id map (for per-part recoloring overrides), all palettes with fills & rationale, biology & scope descriptions, relations/anchorPort, tiling, and bbox. Returns fuzzy suggestions if an ID is not found.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: 8,
          description: 'List of svgcase icon IDs to inspect (e.g. ["chloroplast", "soil-saline"]).'
        }
      },
      required: ['ids'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: 'render_icon_svg',
    title: 'Render Custom svgcase SVG',
    description: 'Deterministically render a single svgcase icon as standalone SVG or embeddable <g> fragment in Mono or Color edition, with palette selection, per-part #id hex overrides (auto-computing Mineral Plate B2 tonal outlines), 1x-4x seamless tiling, and collision-free inline CSS flattening.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description: 'Canonical svgcase icon ID (e.g. "chloroplast").'
        },
        edition: {
          type: 'string',
          enum: ['color', 'mono'],
          default: 'color',
          description: 'Color edition (default) or Mineral Plate Mono grayscale source.'
        },
        palette: {
          type: 'string',
          description: 'Optional palette ID from get_icon_details (defaults to palettes[0] for color edition).'
        },
        overrides: {
          type: 'object',
          additionalProperties: { type: 'string' },
          description: 'Optional map of SVG part #id -> #rrggbb hex fill/stroke override; tonal outlines are computed automatically.'
        },
        tiles: {
          type: 'integer',
          minimum: 1,
          maximum: 4,
          default: 1,
          description: 'Seamless repeat count (1..4) for tileable icons declaring meta.tiling.'
        },
        css_mode: {
          type: 'string',
          enum: ['inline', 'classes'],
          default: 'inline',
          description: '"inline" (default) flattens <style> classes into element attributes so multiple icons never collide; "classes" keeps the canonical <style> block.'
        },
        id_prefix: {
          type: 'string',
          description: 'Optional prefix prepended to every internal #id (e.g. "fig1_") to prevent duplicate IDs.'
        },
        strip_outer_svg: {
          type: 'boolean',
          default: false,
          description: 'If true, returns only the root <g> fragment without the outer <svg> wrapper.'
        },
        include_attribution: {
          type: 'boolean',
          default: true,
          description: 'Include CC BY 4.0 attribution metadata in the response.'
        }
      },
      required: ['id'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: 'hydrate_figure_svg',
    title: 'Hydrate Composite Figure SVG',
    description: 'Deterministically assemble a composite scientific figure SVG by replacing all <g data-svgcase-ref="<id>" data-box="x y w h" .../> placeholders with collision-free inline-styled svgcase vector groups, exact bbox/canvas port fitting, optical publication stroke-width guard, data-svgcase provenance tags, and CC BY 4.0 credit list.',
    inputSchema: {
      type: 'object',
      properties: {
        svg: {
          type: 'string',
          description: 'Composite <svg>...</svg> containing one or more <g data-svgcase-ref="..." data-box="x y w h" .../> placeholders.'
        },
        default_edition: {
          type: 'string',
          enum: ['color', 'mono'],
          default: 'color',
          description: 'Default edition when a placeholder omits data-edition.'
        },
        stroke_mode: {
          type: 'string',
          enum: ['optical', 'proportional'],
          default: 'optical',
          description: '"optical" (default) guards ink strokes to publication-safe 0.38-1.15 pt when host SVG has physical mm/cm/in/pt dimensions; "proportional" scales strokes linearly.'
        }
      },
      required: ['svg'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: 'list_catalog_overview',
    title: 'Browse Catalog Categories, Ports & Tokens',
    description: 'Inspect catalog categories & counts, all tileable strips, composable port families (genomic tracks, lipid bilayers, soil/plant strips, anchor marks), or the normative 9x4 Mineral Plate color token table.',
    inputSchema: {
      type: 'object',
      properties: {
        section: {
          type: 'string',
          enum: ['categories', 'tileable', 'port_families', 'mineral_tokens', 'stats'],
          default: 'categories',
          description: 'Overview section to return.'
        }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: 'validate_mineral_plate_svg',
    title: 'Validate Mineral Plate SVG & Compute Tonal Outlines',
    description: 'Validate a custom-drawn SVG against Mineral Plate design rules (XML, forbidden tags, integer coordinates, kebab-case IDs, label tiers, Mineral token audit) OR compute exact B2 tonal outline hexes / A2 Mineral token snaps for arbitrary colors.',
    inputSchema: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['validate', 'tonal_outline', 'snap_tokens'],
          default: 'validate',
          description: '"validate" checks an SVG document; "tonal_outline" computes B2 stroke hexes for given fill colors; "snap_tokens" remaps arbitrary hex colors to nearest T1 Mineral tokens.'
        },
        svg: {
          type: 'string',
          description: 'SVG markup to validate (required when mode="validate").'
        },
        edition: {
          type: 'string',
          enum: ['auto', 'mono', 'color'],
          default: 'auto',
          description: 'Edition rules to apply during validation.'
        },
        colors: {
          type: 'array',
          items: { type: 'string' },
          description: 'Hex colors like ["#c1dcc9", "#f97316"] (required when mode="tonal_outline" or "snap_tokens").'
        }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  }
];

export const STATIC_RESOURCES = [
  {
    uri: 'svgcase://guide/mineral-plate-prompt',
    name: 'mineral-plate-prompt',
    title: 'Mineral Plate Condensed Drawing Prompt',
    description: 'Condensed system-prompt specification for drawing custom scientific elements in Mineral Plate style so they harmonize with svgcase icons.',
    mimeType: 'text/markdown'
  },
  {
    uri: 'svgcase://guide/mineral-plate-design',
    name: 'mineral-plate-design',
    title: 'Mineral Plate Normative Design Specification (DESIGN.md)',
    description: 'Full normative visual language for svgcase: canvas fill, 4-tone mono, 9x4 Mineral tokens, B2 tonal outlines, detail density, ports, and scientific benchmarks.',
    mimeType: 'text/markdown'
  },
  {
    uri: 'svgcase://catalog/tokens',
    name: 'mineral-tokens',
    title: 'Mineral Plate T1 Herbarium Tokens & Role Mapping',
    description: 'Machine-readable JSON of the 9x4 Mineral Plate color tokens, biological role mapping, and B2 tonal outline formula.',
    mimeType: 'application/json'
  },
  {
    uri: 'svgcase://catalog/categories',
    name: 'catalog-categories',
    title: 'svgcase Categories & Statistics',
    description: 'JSON summary of the 8 canonical categories, element counts, tileable strips, and port families.',
    mimeType: 'application/json'
  }
];

export const RESOURCE_TEMPLATES = [
  {
    uriTemplate: 'svgcase://icon/{id}/meta',
    name: 'icon-metadata',
    title: 'svgcase Icon Metadata JSON',
    description: 'Per-icon metadata including biology, parts map, palettes, relations, and tiling.',
    mimeType: 'application/json'
  },
  {
    uriTemplate: 'svgcase://icon/{id}/mono.svg',
    name: 'icon-mono-svg',
    title: 'svgcase Mono SVG Source',
    description: 'Canonical Mineral Plate Mono 4-tone grayscale SVG.',
    mimeType: 'image/svg+xml'
  },
  {
    uriTemplate: 'svgcase://icon/{id}/color.svg',
    name: 'icon-color-svg',
    title: 'svgcase Color SVG Edition',
    description: 'Publication-colored Mineral Plate SVG (palettes[0]) with tonal outlines.',
    mimeType: 'image/svg+xml'
  }
];

export const PROMPT_DEFINITIONS = [
  {
    name: 'compose_scientific_figure',
    title: 'Compose Scientific Figure Using svgcase',
    description: 'Workflow prompt for composing a publication-grade scientific figure using svgcase placeholders + deterministic hydration.',
    arguments: [
      { name: 'topic', description: 'Biological mechanism, pathway, or experimental workflow to illustrate.', required: true },
      { name: 'edition', description: 'Visual edition: "color" (default) or "mono".', required: false },
      { name: 'layout', description: 'Target figure width: "single-column" (85mm) or "double-column" (180mm).', required: false }
    ]
  },
  {
    name: 'draw_mineral_plate_element',
    title: 'Draw New Mineral Plate Element',
    description: 'Author a new standalone 256x256 svgcase-compliant element following DESIGN.md.',
    arguments: [
      { name: 'entity', description: 'Biological object, organelle, molecule, or instrument to draw.', required: true },
      { name: 'edition', description: '"mono" (canonical source) or "color".', required: false }
    ]
  },
  {
    name: 'recolor_icon_for_journal',
    title: 'Recolor svgcase Icon with Mineral Tokens',
    description: 'Inspect an existing svgcase icon parts list and produce a Mineral-token-compliant color override.',
    arguments: [
      { name: 'icon_id', description: 'Target svgcase icon ID (e.g. "chloroplast").', required: true },
      { name: 'journal_theme', description: 'Desired visual mood or contrast emphasis (e.g. "muted green monochrome", "high-contrast stress highlight").', required: false }
    ]
  }
];

function toolResult(payload, isError = false) {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    structuredContent: payload,
    ...(isError ? { isError: true } : {})
  };
}

function rpcOk(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function rpcErr(id, code, message, data) {
  const err = { code, message };
  if (data !== undefined) err.data = data;
  return { jsonrpc: '2.0', id: id ?? null, error: err };
}

const DEFAULT_INDEX_TTL_MS = 10 * 60 * 1000;

export function createSvgcaseMcpServer(loader, options = {}) {
  const indexTtlMs = options && typeof options.indexTtlMs === 'number'
    ? options.indexTtlMs
    : DEFAULT_INDEX_TTL_MS;
  let catalogPromise = null;
  let catalogLoadedAt = 0;
  let searchPromise = null;
  let searchLoadedAt = 0;

  async function ensureCatalogIndex() {
    const now = Date.now();
    if (catalogPromise && indexTtlMs > 0 && catalogLoadedAt > 0 && (now - catalogLoadedAt) >= indexTtlMs) {
      catalogPromise = null;
      searchPromise = null;
    }
    if (!catalogPromise) {
      catalogLoadedAt = now;
      catalogPromise = (async () => {
        const mcpIndex = await loader.getMcpIndex();
        let manifest;
        if (mcpIndex && Array.isArray(mcpIndex.icons) && mcpIndex.icons.length) {
          manifest = mcpIndex.icons.map(ic => ({
            id: ic.id,
            name: ic.name,
            kind: ic.kind,
            categories: [ic.category],
            aliases: ic.aliases || [],
            ...(ic.tiling ? { tiling: ic.tiling } : {})
          }));
        } else {
          manifest = (await loader.getManifest()) || [];
        }
        const mcpById = new Map();
        for (const entry of (mcpIndex && mcpIndex.icons) || []) {
          mcpById.set(entry.id, entry);
        }
        const manifestById = new Map();
        for (const item of manifest) {
          manifestById.set(item.id, item);
        }
        return {
          version: (mcpIndex && mcpIndex.version) || CORE.VERSION,
          manifest,
          manifestById,
          mcpIndex: mcpIndex || { version: CORE.VERSION, count: manifest.length, icons: [] },
          mcpById
        };
      })().catch(err => {
        catalogPromise = null;
        catalogLoadedAt = 0;
        throw err;
      });
    }
    return catalogPromise;
  }

  async function ensureIndex() {
    const now = Date.now();
    if (searchPromise && indexTtlMs > 0 && searchLoadedAt > 0 && (now - searchLoadedAt) >= indexTtlMs) {
      catalogPromise = null;
      searchPromise = null;
    }
    if (!searchPromise) {
      searchLoadedAt = now;
      searchPromise = (async () => {
        const [cat, searchIndex] = await Promise.all([
          ensureCatalogIndex(),
          loader.getSearchIndex()
        ]);
        const searchDocs = CORE.buildSearchDocs(cat.manifest, searchIndex || {}, { lazy: true });
        return {
          ...cat,
          searchIndex: searchIndex || {},
          searchDocs
        };
      })().catch(err => {
        searchPromise = null;
        searchLoadedAt = 0;
        throw err;
      });
    }
    return searchPromise;
  }

  function dockHintFor(mcp, item) {
    const pf = mcp && mcp.portFamily;
    const id = item.id || '';
    if (pf === 'soil-strip') {
      return 'soil horizon sits at top ~15-25% of box (tiled width ≈ (256+(tiles-1)*216)/256 * boxHeight); draw soil first and overlap plant root zone directly INTO the soil body so stem/rosette sits flush on the ground surface';
    }
    if (pf === 'plant-strip') {
      return 'includes built-in ground horizon at bottom ~25%; dock flush onto soil-strip or use standalone';
    }
    if (pf === 'lipid-bilayer') {
      return id.includes('membrane')
        ? 'horizontal lipid bilayer spanning y=41%..59% of 256-canvas (rendered width = (256+(tiles-1)*216)/256 * boxHeight); draw BEFORE transmembrane proteins using matching y/height and data-fit="canvas"'
        : 'transmembrane protein spanning y=41%..59% of 256-canvas; draw AFTER membrane-bilayer with identical y/height, x inside the bilayer span, and data-fit="canvas"';
    }
    if (pf === 'genomic-track') {
      return 'DNA backbone locked at y=50% of 256-canvas; use data-fit="canvas" with identical y/height and horizontal pitch = 0.8125 * boxWidth';
    }
    if (pf === 'anchor-mark') {
      return 'attachable mark pin; dock stem tip directly onto target site';
    }
    if (item.categories && item.categories[0] === 'plants-crops' && /(bolting|rosette|seedling|plant|shoot|crop|root)/.test(id) && !/(seed-|floral-|leaf-|fruit|kernel|ear|pod|berry|cross-section)/.test(id)) {
      return 'whole plant with stem/rosette base at ~78% down box and roots in bottom ~22%; align stem base flush with soil top horizon so roots extend DOWN INTO soil';
    }
    return '';
  }

  function compactSearchHit(idxState, item, matchInfo) {
    const mcp = idxState.mcpById.get(item.id);
    const out = {
      id: item.id,
      name: item.name,
      category: item.categories[0],
      kind: item.kind,
      bbox: mcp ? mcp.bbox : [18, 18, 238, 238],
      aspect: mcp ? mcp.aspect : 1,
      tileable: Boolean(item.tiling),
      palettes: mcp ? mcp.palettes : [],
      summary: mcp ? mcp.summary : ''
    };
    if (item.tiling) out.tiling = item.tiling;
    if (mcp && mcp.portFamily) out.portFamily = mcp.portFamily;
    if (mcp && Array.isArray(mcp.texts) && mcp.texts.length) out.texts = mcp.texts;
    const dock = dockHintFor(mcp, item);
    if (dock) out.dock = dock;
    if (matchInfo) {
      out.score = matchInfo.score;
      out.match_source = matchInfo.badgeSource;
      if (matchInfo.matchedParts && matchInfo.matchedParts.length) {
        out.matched_parts = matchInfo.matchedParts.slice(0, 6);
      }
    }
    return out;
  }

  function extractZhBioHits(raw) {
    const low = String(raw || '').toLowerCase();
    const hits = [];
    const seen = new Set();
    let i = 0;
    while (i < low.length) {
      let found = null;
      for (const k of CORE.ZH_KEYS) {
        if (low.startsWith(k, i)) { found = k; break; }
      }
      if (found) {
        if (!seen.has(found)) {
          seen.add(found);
          hits.push(found);
        }
        i += found.length;
      } else {
        i += 1;
      }
    }
    return hits;
  }

  async function runSearch(args = {}) {
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    const idxState = query ? await ensureIndex() : await ensureCatalogIndex();
    const category = args.category && CORE.CATEGORY_ORDER.includes(args.category) ? args.category : 'all';
    const kind = args.kind || null;
    const tileableOnly = Boolean(args.tileable_only);
    const limit = Math.max(1, Math.min(25, Number(args.limit) || 10));
    const offset = Math.max(0, Number(args.offset) || 0);

    let { items, matchById } = query
      ? CORE.filterSearchItems(idxState.manifest, idxState.searchDocs, query, category)
      : { items: idxState.manifest.filter(it => category === 'all' || it.categories.includes(category)), matchById: new Map() };

    if (query && !items.length && /[\u3400-\u9fff]/.test(query)) {
      const zhHits = extractZhBioHits(query);
      if (zhHits.length) {
        const cleaned = CORE.filterSearchItems(idxState.manifest, idxState.searchDocs, zhHits.join(' '), category);
        if (cleaned.items.length) {
          items = cleaned.items;
          matchById = cleaned.matchById;
        } else if (zhHits.length > 1) {
          const mergedItems = new Map();
          const mergedMatch = new Map();
          for (const zhTerm of zhHits.slice(0, 6)) {
            const sub = CORE.filterSearchItems(idxState.manifest, idxState.searchDocs, zhTerm, category);
            for (const it of sub.items.slice(0, 6)) {
              const mi = sub.matchById.get(it.id);
              const prev = mergedMatch.get(it.id);
              if (!prev || (mi && mi.score > prev.score)) {
                mergedItems.set(it.id, it);
                if (mi) mergedMatch.set(it.id, mi);
              }
            }
          }
          items = Array.from(mergedItems.values()).sort((a, b) => {
            const sa = mergedMatch.get(a.id)?.score || 0;
            const sb = mergedMatch.get(b.id)?.score || 0;
            return sb - sa;
          });
          matchById = mergedMatch;
        }
      }
    }

    const filtered = items.filter(it => {
      if (kind && it.kind !== kind) return false;
      if (tileableOnly && !it.tiling) return false;
      return true;
    });
    const page = filtered.slice(offset, offset + limit).map(it => compactSearchHit(idxState, it, matchById.get(it.id)));

    const expanded = query
      ? Array.from(new Set(CORE.parseSearchQuery(query).flatMap(g => g.variants))).slice(0, 12)
      : [];

    return {
      total: filtered.length,
      returned: page.length,
      offset,
      ...(query ? { query, query_expanded: expanded } : {}),
      results: page
    };
  }

  async function runBatchSearch(args = {}) {
    const queries = Array.isArray(args.queries)
      ? args.queries.map(q => String(q || '').trim()).filter(Boolean).slice(0, 15)
      : [];
    if (!queries.length) {
      throw new Error('queries must be a non-empty array of search strings');
    }
    const limitPer = Math.max(1, Math.min(8, Number(args.limit_per_query) || 3));
    const category = args.category;
    const out = {};
    for (const q of queries) {
      const res = await runSearch({ query: q, category, limit: limitPer, offset: 0 });
      out[q] = {
        total: res.total,
        hits: res.results
      };
    }
    return { count: queries.length, results_by_query: out };
  }

  async function runGetDetails(args = {}) {
    const idxState = await ensureCatalogIndex();
    const rawIds = Array.isArray(args.ids) ? args.ids : (typeof args.id === 'string' ? [args.id] : []);
    const ids = rawIds.map(s => String(s || '').trim()).filter(Boolean).slice(0, 8);
    if (!ids.length) {
      throw new Error('ids must be a non-empty array of icon IDs');
    }
    const icons = [];
    const not_found = [];
    for (const id of ids) {
      if (!idxState.manifestById.has(id)) {
        const fuzzy = await runSearch({ query: id.replace(/-/g, ' '), limit: 3 });
        not_found.push({
          id,
          did_you_mean: fuzzy.results.map(r => ({ id: r.id, name: r.name, score: r.score }))
        });
        continue;
      }
      const meta = await loader.getMeta(id);
      const mcp = idxState.mcpById.get(id);
      if (!meta) {
        not_found.push({ id, did_you_mean: [] });
        continue;
      }
      const item = idxState.manifestById.get(id) || { id: meta.id, categories: meta.categories };
      const dock = dockHintFor(mcp, item);
      icons.push({
        id: meta.id,
        name: meta.name,
        kind: meta.kind,
        category: meta.categories[0],
        aliases: meta.aliases,
        bbox: mcp ? mcp.bbox : [18, 18, 238, 238],
        aspect: mcp ? mcp.aspect : 1,
        ...(mcp && mcp.portFamily ? { portFamily: mcp.portFamily } : {}),
        ...(mcp && Array.isArray(mcp.texts) && mcp.texts.length ? { texts: mcp.texts } : {}),
        ...(dock ? { dock } : {}),
        ...(meta.tiling ? { tiling: meta.tiling } : {}),
        biology: meta.description.biology,
        scope: meta.description.scope,
        parts: meta.description.parts,
        palettes: meta.palettes,
        ...(meta.relations ? { relations: meta.relations } : {})
      });
    }
    return { icons, ...(not_found.length ? { not_found } : {}) };
  }

  async function runRenderIcon(args = {}) {
    const idxState = await ensureCatalogIndex();
    const id = String(args.id || '').trim();
    if (!id || !ID_RE.test(id) || !idxState.manifestById.has(id)) {
      const fuzzy = id ? await runSearch({ query: id.replace(/-/g, ' '), limit: 3 }) : { results: [] };
      const err = new Error(`Icon "${id}" not found`);
      err.didYouMean = fuzzy.results.map(r => r.id);
      throw err;
    }

    const edition = args.edition === 'mono' || args.edition === 'gray' ? 'mono' : 'color';
    const cssMode = args.css_mode === 'classes' ? 'classes' : 'inline';
    const stripOuterSvg = Boolean(args.strip_outer_svg);
    const includeAttribution = args.include_attribution !== false;
    const idPrefix = typeof args.id_prefix === 'string' && args.id_prefix ? args.id_prefix.replace(/[^a-zA-Z0-9_-]/g, '') : '';
    const strokeScale = typeof args.stroke_scale === 'number' && isFinite(args.stroke_scale) && args.stroke_scale > 0
      ? args.stroke_scale
      : 1;

    const [graySvg, meta] = await Promise.all([
      loader.getGraySvg(id),
      loader.getMeta(id)
    ]);
    if (!graySvg || !meta) {
      throw new Error(`Failed to load assets for icon "${id}"`);
    }

    const mcp = idxState.mcpById.get(id);
    const reqTiles = Math.max(1, Math.min(4, Number(args.tiles) || 1));
    const tiles = meta.tiling ? reqTiles : 1;

    let svg = graySvg;
    let usedPalette = 'gray';
    const overrides = args.overrides && typeof args.overrides === 'object' && !Array.isArray(args.overrides)
      ? args.overrides
      : null;

    if (edition === 'color' || overrides) {
      let basePal = null;
      if (edition === 'color') {
        if (args.palette) {
          basePal = meta.palettes.find(p => p.id === args.palette) || null;
          if (!basePal) {
            throw new Error(`Unknown palette "${args.palette}" for "${id}". Available: ${meta.palettes.map(p => p.id).join(', ')}`);
          }
        } else {
          basePal = meta.palettes[0];
        }
        usedPalette = basePal.id;
      }

      const mergedFills = Object.assign({}, basePal ? basePal.fills : {});
      if (overrides) {
        for (const [partId, hexVal] of Object.entries(overrides)) {
          const hx = String(hexVal || '').trim().toLowerCase();
          if (!HEX6_RE.test(hx)) {
            throw new Error(`Invalid hex override for #${partId}: "${hexVal}" (expected #rrggbb)`);
          }
          mergedFills[partId] = hx;
        }
        if (edition === 'mono') usedPalette = 'custom';
      }

      if (!overrides && edition === 'color' && basePal.id === meta.palettes[0].id && typeof loader.getColorSvg === 'function') {
        svg = (await loader.getColorSvg(id)) || CORE.applyPaletteToSvg(graySvg, mergedFills);
      } else {
        svg = CORE.applyPaletteToSvg(graySvg, mergedFills);
      }
    }

    if (tiles > 1 && meta.tiling) {
      svg = CORE.composeTiledSvg(svg, meta.tiling, tiles);
    }

    const isY = meta.tiling && meta.tiling.axis === 'y';
    const totalW = meta.tiling && tiles > 1 && !isY ? 256 + (tiles - 1) * meta.tiling.step : 256;
    const totalH = meta.tiling && tiles > 1 && isY ? 256 + (tiles - 1) * meta.tiling.step : 256;

    if (cssMode === 'inline') {
      svg = CORE.flattenSvgClassesToInline(svg, {
        idPrefix,
        stripOuterSvg,
        strokeScale,
        dataAttrs: {
          'data-svgcase': id,
          'data-svgcase-palette': usedPalette,
          ...(tiles > 1 ? { 'data-svgcase-tiles': String(tiles) } : {})
        }
      });
    } else if (idPrefix) {
      const root = CORE.parseSvgTree(svg);
      if (root) {
        CORE.walkElements(root, el => {
          const eid = CORE.getAttr(el, 'id');
          if (eid) CORE.setAttr(el, 'id', idPrefix + eid);
        });
        svg = CORE.serializeSvgNode(root) + '\n';
      }
    }

    const baseBox = mcp ? mcp.bbox : [18, 18, 238, 238];
    const effBbox = meta.tiling && tiles > 1
      ? [
          baseBox[0],
          baseBox[1],
          isY ? baseBox[2] : baseBox[2] + (tiles - 1) * meta.tiling.step,
          isY ? baseBox[3] + (tiles - 1) * meta.tiling.step : baseBox[3]
        ]
      : baseBox;

    return {
      id,
      name: meta.name,
      edition,
      palette: usedPalette,
      tiles,
      css_mode: cssMode,
      viewBox: `0 0 ${totalW} ${totalH}`,
      bbox: effBbox,
      ...(mcp && mcp.portFamily ? { portFamily: mcp.portFamily } : {}),
      ...(meta.tiling ? { tiling: meta.tiling } : {}),
      svg,
      ...(includeAttribution ? { credit: CORE.CREDIT_STANDARD } : {})
    };
  }

  async function runHydrateFigure(args = {}) {
    const idxState = await ensureCatalogIndex();
    const svgText = String(args.svg || '');
    if (!svgText.trim()) {
      throw new Error('svg must be a non-empty <svg>...</svg> string');
    }
    if (svgText.length > 512000) {
      throw new Error('svg payload exceeds 512 KB limit');
    }
    const provider = {
      async getIndexEntry(id) {
        return idxState.mcpById.get(id) || null;
      },
      async searchFallback(q) {
        const res = await runSearch({ query: q.replace(/-/g, ' '), limit: 1 });
        return res.results[0] || null;
      },
      async renderIcon(params) {
        return runRenderIcon(params);
      }
    };
    return hydrateFigureSvg(svgText, provider, {
      defaultEdition: args.default_edition || 'color',
      strokeMode: args.stroke_mode || 'optical'
    });
  }

  async function runListOverview(args = {}) {
    const section = args.section || 'categories';
    if (section === 'mineral_tokens') {
      const tokensWithOutlines = {};
      for (const [family, hexes] of Object.entries(CORE.MINERAL_TOKENS)) {
        tokensWithOutlines[family] = hexes.map((hex, i) => ({
          name: `${family}-${i + 1}`,
          tone: i + 1,
          fill: hex,
          tonalOutline: CORE.tonalOutline(hex)
        }));
      }
      return {
        section,
        paletteName: 'T1 Herbarium',
        neutralOutline: CORE.NEUTRAL_OUTLINE,
        outlineFormula: 'same hue, s = min(1, s*1.1 + 0.05), l = clamp(l*0.42, 0.10, 0.36)',
        tokens: tokensWithOutlines,
        roleFamilies: CORE.ROLE_FAMILIES
      };
    }
    const idxState = await ensureCatalogIndex();
    if (section === 'tileable') {
      const items = idxState.mcpIndex.icons
        .filter(ic => ic.tiling)
        .map(ic => ({
          id: ic.id,
          name: ic.name,
          category: ic.category,
          portFamily: ic.portFamily || 'tileable',
          tiling: ic.tiling,
          bbox: ic.bbox
        }));
      return { section, count: items.length, tileable: items };
    }
    if (section === 'port_families') {
      const counts = {};
      const examples = {};
      for (const ic of idxState.mcpIndex.icons) {
        if (!ic.portFamily) continue;
        counts[ic.portFamily] = (counts[ic.portFamily] || 0) + 1;
        if (!examples[ic.portFamily]) examples[ic.portFamily] = [];
        if (examples[ic.portFamily].length < 8) examples[ic.portFamily].push(ic.id);
      }
      return {
        section,
        families: Object.fromEntries(
          Object.entries(PORT_FAMILIES_SPEC).map(([k, spec]) => [
            k,
            { ...spec, count: counts[k] || 0, examples: examples[k] || [] }
          ])
        )
      };
    }
    if (section === 'stats') {
      const byKind = {};
      let tileableCount = 0;
      let anchorCount = 0;
      for (const ic of idxState.mcpIndex.icons) {
        byKind[ic.kind] = (byKind[ic.kind] || 0) + 1;
        if (ic.tiling) tileableCount++;
        if (ic.relations && ic.relations.anchorPort) anchorCount++;
      }
      return {
        section,
        version: idxState.version,
        totalIcons: idxState.manifest.length,
        categoriesCount: CORE.CATEGORY_ORDER.length,
        byKind,
        tileableCount,
        anchorPortCount: anchorCount,
        license: { assets: 'CC BY 4.0', code: 'MIT' },
        credit: CORE.CREDIT_STANDARD
      };
    }
    // default: categories
    const cats = CORE.CATEGORY_ORDER.map(slug => {
      const list = idxState.mcpIndex.icons.filter(ic => ic.category === slug);
      return {
        slug,
        label: CORE.CATEGORY_LABELS[slug],
        count: list.length,
        examples: list.slice(0, 6).map(ic => ic.id)
      };
    });
    return {
      section: 'categories',
      version: idxState.version,
      totalIcons: idxState.manifest.length,
      categories: cats
    };
  }

  async function runValidate(args = {}) {
    const mode = args.mode || 'validate';
    if (mode === 'tonal_outline' || mode === 'snap_tokens') {
      if (!Array.isArray(args.colors) || !args.colors.length) {
        throw new Error(`colors array is required when mode="${mode}"`);
      }
      return analyzeColors(args.colors, mode);
    }
    if (typeof args.svg !== 'string' || !args.svg.trim()) {
      throw new Error('svg string is required when mode="validate"');
    }
    return validateMineralPlateSvg(args.svg, args.edition || 'auto');
  }

  async function callTool(name, args = {}) {
    try {
      switch (name) {
        case 'search_icons':
          return toolResult(await runSearch(args));
        case 'batch_search_icons':
          return toolResult(await runBatchSearch(args));
        case 'get_icon_details':
          return toolResult(await runGetDetails(args));
        case 'render_icon_svg':
          return toolResult(await runRenderIcon(args));
        case 'hydrate_figure_svg':
          return toolResult(await runHydrateFigure(args));
        case 'list_catalog_overview':
          return toolResult(await runListOverview(args));
        case 'validate_mineral_plate_svg':
          return toolResult(await runValidate(args));
        default:
          return toolResult({ error: `Unknown tool: ${name}` }, true);
      }
    } catch (err) {
      const payload = { error: err.message || String(err) };
      if (err.didYouMean && err.didYouMean.length) payload.did_you_mean = err.didYouMean;
      return toolResult(payload, true);
    }
  }

  async function readResource(uri) {
    const u = String(uri || '').trim();
    if (u === 'svgcase://guide/mineral-plate-prompt') {
      const text = await loader.getDoc('PROMPT.md');
      if (!text) throw Object.assign(new Error(`Resource unavailable: ${u}`), { code: -32002 });
      return { contents: [{ uri: u, mimeType: 'text/markdown', text }] };
    }
    if (u === 'svgcase://guide/mineral-plate-design') {
      const text = await loader.getDoc('DESIGN.md');
      if (!text) throw Object.assign(new Error(`Resource unavailable: ${u}`), { code: -32002 });
      return { contents: [{ uri: u, mimeType: 'text/markdown', text }] };
    }
    if (u === 'svgcase://catalog/tokens') {
      const data = await runListOverview({ section: 'mineral_tokens' });
      return { contents: [{ uri: u, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }] };
    }
    if (u === 'svgcase://catalog/categories') {
      const data = await runListOverview({ section: 'categories' });
      return { contents: [{ uri: u, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }] };
    }
    const iconMatch = /^svgcase:\/\/icon\/([a-z][a-z0-9-]*)\/(meta|mono\.svg|color\.svg)$/.exec(u);
    if (iconMatch) {
      const [, id, kind] = iconMatch;
      if (kind === 'meta') {
        const meta = await loader.getMeta(id);
        if (!meta) throw Object.assign(new Error(`Icon not found: ${id}`), { code: -32002 });
        return { contents: [{ uri: u, mimeType: 'application/json', text: JSON.stringify(meta, null, 2) }] };
      }
      if (kind === 'mono.svg') {
        const svg = await loader.getGraySvg(id);
        if (!svg) throw Object.assign(new Error(`Icon not found: ${id}`), { code: -32002 });
        return { contents: [{ uri: u, mimeType: 'image/svg+xml', text: svg }] };
      }
      if (kind === 'color.svg') {
        const svg = typeof loader.getColorSvg === 'function' ? await loader.getColorSvg(id) : null;
        if (!svg) {
          const rendered = await runRenderIcon({ id, edition: 'color', css_mode: 'classes' });
          return { contents: [{ uri: u, mimeType: 'image/svg+xml', text: rendered.svg }] };
        }
        return { contents: [{ uri: u, mimeType: 'image/svg+xml', text: svg }] };
      }
    }
    throw Object.assign(new Error(`Unknown resource URI: ${u}`), { code: -32002 });
  }

  async function getPrompt(name, args = {}) {
    if (name === 'compose_scientific_figure') {
      const topic = args.topic || 'scientific mechanism diagram';
      const edition = args.edition === 'mono' ? 'mono' : 'color';
      const layout = args.layout === 'single-column' ? '85mm wide (viewBox="0 0 850 650")' : '180mm wide (viewBox="0 0 1800 1100")';
      return {
        description: `Compose a Mineral Plate scientific figure on "${topic}" using svgcase elements.`,
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: [
                `Create a publication-grade scientific figure illustrating: ${topic}.`,
                `Target canvas: ${layout}, edition: ${edition}.`,
                'Step 1: Call batch_search_icons with all biological entities, organelles, crops, molecules, labware, or charts needed.',
                'Step 2: Call get_icon_details for any icon needing custom part recoloring or docking ports.',
                'Step 3: Compose the figure <svg> using <g data-svgcase-ref="<id>" data-box="x y w h" data-edition="' + edition + '" data-fit="bbox|canvas" .../> placeholders for every matched svgcase asset, and draw arrows, compartment boundaries, labels, and any missing custom elements in matching Mineral Plate style (flat fills from T1 Herbarium tokens, B2 tonal outlines, no gradients/shadows).',
                'Step 4: Call hydrate_figure_svg on your composed <svg> to assemble the final standalone figure and collect the CC BY 4.0 attribution.'
              ].join('\n')
            }
          }
        ]
      };
    }
    if (name === 'draw_mineral_plate_element') {
      const entity = args.entity || 'biological element';
      const edition = args.edition === 'color' ? 'color' : 'mono';
      const promptDoc = (await loader.getDoc('PROMPT.md')) || '';
      return {
        description: `Draw a standalone 256x256 Mineral Plate element for "${entity}".`,
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: [
                `Draw a single standalone 256x256 svgcase Mineral Plate element depicting: ${entity} (edition: ${edition}).`,
                'First search svgcase with search_icons to check existing related elements for proportion and style consistency.',
                'Follow the Mineral Plate rules below, then validate your SVG with validate_mineral_plate_svg:',
                '',
                promptDoc
              ].join('\n')
            }
          }
        ]
      };
    }
    if (name === 'recolor_icon_for_journal') {
      const iconId = args.icon_id || 'chloroplast';
      const theme = args.journal_theme || 'muted botanical review figure';
      return {
        description: `Recolor svgcase icon "${iconId}" with Mineral Plate tokens.`,
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: [
                `Recolor svgcase icon "${iconId}" to fit the theme: ${theme}.`,
                `1. Call get_icon_details(ids=["${iconId}"]) to inspect all editable #part IDs and existing palettes.`,
                '2. Call list_catalog_overview(section="mineral_tokens") to pick harmonious T1 Herbarium tokens maintaining tone parity.',
                `3. Call render_icon_svg(id="${iconId}", edition="color", overrides={...}, css_mode="inline") and return the customized SVG + palette rationale.`
              ].join('\n')
            }
          }
        ]
      };
    }
    throw Object.assign(new Error(`Unknown prompt: ${name}`), { code: -32602 });
  }

  async function handleSingleMessage(msg) {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return rpcErr(msg && msg.id, -32600, 'Invalid JSON-RPC 2.0 request');
    }
    const isNotification = msg.id === undefined || msg.id === null && msg.method.startsWith('notifications/');
    const { id, method, params = {} } = msg;

    if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
      return null;
    }

    try {
      let result;
      switch (method) {
        case 'initialize': {
          const idxState = await ensureCatalogIndex();
          const clientVer = params && typeof params.protocolVersion === 'string' ? params.protocolVersion : DEFAULT_PROTOCOL_VERSION;
          const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(clientVer) ? clientVer : DEFAULT_PROTOCOL_VERSION;
          result = {
            protocolVersion,
            capabilities: {
              tools: { listChanged: false },
              resources: { subscribe: false, listChanged: false },
              prompts: { listChanged: false }
            },
            serverInfo: {
              name: 'svgcase',
              title: 'svgcase Scientific Vector Library',
              version: idxState.version
            },
            instructions: SERVER_INSTRUCTIONS
          };
          break;
        }
        case 'ping':
          result = {};
          break;
        case 'tools/list':
          result = { tools: TOOL_DEFINITIONS };
          break;
        case 'tools/call': {
          if (!params || typeof params.name !== 'string') {
            return rpcErr(id, -32602, 'tools/call requires params.name');
          }
          result = await callTool(params.name, params.arguments || {});
          break;
        }
        case 'resources/list':
          result = { resources: STATIC_RESOURCES };
          break;
        case 'resources/templates/list':
          result = { resourceTemplates: RESOURCE_TEMPLATES };
          break;
        case 'resources/read': {
          if (!params || typeof params.uri !== 'string') {
            return rpcErr(id, -32602, 'resources/read requires params.uri');
          }
          result = await readResource(params.uri);
          break;
        }
        case 'prompts/list':
          result = { prompts: PROMPT_DEFINITIONS };
          break;
        case 'prompts/get': {
          if (!params || typeof params.name !== 'string') {
            return rpcErr(id, -32602, 'prompts/get requires params.name');
          }
          result = await getPrompt(params.name, params.arguments || {});
          break;
        }
        default:
          if (isNotification) return null;
          return rpcErr(id, -32601, `Method not found: ${method}`);
      }
      return isNotification ? null : rpcOk(id, result);
    } catch (err) {
      if (isNotification) return null;
      return rpcErr(id, err.code || -32603, err.message || String(err));
    }
  }

  async function handleJsonRpc(payload) {
    if (Array.isArray(payload)) {
      if (!payload.length) {
        return { status: 400, body: rpcErr(null, -32600, 'Empty JSON-RPC batch') };
      }
      const responses = (await Promise.all(payload.map(handleSingleMessage))).filter(Boolean);
      if (!responses.length) return { status: 202, body: null };
      return { status: 200, body: responses };
    }
    const resp = await handleSingleMessage(payload);
    if (resp === null) return { status: 202, body: null };
    return { status: 200, body: resp };
  }

  return {
    ensureCatalogIndex,
    ensureIndex,
    callTool,
    readResource,
    getPrompt,
    handleJsonRpc,
    getServerCard: async () => {
      const idxState = await ensureCatalogIndex();
      return {
        name: 'svgcase',
        title: 'svgcase Scientific Vector Library MCP',
        version: idxState.version,
        protocolVersions: SUPPORTED_PROTOCOL_VERSIONS,
        transport: 'streamable-http',
        stateless: true,
        iconsCount: idxState.manifest.length,
        tools: TOOL_DEFINITIONS.map(t => t.name),
        resources: STATIC_RESOURCES.map(r => r.uri),
        prompts: PROMPT_DEFINITIONS.map(p => p.name),
        license: { assets: 'CC BY 4.0', code: 'MIT' },
        homepage: 'https://svgcase.svguest.online/'
      };
    }
  };
}
