<h1>
  <picture><source media="(prefers-color-scheme: dark)" srcset="logo/svgcase-lockup-dark.svg"><img src="logo/svgcase-lockup.svg" alt="svgcase" height="40"></picture>
</h1>

The scientific illustration asset library for [svguest](https://github.com/JieqiangHe/svguest). Each element is a standalone SVG, in a grayscale source (`icons/`) and a publication-colored edition (`icons-color/`), with selectable parts.

**Catalog: https://svgcase.svguest.online** · [GitHub Pages](https://jieqianghe.github.io/svgcase/)

All elements follow the **Mineral Plate** style. Its design language and an agent skill for drawing in it live in [`skills/svgcase-mineral-plate/`](skills/svgcase-mineral-plate/). A zero-dependency MCP server (Streamable HTTP + local `stdio`) for `svguest` SVG Chat and external AI hosts lives in [`mcp/`](mcp/).

<h2>
  <a href="https://github.com/JieqiangHe/svguest"><picture><source media="(prefers-color-scheme: dark)" srcset="logo/svguest-logo-dark.svg"><img src="logo/svguest-logo.svg" alt="svguest" height="26"></picture></a>
</h2>

The companion single-file SVG editor for scientific figures. Touch up figures from ggplot2, Inkscape or Adobe Illustrator, browse and drag `svgcase` elements directly onto your canvas, recolor individual `#id` parts, or let SVG Chat search and insert elements via MCP. Runs in your browser or as a [TBtools-II](https://github.com/CJ-Chen/TBtools-II) plugin. Nothing is uploaded.

**Live: https://www.svguest.online** · [GitHub Pages](https://jieqianghe.github.io/svguest/) · [GitHub](https://github.com/JieqiangHe/svguest)

## License

`svgcase` uses a dual open license (see [`LICENSE.md`](LICENSE.md)):

- **Vector assets & metadata** (`icons/`, `icons-color/`, `meta/`, `manifest.json`, `search-index.json`, `mcp-index.json`): [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) — free to share, adapt, recolor, and publish (including commercial and CC BY 4.0 Open Access journals) with attribution to `svgcase / svguest (https://www.svguest.online/)`.
- **Code, web catalog, MCP server & design skill** (`index.html`, `catalog-core.js`, `embed/`, `mcp/`, `edge-functions/`, `scripts/`, `skills/`): [MIT License](https://opensource.org/licenses/MIT).
- **Brand marks** (`logo/`): Copyright © 2026 Jieqiang He, reserved for project identification.
