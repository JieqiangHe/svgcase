<h1>
  <picture><source media="(prefers-color-scheme: dark)" srcset="logo/svgcase-lockup-dark.svg"><img src="logo/svgcase-lockup.svg" alt="svgcase" height="40"></picture>
</h1>

The scientific illustration asset library for [svguest](https://github.com/JieqiangHe/svguest). Each element is a standalone SVG, in a grayscale source (`icons/`) and a publication-colored edition (`icons-color/`), with selectable parts.

**Catalog: https://svgcase.svguest.online** · [GitHub Pages](https://jieqianghe.github.io/svgcase/)

Original elements use **Mineral Plate**. Licensed restorations preserve the source artwork. See the [drawing prompt](skills/svgcase-mineral-plate/PROMPT.md), [design guide and scientific checks](skills/svgcase-mineral-plate/DESIGN.md) and [zero-dependency MCP server](mcp/).

## Choosing an editable illustration

Choose the subject and the change you need to make. **Basic** keeps the identifying features legible in a small placement. **Detailed** resolves more anatomy or construction for an inset or a focal subject. For paired illustrations, use the switch above the catalog preview to compare both levels in the same view. Both levels support individual edits and have Mono and Color editions.

| Subject | Basic | Detailed | Try this edit |
|---|---|---|---|
| Rice at grain filling | [![Basic rice](icons-color/rice-plant-basic.svg)](meta/rice-plant-basic.json) | [![Detailed rice](icons-color/rice-plant-detailed.svg)](meta/rice-plant-detailed.json) | Hide `panicle-left` or recolor `leaf-front-blade` |
| Apple on a fruiting spur | [![Basic apple](icons-color/apple-spur-basic.svg)](meta/apple-spur-basic.json) | [![Detailed apple](icons-color/apple-spur-detailed.svg)](meta/apple-spur-detailed.json) | Remove `leaf-west` with its petiole |
| Wingless aphid | [![Basic aphid](icons-color/aphid-wingless-basic.svg)](meta/aphid-wingless-basic.json) | [![Detailed aphid](icons-color/aphid-wingless-detailed.svg)](meta/aphid-wingless-detailed.json) | Recolor `abdomen-wall` independently of the legs |
| Open microcentrifuge | [![Basic centrifuge](icons-color/microcentrifuge-open-basic.svg)](meta/microcentrifuge-open-basic.json) | [![Detailed centrifuge](icons-color/microcentrifuge-open-detailed.svg)](meta/microcentrifuge-open-detailed.json) | Hide `tube-pair` to expose the empty sockets |

Select a preview for its part names. The [rice figure template](mcp/examples/rice-views.svg) uses two elements to make four independently editable views. [Render it with MCP](mcp/README.md#illustration-detail-and-edits) before opening it in an editor. Existing icons remain available at their original IDs.

For a [library review](skills/svgcase-mineral-plate/REVIEW.md), start a fresh worksheet with `node scripts/review_queue.mjs > review-queue.csv`. The worksheet groups candidates by figure context and identifies restorations to preserve. It leaves scientific and visual decisions to the reviewer.

<h2>
  <a href="https://github.com/JieqiangHe/svguest"><picture><source media="(prefers-color-scheme: dark)" srcset="logo/svguest-logo-dark.svg"><img src="logo/svguest-logo.svg" alt="svguest" height="26"></picture></a>
</h2>

The companion single-file SVG editor for scientific figures. Touch up figures from ggplot2, Inkscape or Adobe Illustrator, browse and drag `svgcase` elements directly onto your canvas, recolor individual `#id` parts, or let SVG Chat search and insert elements via MCP. Runs in your browser or as a [TBtools-II](https://github.com/CJ-Chen/TBtools-II) plugin. File parsing and manual editing run locally. External resources can trigger network requests. Depending on the mode, SVG Chat may automatically send a selection, a figure summary or SVG along with messages and attachments. A separate vision provider may receive images and the drawing provider may receive their descriptions. Connection relay is enabled by default. After a direct connection fails, www.svguest.online may forward the request body and API key to supported providers and reuse that route. To disable it, uncheck **Allow connection relay** in **Models and keys**.

**Live: https://www.svguest.online** · [GitHub Pages](https://jieqianghe.github.io/svguest/) · [GitHub](https://github.com/JieqiangHe/svguest)

## License

`svgcase` uses a dual open license (see [`LICENSE.md`](LICENSE.md)):

- **Vector assets & metadata** (`icons/`, `icons-color/`, `meta/`, `manifest.json`, `search-index.json`, `mcp-index.json`): [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) — free to share, adapt, recolor, and publish (including commercial and CC BY 4.0 Open Access journals) with attribution to `svgcase / svguest (https://www.svguest.online/)`.
- **Code, web catalog, MCP server & design skill** (`index.html`, `catalog-core.js`, `embed/`, `mcp/`, `edge-functions/`, `scripts/`, `skills/`): [MIT License](https://opensource.org/licenses/MIT).
- **Brand marks** (`logo/`): Copyright © 2026 Jieqiang He, reserved for project identification.

### Figure credits

Keep the existing project `credit` and every line in `render_icon_svg.attribution` when publishing. The array is empty for artwork without a third-party credit. Set `include_attribution: false` to omit both response fields. This does not waive attribution obligations. The catalog embed passes the same lines on insertion. Hydrated figures include `credits.thirdParty` and store the lines as JSON in `data-svgcase-attribution` on each positioned group. Repeated identical lines need only appear once. Retain different source versions.

### Composition and recoloring

Hydration preserves input IDs and reserves unused `scN` namespaces for new groups and parts. Duplicate IDs cause an error identifying the input, asset or output. For `render_icon_svg`, supply `overrides` keyed by actual SVG IDs, including internal parts. The response lists `matched_parts` (existing IDs, including same-color requests) and `unknown_parts` (skipped with a warning). A match indicates target existence. Palette inheritance and hidden parts can affect visibility. Mixed requests still process known IDs. Invalid hex colors reject the call.
