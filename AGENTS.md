# Scientific Illustration Element Guidelines

## Principles & Scope

- Author original, composable scientific vector elements from scratch covering plant cells & anatomy, molecular biology, epigenetics, RNA modifications, proteins, metabolism, plant interactors, labware, and bioinformatics. Never copy or trace Bioicons, published figures, or incompatible third-party assets; new artwork must comply with root `LICENSE.md` (the svgcase Asset Library License).
- Each SVG depicts a single reusable object, structural component, attachable mark, or stable macromolecular complex — never multi-step pathway or mechanism scenes. Follow *Cell*, *Nature Reviews*, and *Science* review conventions: calm architectural macromolecular contours, scholarly desaturated mineral palettes in `icons-color/`, and authoritative biological precision without forcing mechanical Lego-brick reuse of earlier icons when natural proportions differ. Generalized protein and complex schematics do not claim species-specific atomic coordinates, but must encode **authentic biological meaning**: canonical subunit stoichiometry and closed selectable subunit boundaries, macromolecular polarity/handedness, signature functional cavities/grooves, and true membrane/lumen topology — never empty geometric shells.

## File Layout, Naming & Metadata

- Organize the library for standalone distribution across pure vector packs, web search catalogs, code packages, and AI agents:
  - `icons/{id}.svg`: canonical 4-value grayscale standalone vector artwork (geometric source of truth; no text or metadata bloat).
  - `icons-color/{id}.svg`: standalone publication-colored vector artwork auto-generated 1-to-1 from `icons/{id}.svg` and the default palette (`palettes[0]`) in `meta/{id}.json`, preserving identical `#id` hierarchy for direct drag-and-drop into Illustrator, Figma, PowerPoint, or Inkscape.
  - `meta/{id}.json`: per-icon source of truth containing `{ "id", "zh", "en", "kind", "categories", "aliases", "description": { "biology", "parts", "scope" }, "palettes", "relations" }` (`kind` is `"base" | "complex" | "variant"`; `relations` is optional). Write `description` and palette `rationale` in concise English: `biology` explains authentic structural topology, stoichiometry, polarity, or functional hallmarks; `parts` maps existing SVG `#id`s to biological roles; `scope` defines included vs companion/variant scope; `palettes` lists curated color presets (`{ "id", "zh", "en", "rationale", "fills": { "<svg-id>": "#rrggbb" } }`) explaining the textbook/journal color convention; `relations` records `pairsWith`, `formsComplexes`, `components`, `matchedViews`, or `anchorPort`.
  - `manifest.json` & `index.html`: lightweight root search index (`{ "id", "zh", "en", "kind", "categories", "aliases" }`) synchronized from `meta/{id}.json`, paired with a zero-build static catalog (`index.html`) previewing grayscale/colored editions, palettes, and pairings. Never commit raster preview PNGs to Git.
- Every `id` (file stem and root `<g id="{id}">`) must be globally unique and match `^[a-z][a-z0-9]*(-[a-z0-9]+)*$` (`1–4` hyphenated lowercase tokens, starting with `[a-z]`, no numeric index prefixes). Use singular nouns unless the concept is inherently paired or grouped (`paired-end-reads`, `homologous-chromosomes`, `synteny-blocks`). Never create separate files for rotation or mirroring.
- **Deterministic 3-step naming grammar (`<entity>[-<subtype/compartment>][-<state/lesion>].svg`)**:
  1. **Root noun**: Use unambiguous proper nouns directly (`chloroplast`, `nucleosome`, `plasmid`, `mrna`, `holliday-junction`, `r-loop`); prefix polymer/carrier type for shared motifs (`dna-b-helix`, `dna-hairpin` vs `rna-hairpin` vs `beta-hairpin`); separate standalone attachable pins/tags (`mark-methyl`, `tag-gfp`) from carrier-bound sites (`dna-5mc-site`, `rna-m6a-site`).
  2. **Representation disambiguation**: Omit view qualifiers when only one standard representation exists (`chloroplast.svg`). When multiple distinct representations coexist, qualify from the very first icon rather than occupying the bare noun (`dna-b-helix` vs `dna-duplex`, `trna-cloverleaf` vs `trna-l-form`, `membrane-bilayer` vs `membrane-band`, `leaf-dicot` vs `leaf-cross-section`).
  3. **Qualifiers & notation**: Append subtype/compartment/sedimentation before state/modification/lesion (`ribosome-80s`, `atp-synthase-chloroplast`, `rna-pol-iv`, `chromatin-open`, `dna-duplex-nicked`, `nucleosome-h1`). Write `5′/3′` as trailing `5p/3p` (`utr-5p`, `dna-overhang-5p`), spell out Greek letters (`alpha-helix`, `pseudouridine`), and use compact lowercase biochemical codes without punctuation (`rna-m6a`, `histone-h3k27me3`, `rubisco-l8s8`).

## Canvas, Palette & Style

- Fixed `viewBox="0 0 256 256" width="256" height="256"`. Keep all artwork and strokes inside the centered `224×224` safe area (`16..240`); accounting for `2 px` stroke expansion, outermost geometry coordinates must stay within `[18, 238]`.
- Canonical orientation: linear sequences and tracks run horizontally left-to-right (`5′ → 3′`); transmembrane proteins place the extracellular/apoplastic/luminal side UP and cytosolic/stromal side DOWN; standalone helices and tubules stand vertically centered (`x = 128`).
- Every SVG must contain this exact verbatim `<style>` block without modification:

  ```css
  .ink { stroke:#1a1a1a; stroke-width:2;
         stroke-linecap:round; stroke-linejoin:round }
  .solid { fill:#1a1a1a }
  .fill { fill:#ffffff }
  .fill-accent { fill:#d8d8d8 }
  .fill-deep { fill:#8f8f8f }
  .detail { stroke-width:1 }
  ```

- Forbid inline color or `style` attributes except `fill="none"`. Forbid gradients, blurs, shadow filters, embedded bitmaps, and all font-dependent or metadata text elements (`<text>`, `<tspan>`, `<title>`, `<desc>`); concise outlined vector glyph paths (`class="solid"`) are permitted when canonical *Nature* / *Cell* / *Science* scientific notation sharpens molecular identity, domain architecture, covalent state, or strand polarity (e.g., `A`, `T`, `C`, `G`, `U`, `5′`, `3′`, `Pol II`, `CTD`, `TF`, `AD`, `DBD`, `Enhancer`, `P`, `Me`, `Ac`, `Ub`), never for multi-word prose sentences or captions.
- **Four-value grayscale encodes ONLY anatomical hierarchy and front-to-back occlusion — never directional lighting shadows**:
  - `#ffffff` (`.fill`): primary lumen, stroma/matrix, main domain, or foreground layer (`class="fill ink"`).
  - `#d8d8d8` (`.fill-accent`): membrane envelope, thylakoid, secondary subunit, modification highlight, or mid-ground layer (`class="fill-accent ink"`).
  - `#8f8f8f` (`.fill-deep`): deep internal structure (nucleolus, plastoglobule) or rear occluded layer (`class="fill-deep ink"`; never skip tone levels).
  - `#1a1a1a` (`.ink` / `.solid`): `2 px` outer contours, `.detail` `1 px` internal structure lines (`class="ink detail" fill="none"`), and small solid markers.
- **No `<clipPath>` pseudo-lighting crescents**: Never cut directional shadow shapes across organelles, vesicles, thin rims, or track symbols, ensuring lossless rotation/mirroring and single-click part recoloring.

## Perspective, Line & Spatial Discipline

- **Strict two-mode projection isolation (never mix projections within one SVG)**:
  - **Default — Pure 2D orthographic cross-section / profile**: Use for cells, organelles, membranes & transmembrane proteins, ribosomes, enzymes, plant tissues, chemical structures, and genomic tracks (e.g., chloroplast grana must be side-profile stacks of rounded-capsule thylakoid sacs, never 2.5D elliptical cylinders inside a 2D envelope).
  - **Exception — Coherent 2.5D oblique projection**: Use ONLY when 3D helical wrapping or hollow barrel topology cannot be expressed in 2D (e.g., nucleosome, B-DNA double helix, microtubule, proteasome barrel). Keep a uniform ellipse aspect ratio (`ry/rx ≈ 0.30–0.35`) within the icon, separating depth via top face, side wall, and front/rear occlusion.
- **Line & endpoint rules**:
  - **Open paths (`fill="none"`) are restricted to physical 1D linear entities**: single-stranded nucleic acids, polypeptide chains, cytoskeletal filaments, chemical bonds, genomic baselines, and directional arrows.
  - **Ban floating pseudo-creases, highlights & stray lines**: Never draw unanchored `1 px` arcs inside or outside shapes to suggest 3D roundness, sheen, or folding; split multi-domain proteins into abutting or overlapping closed shapes.
  - **Geometric closure for circular molecules**: Plasmids, cpDNA, mtDNA, and circRNA must be closed paths (`Z`, `<circle>`, or closed concentric double loops); in whole-cell or organelle views where space is tight, omit minor inclusions rather than drawing open spirals or dust specks.
  - **Zero dangling or overshooting endpoints**: Internal membranes, base-pair rungs, and stalks must terminate cleanly on parent boundaries or tuck behind foreground parts via Painter's Algorithm.
- **Clearance & thumbnail legibility**:
  - Maintain `≥ 4 px` clearance between non-touching strokes. Adjacent parts must either separate cleanly (`≥ 4 px`) or overlap decisively (`≥ 6 px`) — **ban shallow grazing tangents that trap `< 3 px` white slivers or ink smudges**.
  - Standalone dots require `r ≥ 3 px`. Use clear schematic unit counts (e.g., `3–5` layers per granum, `4–6` transmembrane cylinders) so icons remain legible at `64×64 px`.

## Editability & Composable Interfaces

- Wrap the entire icon in `<g id="{id}">`. Each anatomical or functional part must be an independent primitive or `<g>` with a unique, concise `kebab-case` `id` (`^[a-z][a-z0-9]*(-[a-z0-9]+)*$`, `1`-indexed for repeats such as `granum-1`, `base-pair-1`, never `0`-indexed); never merge distinct parts into a single compound path.
- Declare fill and stroke on a **single closed path** per solid part (`class="fill ink"`), avoiding stacked duplicate outlines or stroke-distorting `scale()` transforms.
- **Two-tier coordinate precision & shared connection ports**:
  - **Modular tracks & geometric symbols** (gene arrows, promoters, exons, introns, UTRs, alignments, lipid bilayers): snap anchors and dimensions to the `4 px` grid and align to shared ports — horizontal axis `y = 128`, standard exon/gene-body height `48 px` (`y = 104..152`), standard lipid bilayer height `48 px` (`y = 104..152`), standard flat dsDNA duplex height `20 px` (`y = 118..138`).
  - **Organic contours, helices & angular structures**: use concise, human-readable `1 px` integer coordinates (no dense tool-exported point clouds or long decimals); **G1 tangent smoothness (zero kinks) and accurate scientific bond/symmetry angles take priority over snapping control handles to multiples of 4**.

## Scientific Expression & Anti-Patterns

Follow *Nature*, *Cell*, and *The Plant Cell* conventions without sacrificing scientific topology for decoration:

- **Cells & organelles**: Strictly distinguish double-membrane compartments (chloroplast, mitochondrion, nucleus, autophagosome) from single-membrane compartments (vacuole/tonoplast, ER, Golgi, peroxisome, vesicle). Mitochondrial cristae must be continuous invaginations of a single closed inner membrane (never detached floating islands); outer and inner nuclear membranes must fold back and fuse at nuclear pores to form open channels (never beads glued onto intact rings); plasmodesmal plasma membrane must run continuously between adjacent cells; plant cell walls show polygonal contours and middle lamella.
- **Nucleic acids & chromatin**: B-DNA must be right-handed, showing alternating wide major grooves and narrow minor grooves with authentic front/rear strand occlusion and ribbon fold-overs (never symmetric diamond braids). **Nucleosome benchmark**: `147 bp` double-stranded DNA duplex ribbon (with longitudinal strand-pair seam) wraps a squat `~2:1` histone octamer core (ref. `11 × 5.5 nm`) in `~1.67` left-handed superhelical turns, with linker DNA entering and exiting smoothly on the dyad side, all `8` histone subunits (`2 × H3, H4, H2A, H2B` arranged in upper and lower `4`-subunit tiers) explicitly countable and individually selectable, and flexible histone tails / linker histone H1 reserved for epigenetic variants.
- **Proteins, membranes & metabolites**: Macromolecular machines must convey signature functional architecture (e.g., ribosome large/small subunits flanking the mRNA channel with E/P/A cavities and L-form tRNAs; enzyme catalytic cleft complementary to substrate; channel/transporter central pore or V-shaped cavity). Flanking lipid bilayers must butt snugly against transmembrane domains without air gaps. Metabolites use standard `120°`/`108°` skeletal bond angles and inset double bonds.
- **Banned AI anti-patterns**: cloud outlines containing floating eggs, Pac-Man wedge-mouth circles, guitar-pick blobs with floating eyebrow lines, pizza-slice wheels for ring complexes, cramped barcode stripes for transmembrane bundles, giant ball-and-stick marbles on aromatic rings, and stick-figure tRNAs.

## Visual Self-Check

- After creating each SVG, validate XML syntax, verbatim `<style>` block, ID naming regex, `[16, 240]` stroke-inclusive bounding box, `meta/{id}.json` ↔ `manifest.json` sync, and exact correspondence between `description.parts` keys and SVG element `id`s; then render **`256×256` full-size** and **`64×64` thumbnail** previews in temporary scratch space to verify: zero dangling or unclosed lines, zero grazing tangents, zero curve kinks, zero mixed projections, and clean single-part recoloring without color bleed.
