<h1>
  <picture><source media="(prefers-color-scheme: dark)" srcset="logo/svgcase-lockup-dark.svg"><img src="logo/svgcase-lockup.svg" alt="svgcase" height="40"></picture>
</h1>

The scientific illustration asset library for [svguest](https://github.com/JieqiangHe/svguest). Each element is a standalone SVG, in a grayscale source (`icons/`) and a publication-colored edition (`icons-color/`), with selectable parts.

All elements follow the **Mineral Plate** style. Its design language and an agent skill for drawing in it live in [`skills/svgcase-mineral-plate/`](skills/svgcase-mineral-plate/). A zero-dependency MCP server (Streamable HTTP + local `stdio`) for `svguest` SVG Chat and external AI hosts lives in [`mcp/`](mcp/).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/growth-chart-dark.svg">
    <img src="assets/growth-chart.svg" alt="svgcase element growth chart" width="860">
  </picture>
</p>

## License

`svgcase` uses a dual open license (see [`LICENSE.md`](LICENSE.md)):

- **Vector assets & metadata** (`icons/`, `icons-color/`, `meta/`, `manifest.json`, `search-index.json`, `mcp-index.json`): [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) — free to share, adapt, recolor, and publish (including commercial and CC BY 4.0 Open Access journals) with attribution to `svgcase / svguest (https://www.svguest.online/)`.
- **Code, web catalog, MCP server & design skill** (`index.html`, `catalog-core.js`, `embed/`, `mcp/`, `edge-functions/`, `scripts/`, `skills/`): [MIT License](https://opensource.org/licenses/MIT).
- **Brand marks** (`logo/`): Copyright © 2026 Jieqiang He, reserved for project identification.
