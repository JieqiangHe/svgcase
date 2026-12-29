# Mineral Plate — svgcase Design Language

**Mineral Plate** is the scientific illustration language of svgcase. Its starting point is a reader who must recognize an object, understand one aspect of its structure and adapt it to another figure. The same biological identity should survive changes of size, palette and context.

Use this specification for original library artwork and compatible figures. [PROMPT.md](PROMPT.md) is the short drawing brief. The repository contract in AGENTS.md governs source files, metadata, rights and synchronization.

> **Scope exception: faithful restorations.** Icons whose `meta/*.json` provenance has `handling: "faithful-restoration"` (elements restored from CC0 / public-domain / CC BY papers; see `AGENTS.md` → Originality, restoration & tracing) keep the source element's shapes, composition, proportions, and colours. For them only the structural rules apply (256 canvas, safe area, integer coordinates, or up to 2 decimal places, verbatim style block, unique `#id`s, mono tones by luminance, metadata). The aesthetic rules in this document (Mineral tokens and tone parity, outline weights, label tiers, detail density, projection choice) do not override faithfulness. Never restyle a faithful restoration into Mineral Plate; draw a separate Mineral Plate icon instead.

## 1. Establish the scientific and visual brief

Before drawing, resolve five choices from the request and the evidence.

| Choice | Decision to record | Example |
|---|---|---|
| Claim | What a reader should be able to infer | A rice plant carries branched panicles at grain filling |
| Evidence | Which facts identify the subject and where they were checked | A botanical description of panicle branching and exsertion |
| Scope | Component, independent object or interaction | One plant with roots, no treatment or soil |
| View and size | What the view reveals, foreground role and placed size | Side elevation, repeated at 64 px |
| Edits | Which operations must remain possible | Remove one panicle with its branches and recolor one blade |

**Evidence.** Verify distinctive features, counts, attachment points, sidedness and orientation before styling. Choose a defensible level of specificity. A schematic sample count, pigment or pose must not imply a measured value, cultivar, instrument model or validated mechanism. Record factual sources in review notes and narrow uncertain claims in the metadata. For external artwork follow the separate provenance rules in AGENTS.md.

**Originality.** Work from factual observations. Close the references and draw a new arrangement and contours from the anatomical or mechanical axes. Do not import, trace, reproduce or recolor a commercial illustration. Compare the finished drawing against independent evidence, then against neighboring library elements for scale, contrast and compatibility. Keep technical drawings free of branding.

**Composition.** One plate holds one object, component, mark, stable complex or repeatable tile. Store assemblies of independent objects as editable figure templates with references, boxes and overrides. A single leaf should be reusable without an implied treatment. Add movement arrows, response labels and magnification guides at figure level.

**Form.** Sketch the object as a single mass first. Decide which landmark should attract attention and preserve open space around it. Establish the positions of joints and contact surfaces before separating planes or adding texture. Check a second view when the first conceals the identifying structure. Let a branch taper, a leaf bend and a tube seat against a rim. Use symmetry where construction or anatomy calls for it.

**Surface.** Use flat colors to show material, pigmentation, folds and occlusion. Reserve a firm contour for the silhouette and important boundaries. Neighboring tonal areas can share an unstroked edge. Keep a large quiet area next to a dense cluster. Avoid gradients, cast shadows, texture stamps and decorative light streaks. A small inset should earn its space by revealing information hidden in the main view.

**Default for physical objects.** Use observed proportions with selective detail. Review the geometry and the prominence of each feature separately. A specimen can feel more convincing after simplifying its markings if its weight, attachment and posture read clearly. Keep the largest surfaces continuous and the small moving parts easy to find. Restrict strong value changes to real depth, distinct materials or a meaningful boundary. Test a proposed edit against the same subject, state and view.

**Level of abstraction.** In an external view, use the proportions, posture and points of contact of an observed specimen or instrument. Generalize features that vary among individuals. In a section, prioritize connected tissues, layers and orientation. In a mechanism, prioritize topology, direction and explicit assumptions. In data graphics, preserve the quantities, labels and uncertainty. Do not use the same simulation of depth for all four tasks. See [REVIEW.md](REVIEW.md) for the review sequence and figure examples.

**In context.** First place a supporting object at the intended final size alongside labels and the primary evidence. Keep a difference in color or shape for a result available to the author. Use achromatic or low-chroma surroundings and reserve stronger color for information. A colored specimen is appropriate when color is itself a subject. If the change is essential, support it with position, shape, a label or a line pattern. Compare the figure at final width and in grayscale before approving it.

## 2. Editions

| Edition | Folder | Fills | Outlines | Use |
|---|---|---|---|---|
| **Mineral Plate · Mono** | `icons/` | 4-tone grayscale | `#1a1a1a` (`2 px` / `1 px`) | canonical geometry source; print-safe |
| **Mineral Plate · Color** | `icons-color/` | Role or material tokens (§5) | **tonal**: a darker shade of each part's own fill (§6) | publication figures |

Both editions share identical geometry and an identical `#id` hierarchy.

## 3. Canvas & composition

Use the square canvas as a shared coordinate system for editing. Let the subject set the aspect ratio. For a narrow instrument leave open space at the sides. A horizontal transcript can occupy a shallow band. Avoid enlarging a blade, compressing a root or bending a tube to fill the shorter axis. Place an object at uniform scale using the bounds of its visible parts. Check these bounds again after a part is hidden. Preserve registration for tiles, tracks and attachments.

A plant series holds a consistent viewpoint, color roles and drawing weight. Keep the root collar, branch points and leaf insertion readable across stages. Use cotyledons and first true leaves to distinguish a seedling from an established shoot. Draw each stage independently. Scaling a mature plant down leaves its developmental characters unchanged. For a phenotype series, change the structures affected by the condition and hold unrelated landmarks steady. Use a common physical scale only when supported by the data.

- **Canvas**: `viewBox="0 0 256 256" width="256" height="256"`. The safe area is `16..240`. Geometric `getBBox()` must stay within `[18, 238]`, so `2 px` strokes stay inside the safe area.
- **Orientation**:
  - Sequences and tracks run left → right, `5′ → 3′`.
  - Transmembrane proteins put the extracellular / apoplastic / luminal side **up** and the cytosolic / stromal side **down**.
  - Standalone helices and tubules stand vertically on `x = 128`.
- **Canvas fill rule (C2 + optical correction)**. Measure the root group's bounding box and use the aspect ratio (long side ÷ short side):

  | Shape | Aspect | Long side |
  |---|---|---|
  | Compact (cells, organelles, complexes, round fruits) | `< 1.5` | **85–88 %** of the safe area (`188–194 px`) |
  | Elongated (tubes, pipettes, single leaves, helices, whole plants) | `≥ 1.5` | `194–220 px`, up to the full safe area |

  Elongated shapes may fill more because a thin object reads visually smaller than a round one at the same height.

  **Exempt:** port-locked modules keep their fixed ports (§10): genomic tracks, lipid bilayers, flat duplexes, and seamless tiles.

  **Legacy:** existing icons (median 93 %) are not resized retroactively; apply the rule to new icons.
- **Centering**: center standalone objects optically on `(128, 128)`. Port-locked modules follow their ports instead.

## 4. Mono: four-tone grayscale

Every Mono SVG embeds this exact `<style>` block:

```css
.ink { stroke:#1a1a1a; stroke-width:2;
       stroke-linecap:round; stroke-linejoin:round }
.solid { fill:#1a1a1a }
.fill { fill:#ffffff }
.fill-accent { fill:#d8d8d8 }
.fill-deep { fill:#8f8f8f }
.detail { stroke-width:1 }
```

| Tone | Class | Meaning |
|---|---|---|
| `#ffffff` | `.fill` | primary lumen, stroma / matrix, main foreground domain, bleached / chlorotic tissue, soil bed behind roots |
| `#d8d8d8` | `.fill-accent` | membrane envelope, thylakoid, secondary subunit, modification highlight, mid-ground layer, young foliage, rear roots |
| `#8f8f8f` | `.fill-deep` | deep internal structure (nucleolus, plastoglobule), rear occluded layer, mature foliage, foreground roots, pigmented stems |
| `#1a1a1a` | `.ink` / `.solid` | outlines, `1 px` details, text, small solid markers |

Do not skip tone levels without a semantic reason. Mono files carry no inline color or `style` attributes. The only exception is `fill="none"`.

## 5. Color and material

The T1 Herbarium role palette has nine families. Each row runs from tint through light and mid to deep, numbered 1 to 4. For original Color plates use the role or material tables below, white or ink-dark text and markers. Keep one biological meaning consistent within a figure.

| Family | `-1` tint | `-2` light | `-3` mid | `-4` deep |
|---|---|---|---|---|
| green | `#e8f3eb` | `#c1dcc9` | `#8bbb9a` | `#4b8b5e` |
| teal | `#e8f2f1` | `#c2dbd8` | `#8db9b3` | `#4d8981` |
| blue | `#e7edf3` | `#c0cedd` | `#89a1bd` | `#4b698b` |
| violet | `#ece9f1` | `#ccc5d8` | `#9f93b4` | `#655681` |
| red | `#f5e7e6` | `#e2bfbb` | `#c8867e` | `#98473e` |
| orange (ochre) | `#f5ece5` | `#e3caba` | `#c89c7e` | `#98623e` |
| yellow | `#f7f2e3` | `#e7dab6` | `#cdb779` | `#9a813c` |
| earth | `#efe6d6` | `#d4c2a3` | `#a0825d` | `#6e5638` |
| neutral | `#ebedef` | `#cbcfd2` | `#9da3aa` | `#606b76` |

Tokens are generated in HSL. Lightness is fixed at L = `0.93 / 0.81 / 0.64 / 0.42`. Hue and saturation per family:

- green 138° (S 0.26–0.30), teal 172° (0.24–0.28), blue 212° (0.28–0.32);
- violet 262° (0.18–0.22), red 6° (0.40–0.42), orange 24° (0.40–0.45);
- yellow 44° (0.44–0.55), neutral 210° (0.07–0.10);
- earth is hand-fixed (the approved root and soil tones).

### Material colors for observed objects

Use these additional ramps for natural pigments and instrument materials. A mature blade may have a cooler rear neighbor and a yellow-green fold. A housing can meet a steel well at a single seam. A blush follows the curvature of the skin. Preserve contrast in Mono and let one region lead. Use the role palette for conceptual signals and avoid implying a treatment through an arbitrary accent.

| Material | Tint | Light | Mid | Deep |
|---|---|---|---|---|
| foliage | `#e2e8ca` | `#b3c78b` | `#759963` | `#456b51` |
| fern | `#e8efd4` | `#b9cc96` | `#89aa70` | `#567b5f` |
| sage | `#eaf1d7` | `#aecb9d` | `#75a380` | `#47735b` |
| olive | `#e7efbc` | `#bed971` | `#8da949` | `#536339` |
| straw | `#faf0d3` | `#eace89` | `#c29b51` | `#886639` |
| peel | `#f6d6b4` | `#e39978` | `#ce6458` | `#a24646` |
| blush | `#f9e1c9` | `#edac84` | `#dc7660` | `#b84e4b` |
| ceramic | `#f5f9fc` | `#d4e1ed` | `#a2bbd0` | `#637f9b` |
| steel | `#e5eef5` | `#b6cbdc` | `#7896af` | `#354f68` |
| aqua | `#e3f6f4` | `#a6dfd7` | `#55bcae` | `#285e67` |

The MCP token overview exposes these as `materials`. Exact tokens survive harmonization. The automatic legacy remap in §5.3 still targets T1. The original nine families remain under `tokens`.

For a subtle change on one continuous surface, combine related materials at the same tone. Sage and foliage can meet at a turned leaf margin. Blush and peel can meet on a fruit shoulder. These changes merge in Mono, so essential features must survive their removal. When a color variant changes the whole surface, map the edge and dependent pigments in the alternate palette together.

### 5.1 Role → family mapping

| Biological role | Family |
|---|---|
| DNA, chromatin DNA, exons / gene bodies | **blue** |
| RNA, cleavage sites, stress signals, damage | **red** |
| Protein subunits (assign in order) | **teal → violet → blue** |
| Membrane lipids, ATP and small molecules, label badges | **yellow** |
| Covalent marks, histone octamer core | **orange** |
| Chloroplasts, leaves, living plant tissue (young = light, mature = deep) | **green** |
| Roots, soil, seed coats, woody stems | **earth** |
| Glassware, plastic consumables, instrument housings | **neutral** (liquids: `blue-2`) |

### 5.2 Tone parity

Map Mono tones to Color tones so that hierarchy survives recoloring:

| Mono | Color |
|---|---|
| `.fill` | tone `-1` (or `#ffffff`) |
| `.fill-accent` | tone `-2` |
| `.fill-deep` | tone `-3` |
| `.solid` markers or deepest material areas, directly targeted by ID | tone `-4` |

Use a tone step or a real boundary when adjacent forms need to separate. Repeated units of the same material may share a fill. Prefer separation by lightness where a distinction must survive monochrome printing.

### 5.3 Converting legacy colors (A2 mineral remap)

To convert an arbitrary authored color into the Mineral character, convert to HSL and keep the hue:

- Skip the color if `s < 0.06`, `l < 0.16`, or `l > 0.975`.
- Otherwise set `s′ = 0.10 + 0.30·s` and `l′ = clamp(0.24 + 0.70·l, 0, 0.95)`.
- Then snap the result to the nearest token:
  - choose the family by hue;
  - use **earth** for hue 18–50° with `s < 0.42`;
  - use **neutral** for `s < 0.12`;
  - choose the tone by lightness: `> 0.86 → -1`, `> 0.70 → -2`, `> 0.48 → -3`, otherwise `-4`.

## 6. Outlines & line weights

- **Mono.** Use `.ink` (2 px) for the dominant outline and `.ink.detail` (1 px) for finer contours, slender organs and internal junctions. Allow the fill alone to define folds, pigment and facets. Stroke a shared edge once.
- **Color: tonal outline (B2)**. Each stroked part's outline is a darker shade of its own fill. Keep the hue and set:
  - `s = min(1, s_fill · 1.1 + 0.05)`;
  - `l = clamp(l_fill · 0.42, 0.10, 0.36)`.

  Examples:
  - `green-2 #c1dcc9` → `#38764a`;
  - `orange-2 #e3caba` → `#834d2a`;
  - `blue-2 #c0cedd` → `#365678`;
  - `neutral-1 #ebedef` → `#4c5c6c`.

  Parts left in grayscale use `#4a4a4a`. Text and `.solid` markers stay ink-dark unless explicitly tokenized.
- Use round caps and round joins everywhere.
- Open paths (`fill="none"`) are reserved for physical 1D entities:
  - single strands, polypeptide chains, filaments, bonds, baselines, arrows;
  - organ-scale fine botanical filaments (root hairs, fine veins, funiculi);
  - open rims of seamless tiles and boundaries of multi-surface objects that need a single shared contour.

## 7. Geometry, detail and editing

Choose visual detail independently of `kind`, biological complexity and color edition. Make a pair when both uses exist. A small marker may need only one drawing.

| Drawing | Intended work | Thumbnail check | Working-size check |
|---|---|---|---|
| Basic | Repeated object, overview, small figure | Silhouette and diagnostic landmarks read at 64 px | Clear open spaces and few competing edges |
| Detailed | Focal specimen, apparatus or anatomy | Object and state remain identifiable | At 256 px inspect joints, materials, functional parts and intended edits |

Preserve scientifically meaningful counts at both sizes. Reduce representative repeats, simplify small contours and widen clearances in Basic. In Detailed introduce evidence-backed structure, useful surface distinctions or additional controls. A resized duplicate gives no new function.

**Pairing.** Match subject, stage, view, visual center and shared edit IDs across the pair. Use `-basic` and `-detailed` within the four-token name limit. Record the family and sibling. Opposite states or substantially different views require explicit descriptions. Keep existing IDs valid.

**Edit hierarchy.** Place all geometry needed for an intended edit in a common group, including the supporting stalk, edge or fine markings. Give color targets their own IDs. For every promised removal, draw the complete geometry exposed behind it. If interleaved layers prevent grouping, document the dependency and leave that removal out of `illustration.hide`. Hide a complete sample set, recolor one component and inspect the result. Check visible paint as well as target existence.

**Spacing.** Start with gaps of about 4 units or deliberate overlaps of 6. Use proportionate smaller gaps in a continuous anatomical or botanical structure. A meaningful narrow joint is appropriate if it reads cleanly at its intended size. Avoid grazes and slivers. Keep small texture within its parent and give the user a way to hide it.

- **Coordinates**: integer coordinates by default; no `scale()`; `translate()` is allowed only for multi-tile exports. **Targeted 2-decimal exception**: `plants-crops`, `plant-anatomy`, and `labware` plates (in addition to `faithful-restoration` icons) may use up to **2 decimal places** so fine tapering stems, leaf tips, floral petals, spikelets, awns, sculpted roots, and smooth vessel rims/menisci stay clean without integer stair-stepping.
- **Precision tiers**:
  - Modular tracks and geometric symbols snap to the `4 px` grid.
  - Organic contours use concise `1 px` integers (or up to 2 decimal places in `plants-crops`, `plant-anatomy`, and `labware`). **G1 tangent continuity (no kinks)** and correct bond or symmetry angles take priority over grid snapping.
- **Unified silhouettes.** Use one closed shape per paintable surface. An organ can own multiple closed surfaces and linear features within one group. Use shared contour tangents, a continuous surface and inset details for an integrated body. Stacking outlined primitives across uninterrupted tissue creates false boundaries. Use stroke-free tapered roots, areas of pigment, leaf folds or material planes when they need no border. Give seamless tiles open rims.

- **Endpoints**: membranes, rungs, rootlets, and veins terminate exactly on their parent contour or tuck behind a foreground part. No dangling or overshooting ends.
- **Closure**: circular molecules (plasmid, cpDNA, mtDNA, circRNA) are closed shapes.

## 8. Projection

- **Default**: pure 2D orthographic cross-section or profile. Use it for cells, organelles, membranes, enzymes, ribosomes, tissues, soils, chemical structures, and tracks.
- **Exceptions**:
  - **2.5D helical / barrel structures**: a coherent 2.5D oblique view when helical wrapping or barrel topology cannot be shown in 2D (nucleosome, B-DNA, microtubule, proteasome). Keep one ellipse ratio `ry/rx ≈ 0.30–0.35` throughout.
  - **Cylindrical labware (`labware`)**: glassware and vessels (beakers, flasks, bottles, test tubes, Petri dishes, wells) may use a coherent **3/4 oblique cylindrical view** (`ry/rx ≈ 0.20–0.26` with a rolled elliptical rim, curved bottom, elliptical liquid meniscus, `1 px` `.ink.detail` graduation ticks, and an optional stroke-free flat `.fill` glass reflection band) as an alternative to flat 2D schematic vessels.
  - **Whole plants (`plants-crops`, `plant-anatomy`)**: natural botanical side/3/4 elevation (e.g., layered 3/4 basal rosettes, fanned multi-culm tillers, staggered overlapping blades) is encouraged while keeping flat Mineral Plate shading.
  - **Equipment.** A raised three-quarter view can separate the top deck, recess, lid, control plane and sidewall. Establish a common set of projected axes. Parallel circular features share foreshortening. A raised lid rotates around its hinges and therefore has a different apparent ellipse. Keep the assembly physically plausible with its display hidden.
- **Never mix projections** in one plate (e.g., an elliptical 2.5D lid on a 2D flat-bottom tube).

## 9. Labels

- Labels are optional editable `<text>` elements using only short canonical notation:
  - bases: `A T C G U`;
  - strand ends: `5′ 3′`;
  - domains and factors: `Cas9`, `Pol II`, `CTD`, `TF`;
  - covalent marks: `P`, `Me`, `Ac`, `Ub`, `m6A`, `5mC`;
  - ions and conditions: `Na+`, `Cl-`, `pH 9+`, `4°C`.
- **Size tiers (L2)**: `24` (identity badge), `14` (domain or part label), `12` (polarity and minor marks). Use no other sizes.
- **Cap**: at most **3** label groups per plate. A `5′ / 3′` polarity pair counts as one group, and so do the sequence letters along one strand.
- **No captions or prose**: no "DRACH motif", "5-Methylcytosine (CpG)", or multi-word descriptions. These belong in metadata or figure legends.
- Font: `font-family="Liberation Sans, Arial, sans-serif" font-weight="700"`, `text-anchor` set to `middle | start | end`, `class="solid"`.

## 10. Composable ports

- **Genomic tracks**: axis `y = 128`; gene body / exon height `48 px` (`y = 104..152`); 4 px grid.
- **Lipid bilayer**: `y = 104..152`. **Flat dsDNA duplex**: `y = 118..138`.
- **Seamless horizontal tiles**: `Δx = 216`, `x = 20..236`.
  - No vertical borders at the cut edges.
  - Horizontal tangents (`dy/dx = 0`) and identical `y` at both ends.
  - Boundary units are sliced flush at both ends.
- **Tile docking**:
  - soil strips: surface `84`, crust seam `94`, base `216`, ped bands `100..126`, `138..166`, `178..206`;
  - field-row plant strips: surface `174`, rim `179`, base `236`, clods `187..205`, `213..229`. Keep `#rhizo-band` as `.fill` in Mono so rear roots stay legible.

## 11. Scientific benchmarks

### 11.1 Cells, organelles & plant organs

- **Membranes**: distinguish double-membrane compartments (chloroplast, mitochondrion, nucleus, autophagosome) from single-membrane ones (vacuole, ER, Golgi, peroxisome, vesicle).
- **Mitochondrion**: cristae are continuous invaginations of one closed inner membrane, never floating islands.
- **Nuclear pores**: outer and inner nuclear membranes fuse at the pores to form open channels.
- **Plasmodesmata**: the plasma membrane runs continuously through them.
- **Grana**: drawn as side-profile stacks of rounded thylakoid sacs.
- **Cell walls and histological rings**: packed rounded-polygonal cells or true rounded-corner annular cellular tiles (`A ... Q ...`) with staggered anticlinal walls and `1 px` (`.ink.detail`) internal cell walls (benchmark: `leaf-cross-section`, `root-cross-section-dicot`, `stem-cross-section-dicot`, `phloem-sieve-companion`). Never dartboard spokes, muddy concentric rings, or necklaces of identical circles.
- **Germination.** Identify the dispersal unit and the pole of emergence. Follow the axis through a short opening between curved margins. Preserve species-specific features such as the grain shoulders or fruit ribs. Keep surface relief quiet. Show cellular patterns in a separate magnified view. A branching line on an intact seed reads as damage.
- **Organ-scale roots.** Distinguish the root architecture of the subject. Keep the stem and crown connected and follow each visible root from its insertion to a tapering tip. Use stroke-free silhouettes in two depth tones where roots overlap. Reserve root hairs and caps for views where they are meaningful and resolvable. Set shoot-to-root proportions from stage and evidence. Identify abbreviated root systems in metadata.
- **Tissue boundaries.** Carry the contour smoothly through a visible join or continue it behind the nearer structure. Round the shoulder where a narrow part widens. End a shaded facet along the surface before it can form a false seam. Use fern for a softer shaded plane on a green blade. Keep a small value difference within one tissue and a clear boundary between organs.

- **Whole plants.** Establish the growth axis, node sequence and loading of reproductive branches. Turn each blade around its insertion. Vary the spacing and direction of successive leaves. Give rear and front leaves different values, with narrow folds only where the lamina turns. Keep the whole blade, petiole and veins selectable together. For grasses check that grain-bearing branches meet the rachis, the panicle meets the culm and the flag leaf belongs to the right tiller.
- **Foliage.** Draw a continuous blade with gently changing curvature. Taper the midrib and let secondary veins fade toward the margin. Preserve diagnostic teeth at a useful scale. Avoid a rigid two-tone split down every leaf. For a drooping panicle inspect the change in direction from the supporting stalk to each hanging cluster and the spaces between clusters.

### 11.2 Crops, fruits & storage organs

- Pair external emblems (`-whole`) with botanical sections (`-longitudinal` / `-cross-section`).
- For a pome, establish the shoulder, stem cavity and calyx basin in profile before adding pigmentation. Keep the axis and core position consistent with the longitudinal section. A slight asymmetry can imply mass. Describe the skin with large, closely related color fields and sparse, uneven lenticels. Avoid hard crescent rims, glossy spots or regular speckling. Preserve a simple whole-fruit view for small use.
- Sections show true pericarp layers, placentation, carpels, tunics, or nodes.
- Keep silhouettes clean: no floating flakes, stray ticks, or unexplained scars.
- Curve surface grids (pineapple, maize cob) along the organ, with tightly abutting plump kernels/units and no dark background gaps.

### 11.3 Abiotic stress & pedology

These examples identify the conventions of existing stress plates. Symptoms, thresholds and combinations depend on species, developmental stage and conditions. Include only features supported in the intended context. Do not diagnose a treatment from a single shape or color.

- **Salt (`NaCl`)**: acropetal old-leaf marginal necrosis, a protected green apex, and a tilted halite druse crust (`Na+` / `Cl-`).
- **Alkali (`pH > 8.5`)**: young-leaf interveinal Fe-chlorosis (green veins on ivory blades), darkened arrested root tips, `CaCO3` nodules, and `Fe(OH)3` flecks.
- **Combined saline-alkali**: internode dwarfing, dual-damaged middle leaves, and Solonetz dome-topped columns.
- **Chilling (`4°C`)**: no ice, epinasty, anthocyanin purpling, water-soaked blotches, and an ordered gel-phase membrane.
- **Freezing (`< 0°C`)**: collapse, apoplastic ice, and 6-fold hexagonal dendrites (never 5-pointed stars).
- **Soils**: staggered rounded-polygonal peds with capillary menisci, tilted crystalline druses, cupped mud-crust plates with forked fissures, and varied-width Solonetz domes.

### 11.4 Nucleic acids & chromatin

- **B-DNA**: right-handed, with alternating major and minor grooves and true front/rear occlusion.
- **Nucleosome**:
  - a `147 bp` duplex ribbon wraps a squat `~2:1` octamer in `~1.67` left-handed turns;
  - linker DNA sits on the dyad side;
  - all 8 histones are countable and individually selectable (two tiers of 4);
  - tails and H1 are reserved for variants.

### 11.5 Proteins, membranes & metabolites

- **Machines** show their signature architecture:
  - ribosome: subunits flank the mRNA channel, with E/P/A sites;
  - enzyme: catalytic cleft;
  - channel / transporter: central pore or V-shaped cavity.
- **Domain junctions.** Preserve the relevant contact geometry, topology, subunit interfaces and flexibility. Build the silhouette from evidence about the domains. Keep a generic protein explicitly schematic when structural information is missing.

- **Clean surfaces & minimal functional labels**: omit floating internal crease/smiley arcs and omit redundant protein-name text (`TIR1`, `SOS1`, `HKT1`, `PIN3`, etc.) on receptor/transporter silhouettes; retain only essential functional symbols (ligands/ions, `P`, `UV-B`, `g`, genomic-track codes, and instrument scale ticks).
- **Stoichiometry and boundaries**: canonical subunit counts, each subunit a closed selectable shape. Generalized schematics need not match species-specific atomic coordinates, but they must carry authentic polarity, signature cavities, and true membrane / lumen topology. Never draw empty geometric shells.
- **Bilayers** butt against transmembrane domains without gaps.
- **Metabolites** use `120°` / `108°` skeletal angles and inset double bonds.

### 11.6 Plant biotechnology and apparatus

For plant tissue culture, draw the visible tissue, shoots, roots and support as distinct parts. A developing shoot, a rooted plantlet and a graft union have different diagnostic features. Check the seam and continuity of stem and root at a graft. The drawing alone cannot establish genotype, sterility, hormone treatment or experimental success.

For apparatus, identify the mechanism before the display. Match each socket to the rotor plane. Build sample tubes as separate groups over intact seats. Keep a raised lid visibly attached. Avoid incidental logos, settings, spectral traces or results that a reader might interpret as data.

Use a light, low-chroma housing around the functional opening. Show the wall thickness, recess, seal and pivots through overlap and visible edges. The display, buttons and trim should recede. Check the open and closed views separately. An empty seat should still have depth after removing its tube.

### 11.7 Charts and computational diagrams

Make the encodings and operation legible. Distinguish a schematic distribution from measured data. Label dimensions, arrows and transformations only when the represented system warrants them. Separate repeatable layers from annotations and keep the reading direction consistent.

For an omics panel, specify which dimension indexes samples. If matrices share rows, check sample identity and ordering before joining columns. Give each assay a stable color and a written label. A prediction needs a separate label from an observation. A neural network diagram describes connectivity. The trained weights, model performance and causal mechanism require independent evidence.

## 12. Scientific reference checks

These sources support facts used to review original geometry. No illustrations were extracted or traced.

| Family | Fact checked | Edit to exercise |
|---|---|---|
| `rice-plant` | [UC Davis rice anatomy](https://labs.plb.ucdavis.edu/rost/rice/stems/panicle.html) describes branching and variation in panicle posture | Hide `panicle-left` and inspect the other panicle and culms |
| `apple-spur` | [University of Florida plant identification](https://gardeningsolutions.ifas.ufl.edu/mastergardener/resources/plantid/fruits-and-nuts/apple/) describes fruiting spurs, serrate leaves and lenticels | Remove `leaf-west` with its petiole or hide `apple-fruit` with its stalk |
| Apple sections | [Apple vascular anatomy](https://pmc.ncbi.nlm.nih.gov/articles/PMC4554951/) distinguishes the ten primary cortical bundles from the core boundary. [Rosaceae fruit development](https://pmc.ncbi.nlm.nih.gov/articles/PMC8766977/) describes the five fused carpels | Compare the longitudinal and transverse planes. Change the peel color and verify the flesh and core stay intact |
| Broadleaf series | [NC State Extension botany](https://content.ces.ncsu.edu/extension-gardener-handbook/3-botany) describes cotyledons, nodes and leaf structure | Compare seedling and vegetative stages at the same level of detail. Hide roots, then recolor a blade |
| `rna-binding-rrm` | [RNA-binding domain families](https://pmc.ncbi.nlm.nih.gov/articles/PMC2858862/) distinguishes RRMs, KH domains and PUF domains | Remove the contact highlights. Check that the linked domains read as one polypeptide |
| `multiomics-integration` | [Multi-omics modelling](https://www.nature.com/articles/s42003-026-11413-3) describes early integration by feature concatenation | Trace the same row through the three inputs and check the output widths against the input features |
| `microcentrifuge-open` | [Benchmark Scientific](https://www.benchmarkscientific.com/product/c1008-group/) documents an eight-position microtube rotor. Housing and controls are generic | Hide `tube-pair` to reveal all eight sockets, then inspect with `controls` absent |

## 13. Pre-flight checklist

1. State the claim, evidence, supported identity and limits. Check projection, topology, orientation, meaningful counts and attachments. Review third-party rights separately.
2. Remove labels and reduce to the silhouette. Compare to the nearest confusing alternative. Verify that the important feature still leads at final size.
3. Inspect 256 px and 64 px isolated previews in both editions. Look for cropped outlines, stray segments, corner kinks, accidental tangencies, misleading seams and texture noise. Check a tiled strip at its prescribed step if applicable.
4. Confirm canvas bounds, port alignment, geometry precision, the verbatim Mono style, legal token fills, tonal outlines, label tiers and unique IDs.
5. Exercise direct recolor and hide targets through the actual renderer. Verify the intended area changes, adjacent structures remain intact and removals leave no orphaned graphics. Check shared IDs and views for each pair.
6. Confirm the summary names the subject, state and context. Check IDs in prose, parts, palettes, relations and edit lists. Inspect search results for the whole object and its nearest component. Assemble two instances to check ID isolation.
7. Keep evidence of the review. Automated checks cover structure and stated operations. Visual quality and scientific meaning require inspection.

## 中文摘要

先查清科学依据、对象状态、使用尺寸和读者需要修改的部件，再画轮廓和连接，最后分配颜色。基础版用于小图和重复排布，详版用于主图和局部编辑。两版保持对象、时期、视角和关键编辑 ID 一致。64 px 看辨识度，256 px 和实际使用尺寸看结构。每组能整体隐藏的部件都要检查移除后的画面，每个宣称可改色的部件都要实测。商业图库不作描摹底稿，许可复原另按来源和归属规则处理。
