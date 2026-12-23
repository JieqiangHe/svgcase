---
name: svgcase-mineral-plate
description: Draw or edit scientific vector illustrations (molecules, chromatin, proteins, membranes, cells, organelles, plant anatomy, crops, abiotic stress, labware, genomic tracks, omics charts, AI/ML schematics) in the svgcase "Mineral Plate" style — 256×256 composable SVG plates with 4-tone grayscale structure, desaturated Mineral color tokens, and tonal outlines. Use when authoring svgcase icons, or when a user asks for publication-style biology or AI/ML figure elements in svguest.
---

# svgcase · Mineral Plate

**Mineral Plate** is a calm, publication-grade biology illustration style in the tradition of *Nature* / *Cell* / *Science* review figures. Every part can be edited and recolored on its own, and plates are designed to be composed into figures.

## Files in this skill

- [`DESIGN.md`](DESIGN.md) — the full normative specification. Read it before drawing:
  - token table and role mapping;
  - outline formula;
  - canvas fill rule;
  - detail density;
  - scientific benchmarks;
  - do/don't list and checklist.
- [`PROMPT.md`](PROMPT.md) — a condensed system-prompt version for chat-based SVG generation (svguest SVG Chat).

> **Scope exception: faithful restorations.** Icons whose `meta/*.json` provenance has `handling: "faithful-restoration"` (elements restored from CC0 / public-domain / CC BY papers; see `AGENTS.md` → Originality, restoration & tracing) keep the source element's shapes, composition, proportions, and colours. For them only the structural rules apply (256 canvas, safe area, integer coordinates, or up to 2 decimal places, verbatim style block, unique `#id`s, mono tones by luminance, metadata). The aesthetic rules in this document (Mineral tokens and tone parity, outline weights, label tiers, detail density, projection choice) do not override faithfulness. Never restyle a faithful restoration into Mineral Plate; draw a separate Mineral Plate icon instead.

## Quick rules

1. **Canvas**: `viewBox="0 0 256 256"`.
   - Keep geometry inside `[18, 238]`, with no `scale()`. Use integer coordinates by default; `plants-crops`, `plant-anatomy`, and `labware` (like `faithful-restoration`) may use up to 2 decimal places for smooth fine curves.
   - Compact shapes fill 85–88 % of the safe area; elongated shapes may fill up to 100 %.
2. **Projection**: one per plate. Use 2D orthographic profiles by default; 2.5D oblique is allowed for helical wrapping or barrel topology (`ry/rx ≈ 0.30–0.35`) and for cylindrical `labware` vessels (`ry/rx ≈ 0.20–0.26` with curved bases and elliptical menisci); whole plants may use natural botanical side/3/4 elevation.
3. **Parts & Connections**: one closed path per part, each with a unique kebab-case `#id`. No gradients, filters, `<clipPath>` shading, floating crease/smiley arcs, or meaningless stray strokes/ticks. Connect protein/membrane domains with smoothly flared organic necks and plump rounded lobes (never thin rigid stick wires, stacked flat bricks, or sharp 90° U-brackets).
4. **Mono edition**: use the verbatim `.ink / .solid / .fill / .fill-accent / .fill-deep / .detail` style block. Tones encode structure, never light.
5. **Color edition**:
   - fills come only from the 9 × 4 Mineral tokens (`0 errors, 0 warnings`), with tone parity to Mono;
   - outlines are **tonal** (a darker shade of each fill), not black.
6. **Botanical & Histological Craft**: draw plants and crops with airy, graceful BioRender-inspired botanical proportions (100% original Mineral Plate SVG): slender gently curving stems/culms (never chunky pipes), smooth `C`/`Q` tapering blades and layered 3/4 rosettes with `1 px` (`.ink.detail`) outlines, natural asymmetry, crisp countable reproductive organs (florets, siliques, imbricate awned spikelets), rear/front tone depth (never harsh half-leaf split dark triangles), stroke-free two-tone sculpted roots, and true rounded annular cellular tiles in circular sections. Plant–biotic and phenotyping icons bridge smoothly between botanical and molecular styles.
7. **Detail**: D2 standard by default. Use D3 only for anatomical sections and D1 for marks or small molecules. Remove anything unreadable at 64 px (whole plants prioritize airy botanical proportion over fattening slender organs for 64 px thumbnails).
8. **Labels**: at most 3, sizes `24 / 14 / 12` only, essential functional symbols only (ligands, ions, `P`, `g`, track codes, scale ticks — omit redundant protein-name labels and captions).
9. **Science first**: correct topology, stoichiometry, polarity, handedness, and membrane sidedness. See `DESIGN.md` §11.

## In the svgcase repository

Follow the root `AGENTS.md`: edit only `icons/*.svg` + `meta/*.json`, then run `python scripts/sync_repo.py --sync && python scripts/sync_repo.py`.
