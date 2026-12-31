# SVG Case MCP Server

Model Context Protocol (MCP `2025-06-18` / `2025-03-26`) server for the [SVG Case](https://svgcase.svguest.online/) scientific vector illustration library (biology, omics and AI/ML, CC BY 4.0). Zero runtime dependencies.

## Transports

1. **Remote Streamable HTTP** (stateless JSON-RPC 2.0, CORS enabled):
   - Hosted on EdgeOne Pages: `https://svgcase.svguest.online/mcp` (`edge-functions/mcp.js`)
   - Local dev / self-hosted: `node mcp/http-server.mjs --port 8766`
2. **Local `stdio`** (100% offline against a local checkout):
   ```bash
   node /path/to/svgcase/mcp/stdio.mjs
   ```
   Example MCP client config (Claude Desktop, Cursor, Antigravity, Cherry Studio):
   ```json
   {
     "mcpServers": {
       "svgcase": {
         "command": "node",
         "args": ["/path/to/svgcase/mcp/stdio.mjs"]
       }
     }
   }
   ```
3. **Browser Embed Fallback** (`svgcase:v1` `mcp-call` over `postMessage` in `index.html?embed=1&proto=1`):
   - Runs the exact same `mcp/core.mjs` lazily inside the catalog iframe when a static mirror (such as GitHub Pages) has no `/mcp` serverless endpoint.

## Tools

| Tool | Purpose |
|---|---|
| `search_icons` | Tiered EN/ZH bio-glossary + `#part` search returning compact metadata (`bbox`, `aspect`, `palettes`, `tiling`, `summary`) without raw SVG paths |
| `batch_search_icons` | Search up to 15 biological concepts in a single round-trip |
| `get_icon_details` | Full `parts`, `palettes`, `biology`, `scope`, `relations` / `anchorPort`, `tiling`, and fuzzy `did_you_mean` suggestions |
| `render_icon_svg` | Render mono/color SVG with palette selection, per-part `#id` hex overrides (automatic tonal outlines), `1×–4×` tiling, and collision-free inline CSS |
| `hydrate_figure_svg` | Assemble `<g data-svgcase-ref="..." data-box="x y w h" .../>` placeholders into a standalone composite SVG with bbox/canvas fitting, optical stroke-width guard, unique IDs, `data-svgcase` provenance, and CC BY 4.0 credits |
| `list_catalog_overview` | Browse categories, tileable strips, composable port families, role tokens or material colors |
| `validate_svg` | Validate custom SVGs, compute tonal outlines, preserve exact tokens, map other colors to role tokens or check `provenance` records |

## Natural proportions and plant series

See the [v2.0.0 migration table](../STATUS.md#migration-from-v194) for renamed files, retired entries and saved part edits.

A square 256-unit source preserves editing coordinates. For a standalone element use `render_icon_svg({"id":"mrna-mobile","fit":"bbox"})`. The fitted viewport includes stroke clearance. Omit `fit` for the original canvas. In figures, `data-box` fits the artwork uniformly by default for ordinary objects. Use `data-fit="canvas"` to preserve registered ports. Genomic tracks default to canvas. Recheck positioning after removing parts.

Use `search_icons({"series":"broadleaf-plant","stage":"seedling","detail":"basic"})` and change `stage` to `vegetative` for the later stage. `search_icons({"series":"plant-stress","form":"wilted"})` selects a morphology. Omit the query to browse a series. In `batch_search_icons` the same filters apply to every query. `get_icon_details` lists `series_members` including available stages, forms and detail. Untagged assets remain searchable without these filters.

Try the [plant research template](examples/plant-research.svg) with the rendering example below. The layers have different natural proportions. Colors on the sample matrices identify example assays. Cells carry no measured values.

## Illustration detail and edits

The [plant reference notes](../skills/svgcase-mineral-plate/PLANTS.md) distinguish seed, clonal, reproductive and nonvascular views. Browse a complete set with `search_icons({"series":"potato","limit":25})`. For aboveground berries use `stage:"fruiting"`. For storage organs on underground stolons use `stage:"tuber-bulking"`. Attach soil at the visible root collar. A fixed percentage of the viewport is unreliable across stages.

The catalog and MCP resolve the retired object IDs in `catalog-core.js` through `RETIRED_ICONS`. Use the returned current ID for new figures. Raw files at retired paths are no longer distributed. Inspect the current part names before replaying old per-part edits. The historical `root-system` hide command is mapped to `roots` on the five affected whole plants.

Reuse `complex-symbol` for an assembly with unspecified stoichiometry. The former `prc1-disc` and `prc2-disc` render requests supply presets for that symbol. The detailed PRC assemblies remain independent entries. For a supported three-part assembly try `render_icon_svg({"id":"protein-trimer","text_overrides":{"label-a":"X","label-b":"Y","label-c":"Z"},"fit":"bbox"})`. Use `protein-dna-complex` or `protein-rna-complex` for a contact without sequence detail. The binding partner has ID `protein` and its text has ID `label-protein`.

Use `search_icons({"query":"leaf blade","detail":"basic"})` for a small isolated leaf. Use `batch_search_icons({"queries":["rice plant","open microcentrifuge"],"detail":"detailed"})` for two focal subjects. The optional filter applies to all queries in a batch. Omit it to include untagged assets. A missing filtered match says nothing about the rest of the library. The independent `kind` field describes structure.

Search hits for tagged art include `illustration.family`, `illustration.detail`, `illustration.role`, top-level `view` and related views. Request `get_icon_details` for the complete record. Supply a group from `illustration.hide` to `hide_parts` and a direct paint target from `illustration.recolor` to `overrides`. For example, call `render_icon_svg` with the following arguments.

```json
{"id":"microcentrifuge-open-detailed","edition":"color","hide_parts":["tube-pair"],"overrides":{"rotor-face":"#55bcae"}}
```

The [graft anatomy template](examples/plant-anatomy.svg) combines a bare-root plant with two independently editable insets. Remove `display="none"` on `soil-profile` to reveal the soil beneath the stock. The tissue view highlights one phloem file, and a separate figure layer places an illustrative arrow through open sieve pores. Hide `example-transport` to show structure alone. Keep the canvas fit for these placements so that changes to the visible bounds leave the leaders in place. In the example below, use `plant-anatomy.svg` in both paths to render this template.

The [rice template](examples/rice-views.svg) reuses the same plant twice and extracts two grain views. Each placement has its own group, and fitting uses the visible geometry. From the repository root, run this example to write a standalone figure and print its credit.

```sh
node --input-type=module <<'JS'
import { readFile, writeFile } from 'node:fs/promises'
import { createSvgcaseMcpServer } from './mcp/core.mjs'
import { createFsLoader } from './mcp/stdio.mjs'
const server = createSvgcaseMcpServer(createFsLoader(process.cwd()))
const svg = await readFile('mcp/examples/rice-views.svg', 'utf8')
const { isError, structuredContent: result } = await server.callTool('hydrate_figure_svg', { svg })
if (isError || result.missing.length) throw Error(result.error || result.missing.join(', '))
await writeFile('rice-views.svg', result.svg, { flag: 'wx' })
console.log(result.credits)
JS
```

For original artwork, `draw_svgcase_element` accepts `entity`, optional `edition`, optional `detail` and a free-text `brief` for view, scientific evidence, size and intended edits. Describe the form, color and features to emphasize separately when refining a drawing. The prompt is available through MCP prompts and resources. Clients calling tools directly receive edit targets in icon details and suggestions in `missing_guidance` for unmatched subjects. In `color_tokens`, `tokens` retains the nine role families and `materials` supplies optional ramps for observed objects.

Check the unfiltered subject and state first. A closed microcentrifuge, an open one and a sample tube are distinct assets. To switch levels, use a reciprocal `matchedViews` entry with the same illustration family, view and role. Ordinary matched views may describe sections or different poses. A weak search hit still needs review.

## Fitting and rendering

- Working Model hits include `usageRole` and `assembly`. Use `strip_schematic: true` or `data-strip-schematic="1"` to hide declared labels, example cargo and other overlays while retaining membrane segments. `strip_membrane` removes both layers. Set `keep_flux` or `data-keep-flux="1"` to preserve the overlays. Container `lumenBox` coordinates are in the original 256-unit canvas.
- Search results and details include `strippedBbox`, `strippedAspect` and the source membrane centerline `membraneY` for icons with removable membrane segments. Use `data-strip-membrane="1"` to remove stubs, arrows and schematic badges. To retain annotations, add `data-keep-flux="1"` (or `keep_flux: true` on `render_icon_svg`).
- `nativeCytosolSide` describes the untransformed drawing. `bandPct` and `bandPctFlipY` locate the membrane within the cleaned body before and after a vertical flip. In svguest, set `data-membrane-y="620" data-cytosol="up"` to place a V-ATPase above the vacuolar lumen. Use `data-membrane-x` for lateral membranes.
- Genomic tracks default to canvas fitting. Use square boxes of equal height and space their centers by 0.8125 times that height.
- Set `harmonize_tokens: true` on either render tool to map unrecognized colors to library colors. Explicit color overrides take priority. An unknown palette returns the first palette and a warning.
- Batch search returns adaptation guidance both under each unmatched query and in the top-level `missing_guidance` array.
- EdgeOne searches without origin reads. The generated `edge-index.mjs` holds description postings. Its companion `edge-catalog.mjs` holds discovery metadata, vocabulary, primary postings and part IDs. Include both files, `edge-assets.mjs` and `geometry.mjs` when measuring deployment size. The first nonempty search builds the shared search documents. The worker expands vocabulary blocks on demand and caches up to 256 search results per server.
- EdgeOne renders from the SVG and metadata blocks generated by `scripts/sync_repo.py --sync` in `edge-assets.mjs`. The blocks store part and palette keys as references to IDs in the SVG, preserving the original order of each map. Growth stages share repeated paths and metadata. The generator splits a series if the shared block exceeds 512 KiB before compression. Individual SVG files stay intact. Coordinate deltas and references are variable-length integers, grouped by digit position before zlib compression and unpadded Base85 encoding. Search and geometry use the same zlib and Base85 decoder. The worker decodes only the artwork blocks requested and caches up to 16 blocks. It uses HTTP if decoding fails or `SVGCASE_ASSET_BASE` selects a custom origin.
- `get_icon_details` loads up to eight IDs concurrently and preserves input order within each result list, including repeated IDs. Concurrent requests to the same server share pending asset reads. The remote loader caches successful reads for up to ten minutes by default.
- Mono rendering uses the catalog and grayscale SVG directly. Within a figure, repeated placements with identical rendering options reuse one drawing. Each placement gets independent SVG IDs and its own transform.
- Run `python scripts/sync_repo.py --sync` to refresh the search, asset and geometry modules. Use `python scripts/sync_repo.py --full-bbox` to remeasure all icons. Set `CHROMIUM_PATH` to use an installed Chromium. The HTTP handler reports elapsed time via `Server-Timing: mcp;dur=…`. This excludes module loading and is distinct from CPU time.

## Resources & Prompts

- **Resources**: `svgcase://guide/drawing-prompt`, `svgcase://guide/design`, `svgcase://catalog/tokens`, `svgcase://catalog/categories`, and templates `svgcase://icon/{id}/meta`, `mono.svg`, `color.svg`.
- **Prompts**: `compose_scientific_figure`, `draw_svgcase_element`, `recolor_icon_for_journal`.

## Testing

```bash
node --test mcp/test/*.test.mjs
```

## Third-party provenance

Icons derived from published figures carry an optional `provenance` list in `meta/*.json` (title, DOI/URL, rights holder, license, handling, source figure). `get_icon_details` returns it together with ready-made `attribution` lines for `faithful-restoration` ("Restored from …") and `traced-adapted` ("Adapted from …") records, and `hydrate_figure_svg` adds a `credits.thirdParty` array whenever a hydrated figure uses such an icon; include those lines alongside the svgcase CC BY 4.0 credit.
