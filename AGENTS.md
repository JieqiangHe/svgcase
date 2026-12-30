# SVG Case Repository Guidelines

SVG Case is a library of composable scientific vector elements. It includes original drawings and faithful restorations from CC0, public domain and CC BY papers.

- **Visual language (normative)**: [`skills/svgcase-mineral-plate/DESIGN.md`](skills/svgcase-mineral-plate/DESIGN.md). It covers canvas, fill rule, tones, color tokens, outlines, detail density, projection, labels, ports, scientific benchmarks, anti-patterns, and the checklist.
- **This file**: repository workflow, file layout, naming, metadata, color-engine invariants, and validation.

If this file and `DESIGN.md` ever disagree on a visual question, `DESIGN.md` wins. Report the conflict so it can be fixed.

## Repository Usage & Workflow

- **Layout**:

  | Path | Content |
  |---|---|
  | `icons/{id}.svg` | canonical **Mono** source |
  | `icons-color/{id}.svg` | auto-generated **Color** edition |
  | `meta/{id}.json` | per-icon metadata |
  | `manifest.json` | auto-generated lightweight catalog index |
  | `search-index.json` | auto-generated full-text part + biology search index |
  | `mcp-index.json` | auto-generated MCP discovery index (includes `bbox`, `aspect`, `portFamily`, `summary`) |
  | `index.html` | zero-build static catalog (also supports `?embed=1` via `svgcase:v1` postMessage + `mcp-call` fallback for svguest) |
  | `catalog-core.js` | isomorphic color/tiling/inline-CSS engine & EN/ZH search core |
  | `embed/v1/index.html` | redirect shim forwarding `/embed/v1/` to `index.html?embed=1&proto=1` |
  | `mcp/` | zero-dependency MCP (`2025-06-18`) server core, figure hydrator, SVG validator, `stdio` CLI, Streamable HTTP server & tests |
  | `edge-functions/mcp.js` | EdgeOne Pages Edge Function exposing stateless Streamable HTTP MCP at `/mcp` |
  | `edge-functions/report.js` | EdgeOne Pages Edge Function relaying in-app user feedback & diagnostic logs at `/report` to GitHub Issues |
  | `report/` | zero-dependency Fetch API report relay core (`handler.mjs`), unit tests (`report.test.mjs`), and EdgeOne setup notes |
  | `.github/ISSUE_TEMPLATE/` | structured YAML GitHub Issue forms matching in-app report categories |
  | `scripts/sync_repo.py` | sync + validation |
  | `skills/svgcase-mineral-plate/` | portable design skill: `SKILL.md`, `DESIGN.md`, `PROMPT.md` |
  | `logo/` | brand marks |

- **Single source of truth**: edit only `icons/*.svg` and `meta/*.json`. Never hand-edit `icons-color/*.svg`, `manifest.json`, `search-index.json`, or `mcp-index.json`; `scripts/sync_repo.py --sync` regenerates all four from the grayscale artwork plus `meta/`.
- **Preview the catalog**: `index.html` fetches `manifest.json`, `search-index.json`, `meta/*.json`, and `icons/*.svg`, so `file://` fails in Chromium (CORS). Serve the repo root and open `http://127.0.0.1:8765/index.html`:

  ```bash
  python -m http.server 8765 --bind 127.0.0.1
  ```

  The catalog UI is English-only, with a neutral Light/Dark theme aligned 1:1 with `svguest`. Features:

  - tiered part-aware search across id / name / category / alias / `tileable` / `#part` ids & descriptions / biology / scope / palettes (`/` or `F`), with client-side Chinese→English bio term expansion, matched-part card badges, and automatic SVG + parts-list spotlighting;
  - collapsible single-assignment category rail across the 9 canonical categories (collapsed by default; toggle with `B`);
  - compact 60-per-page card grid (`[` / `]` pagination);
  - Grayscale / Color toggle (`G`) and Light / Dark theme toggle (`T`);
  - Copy SVG (`C`) and download `.svg` (`D`);
  - palette switcher (`1`–`9`) with rationale and `#id → #hex` chips;
  - 256 px + 64 px previews;
  - `1×`–`4×` seamless repeat preview and multi-tile export for `meta.tiling` icons;
  - `#id` parts list with two-way hover highlight;
  - related-icon thumbnails from `meta.relations`.

- **Add or update an icon**:
  1. [Check for an existing entry](skills/svgcase-mineral-plate/REVIEW.md#replacing-an-entry) and preserve its ID when replacing it. Draw `icons/{id}.svg` following `DESIGN.md`. Write `meta/{id}.json` in English. Every `description.parts` key and every `palettes[].fills` key must match an existing SVG `#id`.
  2. Regenerate: `python scripts/sync_repo.py --sync`.
  3. Validate: `python scripts/sync_repo.py` (details below). Add `--no-browser` to skip the bbox check.
  4. Commit `icons/`, `meta/`, `icons-color/`, `manifest.json`, and `search-index.json` together in one change. Remove `scripts/__pycache__/`. Never commit raster previews or scratch scripts.
- **Use in figures**: `icons/` and `icons-color/` share identical `#id` hierarchies. Paste or drag them into svguest, Illustrator, Figma, Inkscape, or PowerPoint and recolor parts individually. Port-locked families snap together:
  - genomic tracks (`promoter`, `exon`, `intron`, `cds-arrow`, `terminator`);
  - tileable `soil-*` / abiotic-stress `plant-*` strips.

  See `DESIGN.md` §10.
- **Licensing**: see `LICENSE.md`. Dual open license: vector assets & metadata (`icons/`, `icons-color/`, `meta/`, `manifest.json`, `search-index.json`) are licensed under **CC BY 4.0**; code, web catalog, and design skill (`index.html`, `scripts/`, `skills/`) are licensed under **MIT**; brand marks (`logo/`) are reserved for project identification.
- **Versioning & Releases** (`vMAJOR.MINOR.PATCH` annotated tags + GitHub Releases on `main`, published to the `release` branch):
  - **Minor (`vX.Y.0`, e.g., `v1.0.0` → `v1.1.0`)**: cut a new minor release whenever **60 new icons** (one full catalog page) are added since the previous minor baseline (e.g., `v1.0.0` baseline = 546 icons → `v1.1.0` at 606 icons), **or** when a new catalog / tooling feature ships.
  - **Patch (`vX.Y.Z`, e.g., `v1.0.0` → `v1.0.1`)**: bug fixes, UI/layout refinements, metadata/doc fixes, or redraws/edits of existing icons.
  - **Major (`v(X+1).0.0`)**: breaking changes to the SVG `#id` structure, color engine, `meta/*.json` schema (a new **required** field, or a removed / renamed / retyped field), or design specification.
  - **Schema additions**: adding an **optional** `meta/*.json` field that existing icons may omit (they stay valid without edits) is a **minor** feature release, not a major one.
  - **Live deployment (`release` branch)**: EdgeOne Pages (`https://svgcase.svguest.online/`) and GitHub Pages (`https://jieqianghe.github.io/svgcase/`) both deploy from the `release` branch. After tagging `vX.Y.Z` on `main` and creating the GitHub Release, always fast-forward `origin/release` to the release tag (`git push origin vX.Y.Z^{commit}:refs/heads/release`) so both live catalogs update.

## Scope

- **Categories**: assign every icon to **exactly 1** primary category from the 9 canonical orthogonal slugs (put cross-cutting pathway/topic terms such as `epigenetics`, `transcription`, `abiotic stress`, `genome editing`, or `bioinformatics` in `aliases`):

  `plants-crops`, `plant-anatomy`, `cells-membranes`, `nucleic-acids`, `proteins`, `molecules-marks`, `labware`, `omics-charts`, `ai-ml`.
- **Originality, restoration & tracing**: svgcase is a library, not a remix project. Do not make derivative re-creations ("二创") of published figures. Use a published element only when its license permits it and doing so creates no copyright infringement or legal dispute. Every resulting asset is distributed under `LICENSE.md` (CC BY 4.0), so the source must be compatible with that license.
  - **Faithful restoration (preferred for CC0 / public-domain / CC BY sources)**: sources under CC0, public domain, or CC BY (4.0, or an earlier version granting equivalent rights), including CC BY preprints or author manuscripts of paywalled articles. Restore individual reusable elements as faithfully as possible: keep the source element's shapes, composition, proportions, and colours. Prefer vector extraction from the CC BY PDF; otherwise make a precise manual vector reconstruction. Split composite panels into single reusable elements (one object per SVG still applies). Normalise only what the library structurally needs: 256 canvas and safe-area fit, integer coordinates (up to 2 decimal places allowed), the verbatim style block, unique part `#id`s, mono derivation (luminance → `solid` / `fill-deep` / `fill-accent` / `fill`), and metadata. Put the source colours in `palettes[0]` (`source-faithful`); keep near-black source outlines as separate unfilled `.ink` outline paths (`{id}-line`) so the colour engine leaves them ink-black. Keep the source's own blend-shading steps in full rather than thinning them (thinning can drop DNA wraps and other shapes interleaved with the shading). Gradients (`linearGradient` / `radialGradient`) remain forbidden, so source gradient shading is represented by its full blend-step stack with smooth decimal boundaries. Strip text labels and legends unless the label sits inside the element and is part of it. **The design rules (tokens, tone parity, outline weights, label tiers, detail density) do not override faithfulness for these icons**; only the structural rules enforced by `scripts/sync_repo.py` apply. Record full attribution with `handling: "faithful-restoration"`.
  - **Excluded even inside CC BY papers**: elements credited to BioRender ("created with BioRender.com") or other icon services whose terms forbid extraction, and third-party panels marked "adapted/reprinted with permission" from another publisher. Treat them as reference only.
  - **Reference only**: NC or ND licenses (e.g., CC BY-NC, CC BY-ND, CC BY-NC-ND), all-rights-reserved or subscription content, and sources with unknown licenses. Use them only to learn the generic scientific concept, then redraw it independently following the SVG Case design guide (`handling: "redrawn-from-reference"`). Do not make close copies of a source's distinctive composition, shapes, or artwork, and do not auto-trace its pixels.
  - **Never**: copy Bioicons or incompatible third-party icon sets as-is.
  - **Provenance**: record the source, its license, the source figure/panel, and the handling (`faithful-restoration`, `traced-adapted`, or `redrawn-from-reference`) for every asset derived from external material, so attribution and license compatibility can be checked later.
- **One object per SVG**: an object, component, attachable mark, stable complex, or repeatable tile. Never a pathway scene.
- **Language**: metadata, catalog UI, and docs are in English. The only exception is the short Chinese summary at the end of `DESIGN.md`.

## File Layout, Naming & Metadata

- **`meta/{id}.json`** schema: `{ "id", "name", "kind", "categories", "aliases", "description": { "biology", "parts", "scope" }, "palettes", "relations", "tiling", "provenance" }`.
  - Optional `series` contains a common `id` and at least one of `stage` or `form` as lowercase slugs. Keep the view and common part IDs consistent. A series may contain multiple Basic/Detailed pairs. Each tuple of series, stage, form and detail must be unique. Use `illustration.detail` for drawing density independently of stage.
  - `kind` is `"base" | "complex" | "variant"`. `categories` is a 1-element list from the 9 canonical slugs. `relations`, `tiling`, and `provenance` are optional.
  - Write `description` and palette `rationale` in concise plain English Markdown. Use only `` `code` ``, `**bold**`, and plain Unicode (`Na+`, `pH 9+`, `4°C`, `5′`). Never use LaTeX (`$...$`, `\text{}`): `index.html` cannot render it, and Python strings corrupt it.
  - `biology`: structural topology, stoichiometry, polarity, and hallmarks.
  - `parts`: SVG `#id` → biological role.
  - `scope`: what is included vs companion or variant icons.
  - `palettes`: `[{ "id", "name", "rationale", "fills": { "<svg-id>": "#rrggbb" } }]`. New or edited palettes must use **library color tokens** with tone parity (`DESIGN.md` §5). `palettes[0]` drives `icons-color/`.
  - `relations`: list-valued keys `pairsWith`, `formsComplexes`, `components`, `matchedViews`, `attachesTo`, `acceptsMarks`, `docksInto`. Optional `anchorPort` is an object `{ "id": "<svg-id>", "x": <int>, "y": <int> }`, never a plain string.
  - `tiling`: `{ "axis": "x" | "y", "step": 216, "span": [20, 236] }`.
  - `provenance` (optional; required in practice for any externally derived icon): a non-empty list of `{ "title", "doi"?, "url"?, "rightsHolder", "license", "handling", "figure", "version"? }` records. At least one of `doi` / `url` (https) is required; `license` is an SPDX-style id (`CC-BY-4.0`, `CC0-1.0`, `public-domain`, `All-rights-reserved`, `Unknown`, ...); `handling` is `"faithful-restoration"` or `"traced-adapted"` (both only allowed for CC0 / public-domain / CC BY licenses) or `"redrawn-from-reference"`; `figure` names the source panel. Faithful-restoration and traced/adapted records are surfaced as attribution lines in `mcp-index.json`, `get_icon_details`, and `hydrate_figure_svg` credits.
- **`manifest.json`**: `{ "id", "name", "kind", "categories", "aliases", "tiling"?, "series"?, "detail"? }`, synchronized from `meta/`. Members of a series expose `illustration.detail` as `detail` when present.
- **`search-index.json`**: compact `{ "<id>": { "p": { "<part-id>": "<desc>" }, "b": "<biology>", "s": "<scope>", "l": ["<palette-name>"] } }`, synchronized from `meta/` for part-aware catalog search.
- **Ids**: every `id` (file stem and root `<g id>`) is globally unique and matches `^[a-z][a-z0-9]*(-[a-z0-9]+)*$`, using 1–4 tokens with no numeric prefix.
  - Use singular nouns unless the concept is inherently plural (`paired-end-reads`, `homologous-chromosomes`).
  - Never create separate files for rotation or mirroring.
- **Naming grammar** `<entity>[-<subtype/compartment>][-<state/lesion>]`:
  1. **Root noun**: use proper nouns directly (`chloroplast`, `nucleosome`, `r-loop`). Prefix the polymer for shared motifs (`dna-hairpin` vs `rna-hairpin` vs `beta-hairpin`). Separate standalone pins and tags (`mark-methyl`, `tag-gfp`) from carrier-bound sites (`dna-5mc-site`, `rna-m6a-site`).
  2. **Representation**: omit the view qualifier when only one representation exists. When several coexist, qualify from the first icon (`dna-b-helix` / `dna-duplex`, `trna-cloverleaf` / `trna-l-form`, `pineapple-whole` / `pineapple-longitudinal`).
  3. **Qualifiers**: put subtype before state (`ribosome-80s`, `atp-synthase-chloroplast`, `dna-duplex-nicked`, `nucleosome-h1`).
     - Write `5′/3′` as `5p/3p` (`utr-5p`).
     - Spell out Greek letters (`alpha-helix`).
     - Use compact lowercase codes (`histone-h3k27me3`, `rubisco-l8s8`).

## SVG & Color-Engine Invariants

These rules are enforced or relied on by `scripts/sync_repo.py` and by `index.html` `applyPaletteToSvg`.

- **Style block**: every `icons/*.svg` embeds the verbatim Mono `<style>` block from `DESIGN.md` §4. `icons-color/*.svg` appends generated `.cN` / `.sN` classes.
- **Inline attributes**: no inline color or `style` attributes except `fill="none"`. No gradients, filters, bitmaps, `<clipPath>` shading, `<tspan>`, `<textPath>`, `<title>`, or `<desc>`.
- **Text**: `<text id="…" class="solid" x y text-anchor="middle|start|end" font-family="Liberation Sans, Arial, sans-serif" font-size font-weight="700">`. The validator accepts integer sizes `8–72`; new work uses only the `24 / 14 / 12` tiers (`DESIGN.md` §9).
- **Structure**: wrap the icon in `<g id="{id}">`. Every part is an independent element or `<g>` with a unique kebab-case id, 1-indexed for repeats. Never merge distinct parts into one compound path.
- **Attribute order**: on every shape or `<text>` that has a class, put `id="…"` immediately before `class="…"`, with only whitespace between them. The engine matches `id="..."\s+class="..."`.
- **`.solid` coloring**: `.solid` elements never inherit a parent `<g>` fill. Target recolorable solids by their own `#id` (e.g., `root-tip-1..5`, `fe-fleck-1..6`). Text inside badges therefore stays dark.
- **Open strokes**:
  - A `<g>` containing only open `fill="none"` paths (`root-hairs`, `acyl-tails`) takes its group hex as stroke color.
  - An open stroke that shares a `<g>` with filled siblings must be targeted by its own `#id`.
- **Geometry**: all `d`, `cx`, `cy`, `r`, `rx`, `ry`, `x`, `y`, `x1`, `y1`, `x2`, `y2`, `width`, `height` values are integers, except `plants-crops`, `plant-anatomy`, `labware`, and faithful restorations (`provenance` handling `faithful-restoration`), which may use up to 2 decimal places so fine botanical contours, smooth vessel rims/menisci, short source curves, stroke outlines, and blend-band edges stay smooth (`scripts/sync_repo.py` enforces this per icon; the MCP validator accepts up to 2 decimals in any SVG it is given). No `scale()`. `translate()` is allowed only in multi-tile exports.
- **Tiling metadata**: tileable strips declare `meta.tiling` and follow the port coordinates in `DESIGN.md` §10.

## Design Migration Status

The design guide was finalized after most icons were drawn. Until migration is done:

- **Tonal outlines (B2)**: implemented. `sync_repo.py` (`tonal_outline`) and `index.html` (`tonalOutline`) both append `.cN.ink { stroke: … }` per recolored fill, and `#4a4a4a` for leftover grayscale `.ink` parts. The two functions must stay bit-identical (same operation order); re-test parity after any edit.
- **Palettes**: legacy `palettes` contain about 990 distinct hexes, including Tailwind defaults. They are not yet snapped to library color tokens. Any palette you touch must be migrated to tokens.
- **Labels**: legacy text uses sizes `9–28`. Move to the `24 / 14 / 12` tiers, at most 3 labels, when editing an icon.
- **Canvas fill**: legacy icons (median long side 93 % of the safe area) are not resized. The C2 rule applies to new icons.

## Validation & Visual Self-Check

- `python scripts/sync_repo.py --sync && python scripts/sync_repo.py` checks:
  - XML well-formedness, the verbatim style block, and the id regex;
  - integer geometry and English-only metadata;
  - `icons/ ↔ meta/ ↔ manifest.json ↔ search-index.json ↔ icons-color/` consistency;
  - duplicate drawing warnings, distinct rendered palettes per icon, palette hex values, `parts` / `fills` ↔ `#id` correspondence, relation targets, and `tiling` metadata;
  - with Playwright + Chromium, root `getBBox()` within `[18, 238]`.
- **Previews**: render `256×256` and `64×64` previews, plus `Δx = 216` multi-tile strips for tileable icons, in scratch space. Run the `DESIGN.md` §13 checklist. Check for:
  - no dangling lines, grazing tangents, kinks, mixed projections, or stray scraps;
  - clean single-part recoloring.
- **Proof-sheet CSS isolation**: never inline several `icons-color/*.svg` documents raw into one HTML page, because their `.cN` / `.sN` classes collide. Embed each one as an isolated `<img src="data:image/svg+xml;…">`.
