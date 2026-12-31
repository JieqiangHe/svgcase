<h1>
  <picture><source media="(prefers-color-scheme: dark)" srcset="logo/svgcase-lockup-dark.svg"><img src="logo/svgcase-lockup.svg" alt="SVG Case" height="40"></picture>
</h1>

**SVG Case** is an editable scientific illustration library for plant molecular biology, biotechnology, bioinformatics and related research in [svguest](https://github.com/JieqiangHe/svguest). Each element is a standalone SVG, in a grayscale source (`icons/`) and a publication-colored edition (`icons-color/`), with selectable parts.

**Catalog: https://svgcase.svguest.online** · [GitHub Pages](https://jieqianghe.github.io/svgcase/)

[Release status](STATUS.md) · [Migrating from v1.9.4](STATUS.md#migration-from-v194) · [Review plan](PLAN.md)

The catalog shows **Rebuild** first, followed by **Earlier releases**. Each section has its own counter. Rebuild contains the 512 source drawings added or revised for v2.0.0. Browse plants first, then **Seeds & germination**. Basic and Detailed stay together. The inspector's Stage selector keeps developmental order, and searches use relevance ranking.

The library includes original drawings and licensed restorations that preserve the source artwork. See the [drawing prompt](skills/svgcase-mineral-plate/PROMPT.md), [design guide and scientific checks](skills/svgcase-mineral-plate/DESIGN.md) and [zero-dependency MCP server](mcp/).

## Choosing an editable illustration

Browse [plant stages and anatomical references](skills/svgcase-mineral-plate/PLANTS.md). The Plants and Crops collection includes 35 developmental series with 177 Basic and Detailed pairs. In the inspector, **Stage** preserves the current level of detail. A thumbnail is fitted independently for each drawing. Use a shared scale only when supported by measurements. Organ close-ups, sections, growth forms and experimental treatments remain separate entries.

Choose the subject and the change you need to make. **Basic** keeps the identifying features legible in a small placement. **Detailed** resolves more anatomy or construction for an inset or a focal subject. For paired illustrations, use the switch above the catalog preview to compare both levels in the same view. Both levels support individual edits and have Mono and Color editions.

| Subject | Basic | Detailed | Try this edit |
|---|---|---|---|
| Rice at grain filling | [![Basic rice](icons-color/rice-plant-basic.svg)](meta/rice-plant-basic.json) | [![Detailed rice](icons-color/rice-plant-detailed.svg)](meta/rice-plant-detailed.json) | Hide `panicle-left` or recolor `leaf-front-blade` |
| Apple on a fruiting spur | [![Basic apple](icons-color/apple-spur-basic.svg)](meta/apple-spur-basic.json) | [![Detailed apple](icons-color/apple-spur-detailed.svg)](meta/apple-spur-detailed.json) | Remove `leaf-west` with its petiole |
| Seedling | [![Basic Seedling](icons-color/plant-seedling-basic.svg)](meta/plant-seedling-basic.json) | [![Detailed Seedling](icons-color/plant-seedling-detailed.svg)](meta/plant-seedling-detailed.json) | Switch to the vegetative stage at the same detail |
| Young plant | [![Basic Young plant](icons-color/plant-whole-basic.svg)](meta/plant-whole-basic.json) | [![Detailed Young plant](icons-color/plant-whole-detailed.svg)](meta/plant-whole-detailed.json) | Hide `roots` or `shoot` to isolate the other half |
| Broad leaf | [![Basic Broad leaf](icons-color/leaf-blade-basic.svg)](meta/leaf-blade-basic.json) | [![Detailed Broad leaf](icons-color/leaf-blade-detailed.svg)](meta/leaf-blade-detailed.json) | Change `blade` or hide `side-veins` |
| Open microcentrifuge | [![Basic centrifuge](icons-color/microcentrifuge-open-basic.svg)](meta/microcentrifuge-open-basic.json) | [![Detailed centrifuge](icons-color/microcentrifuge-open-detailed.svg)](meta/microcentrifuge-open-detailed.json) | Hide `tube-pair` to expose the empty sockets |

Choose **Fit artwork** in the inspector for a compact SVG when copying, downloading or inserting the selection. Leave it off to keep the original coordinate frame for aligned tracks. The catalog offers **Stage** or **Form** where a series supports it. Changing stage keeps the detail level. In the plant stress series compare the healthy and wilted examples. The morphology is illustrative and cannot diagnose a cause on its own.

Select a preview for its part names. The [rice figure template](mcp/examples/rice-views.svg) uses two elements to make four independently editable views. [Render it with MCP](mcp/README.md#illustration-detail-and-edits) before opening it in an editor. The [plant research template](mcp/examples/plant-research.svg) combines independent botanical, molecular and analytical views. Retired insect drawings are absent from this catalog.

See [how to replace an old entry](skills/svgcase-mineral-plate/REVIEW.md#replacing-an-entry) and the [plant anatomy review plan](skills/svgcase-mineral-plate/REVIEW.md#plant-anatomy-review-plan). For a [library review](skills/svgcase-mineral-plate/REVIEW.md), start a fresh worksheet with `node scripts/review_queue.mjs > review-queue.csv`. The worksheet groups candidates by figure context and identifies restorations to preserve. It leaves scientific and visual decisions to the reviewer.

<h2>
  <a href="https://github.com/JieqiangHe/svguest"><picture><source media="(prefers-color-scheme: dark)" srcset="logo/svguest-logo-dark.svg"><img src="logo/svguest-logo.svg" alt="svguest" height="26"></picture></a>
</h2>

The companion single-file SVG editor for scientific figures. Touch up figures from ggplot2, Inkscape or Adobe Illustrator, browse and drag SVG Case elements directly onto your canvas, recolor individual `#id` parts, or let SVG Chat search and insert elements via MCP. Runs in your browser or as a [TBtools-II](https://github.com/CJ-Chen/TBtools-II) plugin. File parsing and manual editing run locally. External resources can trigger network requests. Depending on the mode, SVG Chat may automatically send a selection, a figure summary or SVG along with messages and attachments. A separate vision provider may receive images and the drawing provider may receive their descriptions. Connection relay is enabled by default. After a direct connection fails, www.svguest.online may forward the request body and API key to supported providers and reuse that route. To disable it, uncheck **Allow connection relay** in **Models and keys**.

**Live: https://www.svguest.online** · [GitHub Pages](https://jieqianghe.github.io/svguest/) · [GitHub](https://github.com/JieqiangHe/svguest)

## License

SVG Case uses a dual open license (see [`LICENSE.md`](LICENSE.md)):

- **Vector assets & metadata** (`icons/`, `icons-color/`, `meta/`, `manifest.json`, `search-index.json`, `mcp-index.json`): [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) — free to share, adapt, recolor, and publish (including commercial and CC BY 4.0 Open Access journals) with attribution to `svgcase / svguest (https://www.svguest.online/)`.
- **Code, web catalog, MCP server & design skill** (`index.html`, `catalog-core.js`, `embed/`, `mcp/`, `edge-functions/`, `scripts/`, `skills/`): [MIT License](https://opensource.org/licenses/MIT).
- **Brand marks** (`logo/`): Copyright © 2026 Jieqiang He, reserved for project identification.

### Figure credits

Keep the existing project `credit` and every line in `render_icon_svg.attribution` when publishing. The array is empty for artwork without a third-party credit. Set `include_attribution: false` to omit both response fields. This does not waive attribution obligations. The catalog embed passes the same lines on insertion. Hydrated figures include `credits.thirdParty` and store the lines as JSON in `data-svgcase-attribution` on each positioned group. Repeated identical lines need only appear once. Retain different source versions.

### Composition and recoloring

Hydration preserves input IDs and reserves unused `scN` namespaces for new groups and parts. Duplicate IDs cause an error identifying the input, asset or output. For `render_icon_svg`, supply `overrides` keyed by actual SVG IDs, including internal parts. The response lists `matched_parts` (existing IDs, including same-color requests) and `unknown_parts` (skipped with a warning). A match indicates target existence. Palette inheritance and hidden parts can affect visibility. Mixed requests still process known IDs. Invalid hex colors reject the call.
