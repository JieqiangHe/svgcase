/* svgcase transport-agnostic MCP Server core (MIT License)
 * Implements Model Context Protocol (2025-06-18 / 2025-03-26 / 2024-11-05) over
 * JSON-RPC 2.0 with zero external dependencies. Runs identically over:
 *   1. Remote Streamable HTTP (EdgeOne Pages Functions / Cloudflare Workers)
 *   2. Local stdio CLI (Node.js 22+, offline-ready)
 *   3. Browser/iframe fallback transport (svguest static fallback)
 */
import '../catalog-core.js';
import { stubIds, schematicIds, leafBoxes } from './geometry.mjs';
import { hydrateFigureSvg, resolveLegacyEdits } from './hydrate.mjs';
import { analyzeColors, validateMineralPlateSvg, validateProvenance } from './validate.mjs';

const CORE = globalThis.SVGCASE_CORE;
const SUPPORTED_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const DEFAULT_PROTOCOL_VERSION = '2025-06-18';
const ID_RE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const HEX6_RE = /^#[0-9a-f]{6}$/i;

const FIGURE_DIRECTION = 'Resolve subject, state and view before detail. Compare series_members to change growth stage or form while preserving detail and viewpoint. Keep the same family and role when switching levels. For an unspecified complex use complex-symbol. For supported binding geometry use protein-heterodimer-complex, protein-trimer, protein-rna-complex or protein-dna-complex with short data-text labels. Never infer stoichiometry from a name or recoloring. Use observed proportions, restrained local color and selective detail. Let weight, attachment and overlap explain form. Keep surface texture secondary and show abstract relationships schematically. Separate plants, tissue sections, cellular compartments and molecular interfaces by scale. Keep observed traits, predictions and proposed mechanisms distinct.';
const SERVER_INSTRUCTIONS = [
  'svgcase is a scientific illustration vector library of 1,100+ editable Mineral Plate elements (plants, anatomy, cells, organelles, nucleic acids, proteins, molecules, labware, omics charts, and AI/ML schematics).',
  'Workflow for publication-grade mechanistic/model scientific figures:',
  FIGURE_DIRECTION,
  '1. Call batch_search_icons (preferred for 2+ concepts) or search_icons first to resolve biological entities, their true bbox/aspect, tiledAspects, view orientation, built-in textIds, relations, and docking hints. Translate Chinese or non-English terms into concise standard English scientific terms first.',
  '2. Apply the 3-tier asset policy: (a) Use exact verified svgcase IDs via lightweight <g data-svgcase-ref="<id>" data-box="x y w h" .../> placeholders (NEVER invent unverified IDs); (b) For named specific proteins/transporters/TFs not listed by name (e.g. SOS1, NHX1, IRT1, AHA2, SnRK2, NAC), adapt a verified structural archetype returned in hits or missing_guidance.archetype using data-strip-membrane="1", data-keep-flux="1" to preserve schematic labels, data-text=\'{"label-id":"NewLabel"}\', and data-overrides=\'{"part-id":"#rrggbb"}\'; (c) For elements truly absent from svgcase, draw clean custom Mineral Plate native SVG using the role fill + tonal outline tokens returned in missing_guidance.custom_mineral_plate (flat fills, darker tonal strokes, no gradients/shadows).',
  '3. Identify the focal claim and verify each subject, state, view and attachment. A component, isolated object and interaction serve different purposes. Use detail="basic" for a repeated symbol or "detailed" for focal anatomy when tagged. Retry without this filter for legacy artwork. Structural kind is independent of detail. Inspect get_icon_details before editing. Use illustration.hide for complete removable groups and illustration.recolor for direct targets. Check the visible change. Preserve white space around the focal structure. Join compartments at compatible ports or draw a local interface and use explicit insets across scales.',
  '4. Supported placeholder composition attributes: data-box="x y w h", data-edition="color|mono", data-palette="<palette-id>", data-fit="bbox|canvas", data-align="left|center|right top|center|bottom", data-tiles="1..4", data-flip="x|y|xy", data-rotate="deg", data-overrides=\'{"part":"#hex"}\', data-hide="id1,id2", data-strip-schematic="1", data-strip-membrane="1", data-keep-flux="1" to preserve schematic labels, data-text=\'{"label-id":"NewText"}\', and data-anchor="x y" data-size="h" (for anchor-mark pins).',
  '5. Hydrate the figure with hydrate_figure_svg (in svguest SVG Chat, the editor hydrates placeholders locally automatically). For a tightly framed standalone SVG use render_icon_svg with fit="bbox". Use render_icon_svg only when you need raw SVG markup of a single element.'
].join('\n');

const PORT_FAMILIES_SPEC = {
  'genomic-track': {
    description: 'Linear gene/transcript modules sharing one horizontal backbone axis; use data-fit="canvas" with identical y/h and horizontal pitch 0.8125*h to snap adjacent modules seamlessly.',
    axisY: 128,
    exonY: [104, 152],
    gridPx: 4
  },
  'lipid-bilayer': {
    description: 'Tileable phospholipid bilayer (membrane-bilayer, step 208 px, 1x-4x) and transmembrane proteins/channels aligned to y=104..152. Snap proteins side-by-side via data-fit="canvas" (pitch 0.8125*h), OR add data-strip-membrane="1" to remove built-in flanking stubs and embed seamlessly onto membrane-bilayer or any custom/curved cell membrane.',
    membraneY: [104, 152],
    bilayerStep: 208,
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
    description: 'Attachable PTM/covalent marks, tags, and handheld tools declaring exact relations.anchorPort coordinates; use data-anchor="x y" data-size="h" to snap the pin tip directly onto (x, y).'
  }
};

function assemblyHidden(entry, strip, schematic, keepFlux) {
  const asm = entry?.assembly;
  const membrane = strip && entry?.hasMembraneStubs;
  const hidden = new Set(membrane ? [...stubIds, ...(asm?.membraneStubs || [])] : []);
  if (!keepFlux && (strip || schematic)) {
    for (const id of asm?.schematicParts || []) hidden.add(id);
    if (membrane) for (const id of schematicIds) hidden.add(id);
  }
  return hidden;
}

function assemblyInfo(entry) {
  return entry?.assembly ? { assembly: entry.assembly, usageRole: entry.usageRole } : {};
}

function membraneGeometry(item) {
  if (!item?.hasMembraneStubs) return {};
  const { strippedBbox, strippedAspect, membraneY, bandPct, bandPctFlipY,
    nativeCytosolSide, nativeLumenOrExteriorSide } = item;
  return { hasMembraneStubs: true, strippedBbox, strippedAspect, membraneY, bandPct,
    bandPctFlipY, nativeCytosolSide, nativeLumenOrExteriorSide };
}

// Canonical icons have no transforms. Match the measured leaves in source
// order, propagating hidden ancestor groups even when leaves have no ID.
function visibleBounds(svg, id, hidden) {
  const boxes = leafBoxes[id];
  if (!boxes) return null;
  let i = 0;
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  function visit(node, removed) {
    if (node.type !== 'element') return;
    removed = removed || hidden.has(CORE.getAttr(node, 'id'));
    if (/^(rect|circle|ellipse|path|polygon|polyline|line|text)$/.test(node.tag)) {
      const box = boxes[i++];
      if (box && !removed) {
        for (let j = 0; j < 4; j++) b[j] = j < 2 ? Math.min(b[j], box[j]) : Math.max(b[j], box[j]);
      }
    }
    for (const child of node.children || []) visit(child, removed);
  }
  visit(CORE.parseSvgTree(svg), false);
  if (i !== boxes.length) return null;
  return Number.isFinite(b[0]) ? b : [0, 0, 0, 0];
}

const CONTEXT_ICONS = new Set(['vacuole', 'nucleus', 'plant-cell-overview', 'animal-cell-overview']);
const CONTEXT_DOCK = 'Compact overview organelle only. Do NOT stamp transmembrane proteins onto its rim — draw a large smooth architectural compartment membrane band when hosting active transporters or intranuclear gene loci.';
const SOIL_DOCK = 'Overlap plant box downward INTO soil box so plant_y + 0.78 * plant_h == soil_y + 0.28 * soil_h (roots must sit inside the soil cross-section, never floating on the top surface).';
const DNA_READER = /\b(?:[a-z]{2})?(?:suvh\d*|sra)(?:\b|[-_])|(?:5mc|dna.*methyl|methyl.*dna|甲基化|甲基胞嘧啶).*(?:reader|reading|识别|阅读)|reader.*(?:5mc|dna methyl)/i;
const COCHAPERONE = /\b(?:[a-z]{2})?(?:dnaj|hsp[- ]?(?:40|70|90))[a-z0-9]*\b|co[- ]?chaperone|共伴侣/i;
const REDOX_ENZYME = /\b(?:[a-z]{2})?(?:r?fnr|pod|cat|sod|apx)\d*\b|ferredoxin.*reductase|oxidoreductase|peroxidase|catalase|superoxide dismutase|antioxidant enzyme|抗氧化酶|氧化还原酶|过氧化.*酶/i;
const READER_NOTE = 'Draw a tight reader lobe on 5mC pins. Use mark-methyl or dna-5mc-site only for the DNA modification.';
const CHAPERONE_NOTE = 'Draw a compact co-chaperone lobe touching the main complex, with its name inside. Avoid barrel chaperonins.';
const REDOX_NOTE = 'Use a single rounded enzyme capsule (rx=22) with an internal label. Show coupled cofactors on a curved catalytic arc (NADPH → NADP⁺ only when supported).';
const EXCLUDE_CATEGORIES = {
  type: 'array', items: { type: 'string', enum: CORE.CATEGORY_ORDER },
  description: 'Omit these primary categories before ranking and pagination, e.g. omics-charts, labware, and ai-ml for a biological mechanism.'
};
const SERIES_FILTERS = {
  series: { type: 'string', description: 'Exact asset series ID, e.g. broadleaf-plant. Omit query to browse the series.' },
  stage: { type: 'string', description: 'Exact developmental stage within a series, e.g. seedling or vegetative.' },
  form: { type: 'string', description: 'Exact form within a series, e.g. healthy or wilted. Independent of illustration detail.' }
};
const DETAIL_FILTER = {
  type: 'string', enum: ['basic', 'detailed'],
  description: 'Filter by visual detail only after checking subject, state and view. Omit to include untagged icons. This is independent of kind.'
};
const VACUOLAR_PUMP = /\bv[- ]?atpase\b|\b(?:vacuol(?:e|ar)|tonoplast)[ -]+(?:(?:proton|h[+⁺]?)[ -]+)?(?:pump|atpase)\b|液泡膜?(?:质子泵|H[+⁺]?-?ATPase)/i;
const CBL_CIPK = /\b(?:[a-z]{2})?(?:sos[23]|cbl\d*|cipk\d*)\b/i;
const ARCHETYPE_RULES = [
  { re: VACUOLAR_PUMP, id: 'v-atpase-vacuolar-pump', tip: 'Place V0 on the tonoplast and face V1 toward cytosol.' },
  { re: CBL_CIPK, customOnly: true },
  { re: DNA_READER, id: 'dna-5mc-site', tip: READER_NOTE },
  { re: COCHAPERONE, customOnly: true },
  { re: REDOX_ENZYME, customOnly: true },
  {
    re: /\b(?:ros|h2o2|superoxide)\b|活性氧|过氧化氢|超氧阴离子/i,
    id: 'mark-ros-burst',
    tip: 'Use as a ROS indicator and label the specific oxidant separately.'
  },
  {
    re: /\b(?:5mc|methyl|methylation|demethylation)\b|甲基化/i,
    id: 'mark-methyl',
    tip: 'Anchor a methyl mark to the target. Label removal separately for demethylation.'
  },
  {
    re: /\b(?:groel|groes|chaperonin|hsp60|cct|tric)\b|折叠桶/i,
    id: 'chaperonin-barrel-groel',
    tip: 'Adapt only for barrel chaperonins. Use the exact protein name as the label.'
  },
  {
    re: /\bmethyltransferase|甲基转移酶/i,
    id: 'dna-methyltransferase',
    tip: 'Use only as an enzyme silhouette. Do not infer substrate or activity from the icon.'
  },
  {
    re: /\b(?:mite|transposon)\b|转座子/i,
    id: 'transposon-ltr',
    tip: 'For a MITE use a custom DNA interval instead of implying LTRs.'
  },
  {
    re: /\b(?:[a-z]{2})?r?fnr\d*\b|ferredoxin|oxidoreductase|antioxidant enzyme|抗氧化酶|铁氧还蛋白/i,
    id: 'protein-domain-architecture',
    tip: 'Use an abstract protein shape and the requested label. Do not infer domain counts.'
  },
  {
    re: /\b(?:[a-z]{2})?(sos1|nhx\d*|chx\d*|cax\d*|nrt\d*|amt\d*|pht\d*|sultr\d*|hkt\d*|irt\d*|zip\d*|nramp\d*|ysl\d*)\b|\b(antiporter|symporter|cotransporter|exchanger|transporter|efflux|influx|uptake)\b|逆向转运|共转运|转运蛋白|外排|内流/i,
    id: 'cotransporter-symport-antiport',
    tip: 'Use data-strip-membrane="1". Draw ion arrows and labels separately, or set data-keep-flux="1" to retain the built-in annotation.'
  },
  {
    re: /\b(?:[a-z]{2})?(aha\d*)\b|\b(pm\s*h\+?\s*-?atpase|h\+?\s*-?atpase|proton\s*pump)\b|质子泵/i,
    id: 'proton-pump-atpase',
    tip: 'Use with data-strip-membrane="1" when embedding onto a custom or tiled membrane.'
  },
  {
    re: /\b(v-?atpase|v-?ppase|vacuolar\s*pump|tonoplast\s*pump)\b|液泡质子泵/i,
    id: 'v-atpase-vacuolar-pump',
    tip: 'Place directly on the vacuole tonoplast boundary.'
  },
  {
    re: /\b(?:[a-z]{2})?(cngc\d*|glr\d*|akt\d*|kat\d*|skor|gork|slac\d*|slah\d*|osca\d*|mca\d*)\b|\b(channel|ca2\+?\s*channel|k\+?\s*channel|cl-?\s*channel|ion\s*channel)\b|离子通道|钙通道|钾通道/i,
    id: 'ion-channel-gated',
    tip: 'Use data-strip-membrane="1". Draw ion arrows and labels separately, or set data-keep-flux="1" to retain the built-in annotation.'
  },
  {
    re: /\b(?:[a-z]{2})?(pip\d*|tip\d*|nip\d*)\b|\b(aquaporin|water\s*channel)\b|水通道/i,
    id: 'aquaporin-channel',
    tip: 'Use with data-strip-membrane="1" when embedding onto a plasma or vacuolar membrane.'
  },
  {
    re: /\b(?:[a-z]{2})?(abc[a-z]\d*|pdr\d*|mdr\d*)\b|\babc\s*transporter\b/i,
    id: 'abc-transporter',
    tip: 'Use with data-strip-membrane="1" when embedding onto a membrane.'
  },
  {
    re: /\b(?:[a-z]{2})?(pin\d*|aux1|lax\d*)\b|\bauxin\s*(?:efflux|influx|carrier|transporter)\b|生长素转运/i,
    id: 'pin-auxin-efflux-carrier',
    tip: 'Use with data-strip-membrane="1" when embedding onto a cell boundary.'
  },
  {
    re: /\b(?:[a-z]{2})?(fls2|bak1|bri1|efr|cerk1|feronia)\b|\b(rlk|lrr-?rlk|receptor\s*kinase|receptor)\b|受体激酶/i,
    id: 'receptor-kinase-lrr',
    tip: 'Use with data-strip-membrane="1" and add the specific receptor name externally.'
  },
  {
    re: /\b(?:[a-z]{2})?(mpk\d+|mkk\d+|snrk\d*|cipk\d*|cdpk\d*|cpk\d+|sos2|ost1|bin2)\b|\b(mapk|mapkk|kinase\s*cascade|kinase)\b|激酶|级联/i,
    id: 'mapk-kinase-cascade',
    tip: 'For a multi-step cascade use mapk-kinase-cascade; for a single kinase (e.g. SnRK2/SOS2/CIPK), draw a compact Mineral Plate teal/violet capsule with a mark-phospho pin.'
  },
  {
    re: /\b(?:[a-z]{2})?(myb\d+|nac\d+|wrky\d+|bzip\d+|bhlh\d+|erf\d+|dreb\d+|arf\d+|abf\d+|abi\d+|cbf\d+|hsf\d+|ein3|bzr1|bes1|pif\d+|hy5)\b|\b(tf|transcription\s*factor|mads|ap2)\b|转录因子/i,
    id: 'transcription-factor',
    tip: 'Place directly over a promoter/genomic-track in the nucleus and label the specific TF (upright) vs target gene (italic).'
  },
  {
    re: /\b(e3\s*ligase|scf|f-?box|ring\s*e3|ubiquitin\s*ligase|tir1|coi1|gid2|sly1)\b|泛素连接酶/i,
    id: 'scf-ubiquitin-ligase',
    tip: 'Pair with mark-ubiquitin and proteasome-26s for targeted protein degradation pathways.'
  },
  {
    re: /\b(ros|h2o2|superoxide|o2-|oxidative\s*stress|reactive\s*oxygen)\b|活性氧|氧化胁迫/i,
    id: 'mark-ros-burst',
    tip: 'Place near stress-affected organelles (chloroplast, mitochondrion, or plasma membrane RBOH) with an explicit ROS/H2O2 label.'
  },
  {
    re: /\b(phospho|phosphorylation|phosphate\s*group)\b|磷酸化/i,
    id: 'mark-phospho',
    tip: 'Attach directly onto target protein via data-anchor="x y" data-size="24".'
  },
  {
    re: /\b(ubiquitin|ubiquitination|polyubiquitin)\b|泛素化/i,
    id: 'mark-ubiquitin',
    tip: 'Attach directly onto target protein via data-anchor="x y" data-size="26".'
  },
  { re: /\bvacuole\b|液泡腔/i, id: 'vacuole', tip: CONTEXT_DOCK },
  { re: /\bnucleus\b|细胞核/i, id: 'nucleus', tip: CONTEXT_DOCK },
  { re: /\bplant[- ]cell\b|植物细胞/i, id: 'plant-cell-overview', tip: CONTEXT_DOCK },
  { re: /\banimal[- ]cell\b|动物细胞/i, id: 'animal-cell-overview', tip: CONTEXT_DOCK }
];

// Match the subject before a word that may describe its host or location.
// Keep missing organism names from falling back to a host, tool or drawing suggestion.
const UNAVAILABLE_ORGANISM = /\b(insects?|aphids?|beetles?|whitefl(?:y|ies)|fruit[- ]fl(?:y|ies)|drosophila|weevils?|caterpillars?|moths?|leafhoppers?)\b|昆虫|蚜虫|甲虫|果蝇|粉虱|叶蝉|毛毛虫/i;
const EQUIPMENT_VIEW = 'Show the requested open or closed state. Align the housing, hinge and working surfaces in one projection. Use a pale casing and readable recesses. Keep controls quiet and omit invented readings.';
const FRUIT_VIEW = 'Check the stalk insertion, shoulder and base. Use broad related peel colors, an irregular profile and sparse pores. Avoid gloss or a dark rim. Verify pigment against the subject.';
const PLANT_VIEW = 'Follow the growth axis and leaf insertions. Curve visible petioles into the stem with a shared tangent or tuck the far end behind it. Hide each leaf in turn and inspect the intact stem at 4×. Use continuous blades with tapering veins and gentle turns. Round tissue junctions and keep folds lighter than organ boundaries. Let loaded branches bend and leave space between grain clusters.';
const GERMINATION_VIEW = 'Verify the seed, grain or fruit outline and the pole of emergence. Round the margins around the emerging axis. Taper the root to a smooth tip. Keep shading shallow and reserve cellular texture for a magnified view. Avoid decorative cracks.';
const CUSTOM_ROLE_RULES = [
  { re: /\b(germinati(?:on|ng)|radicle|coleoptile)\b|萌发|发芽|胚根|胚芽鞘/i, family: 'earth', tone: 2, note: GERMINATION_VIEW },
  { re: /\b(multi[- ]?omics|feature matrix|deep learning|neural network|phenotype prediction)\b|多组学|特征矩阵|深度学习|神经网络|表型预测/i, family: 'blue', tone: 1, note: 'Label sample and feature axes. Show which observations correspond across modalities. Distinguish measured traits from predictions. Do not invent scores or imply causal effects.' },
  { re: /\b(plantlet|plant tissue culture|callus)\b|组培苗|愈伤组织|植物组织培养/i, family: 'green', tone: 1, note: 'Show the visible developmental stage. Keep the vessel, medium and plant material editable. Do not infer genotype, treatment or transformation status from morphology.' },
  { re: CBL_CIPK, family: 'blue', tone: 1, note: 'Use interlocking amber CBL/SOS3 calcium sensor and blue CIPK/SOS2 kinase lobes when paired. Dock near the cytosolic SOS1 tail if present.' },
  { re: DNA_READER, family: 'teal', tone: 1, note: READER_NOTE },
  { re: COCHAPERONE, family: 'violet', tone: 1, note: CHAPERONE_NOTE },
  { re: REDOX_ENZYME, family: 'teal', tone: 1, note: REDOX_NOTE },
  { re: /\b(dna|gene|promoter|exon|intron|chromatin|chromosome|locus|cis-?element|mrna|transcript)\b|基因|启动子|染色质/i, family: 'blue', tone: 1, note: 'DNA/gene/transcript module: blue fill with darker tonal blue outline; italicize gene symbols.' },
  { re: /\b(rna|ros|h2o2|stress|damage|inhibition|cleavage|pathogen|toxin|death|necrosis|apoptosis|hypoxia|heat|salt|drought)\b|胁迫|损伤|抑制|活性氧|病原/i, family: 'red', tone: 1, note: 'Stress/RNA/damage cue: soft mineral red fill with tonal red outline.' },
  { re: /\b(protein|kinase|phosphatase|enzyme|receptor|tf|factor|complex|sensor|chaperone|regulator|sos\d|snrk|pyl|pyr|pp2c|cbl|cipk|cam|calmodulin|g-?protein|ubiquitin)\b|蛋白|酶|受体|感应|因子/i, family: 'teal', tone: 1, note: 'Signaling protein/complex: clean rounded capsule or bilobed Mineral Plate shape in teal (or violet #ccc5d8/#4f4169 for partner subunit) with tonal outline.' },
  { re: /\b(ion|na\+|k\+|ca2\+|fe2\+|fe3\+|h\+|cl-|no3-|nh4\+|mg2\+|zn2\+|atp|adp|camp|cgmp|aba|iaa|auxin|ja|sa|ga|ethylene|br|hormone|metabolite|sugar|sucrose|proline|betaine|chelator|citrate|malate|mugineic|phytosiderophore|lipid|signal)\b|离子|激素|代谢|信号分子|铁|钙|钾|钠/i, family: 'yellow', tone: 1, note: 'Ion/hormone/small molecule: crisp circular badge or small pill in mineral yellow (or orange #e3caba/#834d2a for metal/PTM) with tonal outline and 6-7 pt bold text.' },
  { re: /\b(tube|plate|dish|beaker|flask|pipette|microscope|chamber|device|instrument|microcentrifuge|centrifuge|evaporator|spectrometer|incubator)\b|器皿|仪器|离心机|显微镜|蒸发仪/i, family: 'neutral', tone: 1, note: EQUIPMENT_VIEW },
  { re: /\b(chloroplast|stomata|guard\s*cell|mesophyll|photosynthesis)\b|气孔|保卫细胞|叶绿体|叶肉/i, family: 'green', tone: 1, note: 'Preserve compartment boundaries and orientation. Show the relevant tissue or organelle at a separate scale.' },
  { re: /\b(leaf|leaves|shoot|plant|seedling|canopy|crop|tree|panicle|spur|branch|rice|arabidopsis|wheat|maize)\b|叶|植株|果枝|树|稻穗|水稻/i, family: 'green', tone: 1, note: PLANT_VIEW },
  { re: /\b(fruits?|apples?|pomes?|pears?)\b|果实|苹果|梨果/i, family: 'red', tone: 1, note: FRUIT_VIEW },
  { re: /\b(root|soil|rhizosphere|xylem|bark|wood|seed|cortex|endodermis|casparian|stele|epidermis)\b|根|土|木质部|皮层|内皮层|凯氏带/i, family: 'earth', tone: 1, note: 'Root/soil/structural barrier: warm earth mineral fill with tonal earth outline.' },
  { re: /\b(gel|assay)\b|实验/i, family: 'neutral', tone: 1, note: 'Keep apparatus, sample identity and measurements distinct. Omit unverified results.' }
];

function drawingRule(subject) {
  return CUSTOM_ROLE_RULES.find(rule => rule.re.test(subject));
}

export const TOOL_DEFINITIONS = [
  {
    name: 'search_icons',
    title: 'Search svgcase Icons',
    description: 'Search 700+ scientific SVG elements (biology, omics, and AI/ML schematics) using standard English terms (preferred — translate Chinese/non-English terms into English first so newly added icons always match), icon IDs, aliases, #part IDs (prefix with #), category, kind, or tileability. Returns compact metadata including bbox, aspect ratio, palettes, and matched parts (no raw SVG paths).',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Concise standard English scientific query (translate Chinese/non-English user terms to English first, e.g. "chloroplast", "saline soil", "transformer encoder", "#thylakoid", "CRISPR Cas9"; Chinese fallback also supported). Omit to browse by filter.'
        },
        exclude_categories: EXCLUDE_CATEGORIES,
        category: {
          type: 'string',
          enum: CORE.CATEGORY_ORDER,
          description: 'Filter to one of the 9 canonical categories.'
        },
        kind: {
          type: 'string',
          enum: ['base', 'complex', 'variant'],
          description: 'Filter by structural kind. Use detail for the level of visual detail.'
        },
        ...SERIES_FILTERS,
        detail: DETAIL_FILTER,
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
        exclude_categories: EXCLUDE_CATEGORIES,
        ...SERIES_FILTERS,
        detail: DETAIL_FILTER,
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
    description: 'Inspect 1 to 8 icons for scope, parts, palettes, relations, ports, bounds and attribution. Use series_members to switch stage or form. Reviewed illustrations list removable groups in illustration.hide and direct color targets in illustration.recolor. Other parts may be selection groups whose children have separate colors. Unknown IDs return suggestions.',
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
          description: 'Optional map of SVG part #id -> #rrggbb hex fill/stroke override; tonal outlines are computed automatically. Unknown IDs are skipped and returned in unknown_parts. matched_parts reports existing targets, including no-ops.'
        },
        hide_parts: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional list of SVG part #ids to omit before rendering (e.g. ["pm-left","pm-right"] or built-in text IDs).'
        },
        harmonize_tokens: { type: 'boolean', description: 'Preserve exact Mineral role and material colors. Map other fills to role tokens before explicit overrides.' },
        strip_schematic: { type: 'boolean', description: 'Hide showcase cargo, labels and badges while retaining membrane stubs.' },
        keep_flux: { type: 'boolean', description: 'Retain built-in schematic flux arrows and labels when stripping the membrane.' },
        strip_membrane: {
          type: 'boolean',
          default: false,
          description: 'Remove membrane stubs, schematic flux arrows and badges for clean structural placement.'
        },
        text_overrides: {
          type: 'object',
          additionalProperties: { type: 'string' },
          description: 'Optional map of built-in <text> #id -> replacement label string (empty string "" removes the text node).'
        },
        tiles: {
          type: 'integer',
          minimum: 1,
          maximum: 4,
          default: 1,
          description: 'Seamless repeat count (1..4) for tileable icons declaring meta.tiling.'
        },
        fit: {
          type: 'string',
          enum: ['canvas', 'bbox'],
          default: 'canvas',
          description: '"canvas" keeps the original artboard. "bbox" fits the visible artwork with a small stroke margin and returns viewBox, width and height even for a group fragment. Coordinates stay unchanged. Replacement label bounds are conservative estimates.'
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
          description: 'Carry credit and every third-party attribution line into the figure caption. Set false to omit both fields.'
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
        harmonize_tokens: { type: 'boolean', description: 'Preserve exact Mineral role and material colors. Map other fills to role tokens before explicit overrides.' },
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
    description: 'Inspect catalog categories & counts, all tileable strips, composable port families (genomic tracks, lipid bilayers, soil/plant strips, anchor marks), or the Mineral Plate role and material color tables.',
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
    description: 'Validate a custom-drawn SVG against Mineral Plate design rules (XML, forbidden tags, coordinate precision, kebab-case IDs, label tiers, Mineral token audit) OR compute exact B2 tonal outline hexes / A2 Mineral token snaps for arbitrary colors.',
    inputSchema: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['validate', 'tonal_outline', 'snap_tokens', 'provenance'],
          default: 'validate',
          description: '"validate" checks an SVG document; "tonal_outline" computes B2 stroke hexes for given fill colors; "snap_tokens" preserves exact tokens and maps other hex colors to role tokens; "provenance" checks an optional meta.provenance array (traced-adapted sources must be CC0, public domain, or CC BY).'
        },
        provenance: {
          type: 'array',
          items: { type: 'object' },
          description: 'meta.provenance records to check (required when mode="provenance"): { title, doi | url, rightsHolder, license, handling: "faithful-restoration" | "traced-adapted" | "redrawn-from-reference", figure, version? }.'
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
    description: 'Full normative visual language for svgcase: canvas fill, 4-tone mono, role and material tokens, B2 tonal outlines, detail density, ports, and scientific benchmarks.',
    mimeType: 'text/markdown'
  },
  {
    uri: 'svgcase://catalog/tokens',
    name: 'mineral-tokens',
    title: 'Mineral Plate Role and Material Colors',
    description: 'Machine-readable JSON of the role and material colors, biological role mapping, and B2 tonal outline formula.',
    mimeType: 'application/json'
  },
  {
    uri: 'svgcase://catalog/categories',
    name: 'catalog-categories',
    title: 'svgcase Categories & Statistics',
    description: 'JSON summary of the 9 canonical categories, element counts, tileable strips, and port families.',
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
      { name: 'edition', description: '"mono" (canonical source) or "color".', required: false },
      { name: 'detail', description: 'Use "basic" for small placements or "detailed" for focal artwork. Omit to infer from use.', required: false },
      { name: 'brief', description: 'Optional state, view, target size, evidence and edits the drawing must support.', required: false }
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

// The immutable generated catalog can share lookup maps and postings across
// origins. Dynamic loaders still rebuild their own state on TTL expiry.
const prepared = new WeakMap();

function catalogState(index, fallback) {
  const manifest = index?.icons?.length ? index.icons.map(ic => ({
    id: ic.id, name: ic.name, kind: ic.kind, categories: [ic.category],
    aliases: ic.aliases || [],
    ...(ic.series ? { series: ic.series, detail: ic.illustration?.detail } : {}),
    ...(ic.tiling ? { tiling: ic.tiling } : {})
  })) : fallback;
  return {
    version: index?.version || CORE.VERSION,
    manifest,
    manifestById: new Map(manifest.map(item => [item.id, item])),
    mcpIndex: index || { version: CORE.VERSION, count: manifest.length, icons: [] },
    mcpById: new Map((index?.icons || []).map(item => [item.id, item]))
  };
}

export function prepareBundledIndex(index, search) {
  if (prepared.has(index)) return;
  // Card, overview, details and rendering need no search documents.
  prepared.set(index, { state: catalogState(index, []), search, docs: null });
}

const DEFAULT_INDEX_TTL_MS = 10 * 60 * 1000;

export function createSvgcaseMcpServer(loader, options = {}) {
  const indexTtlMs = options && typeof options.indexTtlMs === 'number'
    ? options.indexTtlMs
    : DEFAULT_INDEX_TTL_MS;
  const recent = new Map();
  let catalogPromise = null;
  let catalogLoadedAt = 0;
  let searchPromise = null;
  let searchLoadedAt = 0;

  // Coalesce concurrent reads across tools, resources and figure slots.
  // Completed values belong to the loader and follow its own cache policy.
  const pending = new Map();
  function loadAsset(method, id) {
    const key = method + ':' + id;
    if (!pending.has(key)) {
      const read = Promise.resolve().then(() => loader[method](id));
      pending.set(key, read.finally(() => pending.delete(key)));
    }
    return pending.get(key);
  }

  async function ensureCatalogIndex() {
    const now = Date.now();
    if (catalogPromise && indexTtlMs > 0 && catalogLoadedAt > 0 && (now - catalogLoadedAt) >= indexTtlMs) {
      catalogPromise = null;
      searchPromise = null;
    }
    if (!catalogPromise) {
      recent.clear();
      catalogLoadedAt = now;
      catalogPromise = (async () => {
        const mcpIndex = await loader.getMcpIndex();
        const bundled = prepared.get(mcpIndex);
        if (bundled) return bundled.state;
        const fallback = mcpIndex?.icons?.length ? [] : await loader.getManifest();
        return catalogState(mcpIndex, fallback || []);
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
        const bundled = prepared.get(cat.mcpIndex);
        const searchDocs = bundled && bundled.search === searchIndex
          ? (bundled.docs ??= CORE.buildSearchDocs(cat.manifest, searchIndex, { lazy: true }))
          : loader.getSearchDocs?.(searchIndex) ?? CORE.buildSearchDocs(cat.manifest, searchIndex, { lazy: true });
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

  function classifyMatchQuality(score) {
    if (score >= 900) return 'exact';
    if (score >= 420) return 'strong';
    if (score >= 160) return 'partial';
    return 'weak';
  }

  function inferViewKind(mcp, item) {
    if (mcp?.illustration?.view) return mcp.illustration.view;
    const id = item.id || '';
    const txt = `${item.name || ''} ${(mcp && mcp.summary) || ''}`.toLowerCase();
    if (/top-down|top view|rosette|petri-dish-top|tray-plug|96well/.test(id + ' ' + txt)) return 'top-down';
    if (/cross-section|transverse section/.test(id + ' ' + txt)) return 'cross-section';
    if (/longitudinal/.test(id + ' ' + txt)) return 'longitudinal-section';
    if (mcp && (mcp.portFamily === 'soil-strip' || mcp.portFamily === 'plant-strip')) return 'side-cutaway';
    if (item.categories && item.categories[0] === 'plants-crops' && /(bolting|seedling|plant|shoot|nicotiana)/.test(id)) return 'side-profile';
    return '';
  }

  function computeTiledAspects(mcp, item) {
    const tiling = item.tiling || (mcp && mcp.tiling);
    if (!tiling) return null;
    const bb = (mcp && mcp.bbox) || [20, 20, 236, 236];
    const bw = Math.max(1, bb[2] - bb[0]);
    const bh = Math.max(1, bb[3] - bb[1]);
    const isY = tiling.axis === 'y';
    const out = {};
    for (let t = 1; t <= 4; t++) {
      const tw = isY ? bw : bw + (t - 1) * tiling.step;
      const th = isY ? bh + (t - 1) * tiling.step : bh;
      out[String(t)] = Number((tw / th).toFixed(2));
    }
    return out;
  }

  function inferMissingGuidance(query, idxState, excluded = []) {
    const q = String(query || '').trim();
    if (UNAVAILABLE_ORGANISM.test(q)) {
      return { advice: 'No matching organism is available. Leave the subject unresolved and avoid substituting its host or an unrelated species.' };
    }
    const out = {};
    for (const rule of ARCHETYPE_RULES) {
      if (!rule.re.test(q)) continue;
      if (rule.customOnly) break;
      const item = idxState.manifestById.get(rule.id);
      if (item && !excluded.includes(item.categories[0])) {
        const entry = idxState.mcpById.get(rule.id);
        out.archetype = {
          id: rule.id,
          name: entry ? entry.name : rule.id,
          category: item.categories[0],
          ...(CONTEXT_ICONS.has(rule.id) ? { usageRole: 'context-organelle', dock: CONTEXT_DOCK } : {}),
          ...(entry ? { aspect: entry.aspect, strippedAspect: entry.strippedAspect, portFamily: entry.portFamily, palettes: entry.palettes } : {}),
          ...(entry && entry.textIds ? { textIds: entry.textIds } : {}),
          ...membraneGeometry(entry),
          ...(entry?.hasMembraneStubs ? { dock: dockHintFor(entry, item) } : {}),
          tip: rule.tip
        };
        break;
      }
    }
    const roleRule = drawingRule(q);
    const family = roleRule ? roleRule.family : 'teal';
    const fill = CORE.MINERAL_TOKENS[family][roleRule ? roleRule.tone : 1];
    out.custom_mineral_plate = {
      action: 'draw_custom_mineral_plate',
      family,
      fill,
      stroke: CORE.tonalOutline(fill),
      note: roleRule?.note || FIGURE_DIRECTION
    };
    return out;
  }

  function dockHintFor(mcp, item, view) {
    const pf = mcp && mcp.portFamily;
    const id = item.id || '';
    const bb = (mcp && mcp.bbox) || [18, 18, 238, 238];
    const bh = Math.max(1, bb[3] - bb[1]);
    if (CONTEXT_ICONS.has(id)) return CONTEXT_DOCK;
    if (mcp?.canHideRoots && mcp.illustration?.view === 'side-profile') {
      return 'Align the stem base to the soil surface, with roots below it. Root depth varies by stage. Hide roots for a shoot-only view.';
    }
    if (pf === 'soil-strip' || id.startsWith('soil-')) {
      const surfPct = Math.round(Math.max(0.05, Math.min(0.45, (84 - bb[1]) / bh)) * 100);
      const ta = computeTiledAspects(mcp, item);
      const aspTxt = ta ? ` (bbox aspect 1x=${ta['1']}, 2x=${ta['2']}, 3x=${ta['3']}, 4x=${ta['4']})` : '';
      const soil = /^soil-(saline|saline-alkali|alkaline)$/.test(id)
        ? ' In svguest mechanisms use data-tiles="2" data-strip-badges="1" for fine peds and crystals without oversized ion badges.' : '';
      return `soil top horizon sits at ~${surfPct}% down data-box${aspTxt}; draw soil first and overlap vertical plant root zone. ${SOIL_DOCK}${soil}`;
    }
    if (pf === 'plant-strip') {
      const surfPct = Math.round(Math.max(0.45, Math.min(0.88, (174 - bb[1]) / bh)) * 100);
      return `includes built-in ground horizon at ~${surfPct}% down data-box (bottom ~${100 - surfPct}% is soil/roots); use standalone or tile 2x-4x`;
    }
    if (mcp?.strippedBbox && Number.isFinite(mcp.membraneY)) {
      const { bandPct, bandPctFlipY, nativeCytosolSide } = mcp;
      return `data-strip-membrane="1" removes stubs, flux arrows and badges. In svguest use data-membrane-y="<center_y>" (vertical band: data-membrane-x="<center_x>") and data-cytosol="down|up|left|right" to orient and snap. Native cytosol ${nativeCytosolSide}, bandPct=${bandPct}% from top, data-flip="y" bandPctFlipY=${bandPctFlipY}%.`;
    }
    if (pf === 'lipid-bilayer') {
      if (id === 'membrane-bilayer') {
        const ta = computeTiledAspects(mcp, item);
        const aspTxt = ta ? ` (bbox aspect 1x=${ta['1']}, 2x=${ta['2']}, 3x=${ta['3']}, 4x=${ta['4']})` : '';
        return `tileable phospholipid bilayer (step 208, 1x-4x${aspTxt}); spans y=41%..59% of 256-canvas (or 100% height in default data-fit="bbox"); draw BEFORE transmembrane proteins and add data-strip-membrane="1" on overlaid proteins`;
      }
      return 'transmembrane complex spanning y=41%..59% of 256-canvas; align across membrane-bilayer centerline using matching y/height and data-fit="canvas"';
    }
    if (pf === 'genomic-track') {
      return 'DNA backbone locked at y=50% of 256-canvas; use data-fit="canvas" with identical y/height and horizontal pitch = 0.8125 * boxHeight';
    }
    if (pf === 'anchor-mark') {
      const ap = mcp && mcp.relations && mcp.relations.anchorPort;
      if (ap && typeof ap.x === 'number' && typeof ap.y === 'number') {
        return `attachable mark pin (anchor at x=${ap.x}, y=${ap.y}); use data-anchor="x y" data-size="h" to snap pin tip directly onto target coordinate`;
      }
      return 'attachable mark pin; dock stem tip directly onto target site';
    }
    if (id === 'chloroplast' || id === 'nucleus-nuclear-pore') {
      return 'detailed organelle/cell icon ideal for compact schematic context; if mounting multiple custom transmembrane proteins or dense internal pathways across its boundary, draw a clean custom Mineral Plate compartment contour and embed stripped svgcase proteins along it instead of forcing overlapping stamps';
    }
    // An explicit view alone does not identify a rooted plant or a rosette (e.g. a fruiting spur).
    if (mcp?.illustration) return '';
    if (view === 'top-down' && item.categories && item.categories[0] === 'plants-crops') {
      return 'top-down orthographic rosette view (no visible root profile); use for top-down phenotype/canopy panels — do NOT embed into a side-view soil cutaway (use arabidopsis-bolting or plant-* strips for soil-root scenes)';
    }
    if (item.categories && item.categories[0] === 'plants-crops' && view === 'side-profile' && !/(seed-|floral-|leaf-|fruit|kernel|ear|pod|berry|cross-section|rosette)/.test(id)) {
      return 'vertical whole plant with stem base at ~78% down box and roots in bottom ~22%; align stem base flush with soil top horizon so roots extend DOWN INTO soil (for cellular mechanisms, keep macro plant-in-soil compact and bridge to the cell via a dashed zoom callout)';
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
    const view = inferViewKind(mcp, item);
    if (view) out.view = view;
    if (item.series) out.series = item.series;
    if (mcp?.illustration) {
      const { family, detail, role } = mcp.illustration;
      out.illustration = { family, detail, role };
    }
    if (item.tiling) {
      out.tiling = item.tiling;
      const ta = computeTiledAspects(mcp, item);
      if (ta) out.tiledAspects = ta;
    }
    if (mcp && mcp.portFamily) out.portFamily = mcp.portFamily;
    if (mcp?.hasMembraneStubs) Object.assign(out, membraneGeometry(mcp));
    if (mcp && Array.isArray(mcp.texts) && mcp.texts.length) out.texts = mcp.texts;
    if (mcp && mcp.textIds && Object.keys(mcp.textIds).length) out.textIds = mcp.textIds;
    if (mcp && mcp.relations && mcp.relations.anchorPort) {
      const ap = mcp.relations.anchorPort;
      const bb = out.bbox;
      out.anchorPort = ap;
      out.anchorNorm = [
        Number(((ap.x - bb[0]) / Math.max(1, bb[2] - bb[0])).toFixed(3)),
        Number(((ap.y - bb[1]) / Math.max(1, bb[3] - bb[1])).toFixed(3))
      ];
    }
    if (mcp && mcp.relations) {
      const rel = {};
      let hasRel = false;
      const keys = ['pairsWith', 'attachesTo', 'acceptsMarks', 'docksInto', 'formsComplexes'];
      if (mcp.illustration) keys.push('matchedViews');
      for (const rk of keys) {
        if (Array.isArray(mcp.relations[rk]) && mcp.relations[rk].length) {
          rel[rk] = mcp.relations[rk].slice(0, 4);
          hasRel = true;
        }
      }
      if (rel.pairsWith) out.pairsWith = rel.pairsWith;
      if (hasRel) out.relations = rel;
    }
    const dock = dockHintFor(mcp, item, view);
    if (dock) out.dock = dock;
    Object.assign(out, assemblyInfo(mcp));
    if (CONTEXT_ICONS.has(item.id)) out.usageRole = 'context-organelle';
    if (matchInfo) {
      out.score = matchInfo.score;
      out.match_quality = classifyMatchQuality(matchInfo.score);
      out.match_source = matchInfo.badgeSource;
      if (matchInfo.matchedParts && matchInfo.matchedParts.length) {
        out.matched_parts = matchInfo.matchedParts.slice(0, 6);
      }
    }
    return out;
  }

  async function runSearch(args = {}) {
    const detail = args.detail;
    if (detail !== undefined && !DETAIL_FILTER.enum.includes(detail)) {
      throw new Error('detail must be "basic" or "detailed"');
    }
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    const idxState = query ? await ensureIndex() : await ensureCatalogIndex();
    const category = args.category && CORE.CATEGORY_ORDER.includes(args.category) ? args.category : 'all';
    const excluded = Array.isArray(args.exclude_categories)
      ? CORE.CATEGORY_ORDER.filter(cat => args.exclude_categories.includes(cat)) : [];
    const kind = args.kind || null;
    const filters = Object.keys(SERIES_FILTERS).filter(key => args[key] !== undefined);
    for (const key of filters) {
      if (typeof args[key] !== 'string' || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(args[key])) {
        throw new Error(key + ' must be a lowercase slug');
      }
    }
    const tileableOnly = Boolean(args.tileable_only);
    const limit = Math.max(1, Math.min(25, Number(args.limit) || 10));
    const offset = Math.max(0, Number(args.offset) || 0);

    const key = JSON.stringify([idxState.version, query, category, excluded, kind, detail, args.series, args.stage, args.form, tileableOnly, limit, offset]);
    if (recent.has(key)) {
      const hit = recent.get(key);
      recent.delete(key);
      recent.set(key, hit);
      return hit;
    }
    const mixed = /[\u3400-\u9fff]/.test(query);
    let terms = query;
    if (mixed && !CORE.plantIntent(query)) {
      const glossary = CORE.extractZhBioHits(query);
      const english = (query.match(/[a-z0-9][a-z0-9+_-]*/gi) || [])
        .filter(term => !glossary.some(hit => hit.includes(term.toLowerCase())));
      if (glossary.length) terms = [...new Set([...english, ...glossary])].join(' ');
    }
    const vacuolarPump = !query.includes('#') && VACUOLAR_PUMP.test(query);
    if (vacuolarPump) terms = 'v-atpase';
    const { items, matchById } = query
      ? CORE.filterSearchItems(idxState.manifest, idxState.searchDocs, terms, category, mixed, excluded)
      : { items: idxState.manifest.filter(it => category === 'all' || it.categories.includes(category)), matchById: new Map() };

    const reader = DNA_READER.test(query);
    const dnaMark = !/\b(?:rna|mrna|m6a|yth)\b/i.test(query) &&
      (reader || /5mc|dna.*methyl|甲基化|^methylation$/i.test(query));
    const customProtein = CBL_CIPK.test(query) || COCHAPERONE.test(query) || (REDOX_ENZYME.test(query) && !/\b(?:soybean|pea|bean|seed|canola|rapeseed|oilseed rape) pod\b/i.test(query));
    // A named protein is not interchangeable with a related pathway or its host.
    const proteinOnly = customProtein && !/\b(?:assay|protocol|workflow|kit|pathway|cycle|reaction|complex)\b/i.test(query);
    const exactId = query.toLowerCase().replace(/\s+/g, '-');
    const candidates = UNAVAILABLE_ORGANISM.test(query) ? [] : items.filter(it => {
      if (vacuolarPump && it.id !== 'v-atpase-vacuolar-pump') return false;
      if (it.id === 'calmodulin-ca2' && CBL_CIPK.test(query)) return false;
      if (proteinOnly && it.id !== exactId && it.name.toLowerCase() !== query.toLowerCase()) return false;
      if (excluded.includes(it.categories[0])) return false;
      if (dnaMark && it.id.startsWith('rna-')) return false;
      if (reader && !/^(dna-5mc-site|mark-methyl)$/.test(it.id)) return false;
      if (customProtein && /^(?:chaperonin-barrel-groel|coip-protein-complex|protein-heterodimer-complex|y2h-interaction-complex|bifc-split-yfp)$/.test(it.id)) return false;
      if (kind && it.kind !== kind) return false;
      if (filters.some(key => it.series?.[key === 'series' ? 'id' : key] !== args[key])) return false;
      if (tileableOnly && !it.tiling) return false;
      return true;
    });
    if (args.series && !query) candidates.sort(CORE.compareSeries);
    const filtered = detail
      ? candidates.filter(it => idxState.mcpById.get(it.id)?.illustration?.detail === detail)
      : candidates;
    const page = filtered.slice(offset, offset + limit).map(it => compactSearchHit(idxState, it, matchById.get(it.id)));

    const expanded = query
      ? Array.from(new Set(CORE.parseSearchQuery(query).flatMap(g => g.variants))).slice(0, 12)
      : [];

    const topScore = page.length && typeof page[0].score === 'number' ? page[0].score : 0;
    let missingGuidance = null;
    if (query && !filtered.length && detail && candidates.length && matchById.get(candidates[0].id)?.score >= 180) {
      missingGuidance = {
        retry_without_detail: true,
        advice: 'Search again without detail to inspect other levels and untagged assets before drawing a replacement.'
      };
    } else if (query && (!page.length || topScore < 180 || customProtein || reader)) {
      missingGuidance = inferMissingGuidance(query, idxState, excluded);
    }

    const result = {
      total: filtered.length,
      returned: page.length,
      offset,
      ...(query ? { query, query_expanded: expanded } : {}),
      results: page,
      ...(missingGuidance ? { missing_guidance: missingGuidance } : {})
    };
    recent.set(key, result);
    if (recent.size > 256) recent.delete(recent.keys().next().value);
    return result;
  }

  async function runBatchSearch(args = {}) {
    const queries = Array.isArray(args.queries)
      ? Array.from(new Set(args.queries.map(q => String(q || '').trim()).filter(Boolean))).slice(0, 15)
      : [];
    if (!queries.length) {
      throw new Error('queries must be a non-empty array of search strings');
    }
    const limitPer = Math.max(1, Math.min(8, Number(args.limit_per_query) || 3));
    const category = args.category;
    const out = Object.create(null);
    const unmatched = [];
    for (const q of queries) {
      const res = await runSearch({ query: q, category, exclude_categories: args.exclude_categories,
        series: args.series, stage: args.stage, form: args.form, detail: args.detail, limit: limitPer, offset: 0 });
      const topScore = res.results.length && typeof res.results[0].score === 'number' ? res.results[0].score : 0;
      const quality = res.results.length ? classifyMatchQuality(topScore) : 'none';
      const entry = {
        total: res.total,
        match_quality: quality,
        hits: res.results
      };
      if (res.missing_guidance) {
        unmatched.push(q);
        entry.missing_guidance = res.missing_guidance;
      }
      out[q] = entry;
    }
    return {
      count: queries.length,
      results_by_query: out,
      missing_guidance: unmatched.map(query => ({ query, ...out[query].missing_guidance })),
      ...(unmatched.length ? { unmatched_queries: unmatched } : {})
    };
  }

  async function runGetDetails(args = {}) {
    const idxState = await ensureCatalogIndex();
    const rawIds = Array.isArray(args.ids) ? args.ids : (typeof args.id === 'string' ? [args.id] : []);
    const ids = rawIds.map(s => CORE.canonicalIconId(String(s || '').trim())).filter(Boolean).slice(0, 8);
    if (!ids.length) {
      throw new Error('ids must be a non-empty array of icon IDs');
    }
    // At most eight reads. Keep input order and duplicate IDs in the result.
    const metadata = await Promise.all(ids.map(id =>
      idxState.manifestById.has(id) ? loadAsset('getMeta', id) : null
    ));
    const icons = [];
    const not_found = [];
    for (const [i, id] of ids.entries()) {
      const item = idxState.manifestById.get(id);
      if (!item) {
        const fuzzy = await runSearch({ query: id.replace(/-/g, ' '), limit: 3 });
        not_found.push({
          id,
          did_you_mean: fuzzy.results.map(r => ({ id: r.id, name: r.name, score: r.score }))
        });
        continue;
      }
      const meta = metadata[i];
      const mcp = idxState.mcpById.get(id);
      if (!meta) {
        not_found.push({ id, did_you_mean: [] });
        continue;
      }
      const view = meta.illustration?.view || inferViewKind(mcp, item);
      const dock = dockHintFor(mcp, item, view);
      const tiledAspects = meta.tiling ? computeTiledAspects(mcp, item) : null;
      const partKeys = new Set(Object.keys((meta.description && meta.description.parts) || {}));
      const detailPalettes = (meta.palettes || []).map(pal => {
        const entries = pal && pal.fills && typeof pal.fills === 'object' ? Object.entries(pal.fills) : [];
        if (entries.length <= 120) return pal;
        const namedFills = {};
        for (const [k, v] of entries) {
          if (partKeys.has(k)) namedFills[k] = v;
        }
        const uniqueColors = Array.from(new Set(entries.map(([, v]) => String(v).toLowerCase())));
        return {
          id: pal.id,
          name: pal.name,
          rationale: pal.rationale,
          fills: namedFills,
          fillsTruncated: true,
          fillCount: entries.length,
          uniqueColorCount: uniqueColors.length,
          sampleColors: uniqueColors.slice(0, 16)
        };
      });
      icons.push({
        id: meta.id,
        name: meta.name,
        kind: meta.kind,
        category: meta.categories[0],
        ...(meta.illustration ? { illustration: meta.illustration } : {}),
        ...(meta.series ? {
          series: meta.series,
          series_members: idxState.manifest.filter(it => it.series?.id === meta.series.id).sort(CORE.compareSeries).map(it => ({
            id: it.id,
            ...(it.series.stage ? { stage: it.series.stage } : {}),
            ...(it.series.form ? { form: it.series.form } : {}),
            ...(it.detail ? { detail: it.detail } : {})
          }))
        } : {}),
        ...assemblyInfo(mcp),
        ...(CONTEXT_ICONS.has(meta.id) ? { usageRole: 'context-organelle' } : {}),
        aliases: meta.aliases,
        bbox: mcp ? mcp.bbox : [18, 18, 238, 238],
        aspect: mcp ? mcp.aspect : 1,
        ...(view ? { view } : {}),
        ...(mcp && mcp.portFamily ? { portFamily: mcp.portFamily } : {}),
        ...membraneGeometry(mcp),
        ...(mcp && Array.isArray(mcp.texts) && mcp.texts.length ? { texts: mcp.texts } : {}),
        ...(mcp && mcp.textIds && Object.keys(mcp.textIds).length ? { textIds: mcp.textIds } : {}),
        ...(dock ? { dock } : {}),
        ...(meta.tiling ? { tiling: meta.tiling } : {}),
        ...(tiledAspects ? { tiledAspects } : {}),
        biology: meta.description.biology,
        scope: meta.description.scope,
        parts: meta.description.parts,
        palettes: detailPalettes,
        ...(meta.relations ? { relations: meta.relations } : {}),
        ...(Array.isArray(meta.provenance) && meta.provenance.length ? { provenance: meta.provenance } : {}),
        ...(mcp && Array.isArray(mcp.attribution) && mcp.attribution.length ? { attribution: [...new Set(mcp.attribution)] } : {})
      });
    }
    return { icons, ...(not_found.length ? { not_found } : {}) };
  }

  function applyPartAndTextMutations(svgText, hideSet, textOverrides) {
    if ((!hideSet || !hideSet.size) && (!textOverrides || !Object.keys(textOverrides).length)) {
      return svgText;
    }
    const root = CORE.parseSvgTree(svgText);
    if (!root) return svgText;
    function filterNode(node) {
      if (!node.children) return;
      for (let i = node.children.length - 1; i >= 0; i--) {
        const ch = node.children[i];
        if (ch.type !== 'element') continue;
        const eid = CORE.getAttr(ch, 'id') || '';
        const baseId = CORE.stripTileSuffix(eid);
        if (hideSet && (hideSet.has(eid) || hideSet.has(baseId))) {
          node.children.splice(i, 1);
          continue;
        }
        if (ch.tag.toLowerCase() === 'text' && textOverrides) {
          const hasKey = Object.prototype.hasOwnProperty.call(textOverrides, eid)
            ? eid
            : (Object.prototype.hasOwnProperty.call(textOverrides, baseId) ? baseId : null);
          if (hasKey !== null) {
            const nextTxt = String(textOverrides[hasKey] ?? '').trim();
            if (!nextTxt) {
              node.children.splice(i, 1);
              continue;
            }
            ch.children = [{ type: 'text', raw: CORE.escHtml(nextTxt) }];
          }
        }
        filterNode(ch);
      }
    }
    filterNode(root);
    return CORE.serializeSvgNode(root) + '\n';
  }

  async function runRenderIcon(args = {}) {
    const fit = args.fit === undefined ? 'canvas' : args.fit;
    if (fit !== 'canvas' && fit !== 'bbox') throw new Error('fit must be "canvas" or "bbox"');
    const idxState = await ensureCatalogIndex();
    const requested = String(args.id || '').trim();
    const id = CORE.canonicalIconId(requested);
    args = resolveLegacyEdits(requested, args);
    const item = idxState.manifestById.get(id);
    if (!ID_RE.test(id) || !item) {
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
    const hideSet = assemblyHidden(idxState.mcpById.get(id), args.strip_membrane, args.strip_schematic, args.keep_flux);
    if (Array.isArray(args.hide_parts)) {
      for (const pid of args.hide_parts) {
        const clean = String(pid || '').trim();
        if (clean) hideSet.add(clean);
      }
    }
    const textOverrides = args.text_overrides && typeof args.text_overrides === 'object' && !Array.isArray(args.text_overrides)
      ? args.text_overrides
      : null;

    const [graySvg, meta] = await Promise.all([
      loadAsset('getGraySvg', id),
      // Mono overrides use explicit fills. Only color needs palette metadata.
      edition === 'mono' ? item : loadAsset('getMeta', id)
    ]);
    if (!graySvg || !meta) {
      throw new Error(`Failed to load assets for icon "${id}"`);
    }

    const mcp = idxState.mcpById.get(id);
    const reqTiles = Math.max(1, Math.min(4, Math.floor(Number(args.tiles)) || 1));
    const tiles = meta.tiling ? reqTiles : 1;

    let svg = graySvg;
    let usedPalette = 'gray';
    let warning;
    const overrides = args.overrides && typeof args.overrides === 'object' && !Array.isArray(args.overrides)
      ? args.overrides
      : null;

    const unknownParts = [];
    const matchedParts = [];
    if (edition === 'color' || overrides) {
      let basePal = null;
      if (edition === 'color') {
        if (args.palette) {
          basePal = meta.palettes.find(p => p.id === args.palette) || null;
          if (!basePal) {
            basePal = meta.palettes[0];
            warning = `Unknown palette "${args.palette}"; fell back to "${basePal.id}"`;
          }
        } else {
          basePal = meta.palettes[0];
        }
        usedPalette = basePal.id;
      }

      const mergedFills = Object.assign({}, basePal ? basePal.fills : {});
      if (args.harmonize_tokens) {
        for (const [part, hex] of Object.entries(mergedFills)) {
          mergedFills[part] = CORE.remapToMineralToken(hex).token || hex;
        }
      }
      if (overrides) {
        // Use the same tree as the palette engine, including unlabeled internal parts.
        const targets = new Set();
        CORE.walkElements(CORE.parseSvgTree(graySvg), el => {
          const part = CORE.getAttr(el, 'id');
          if (part) targets.add(part);
        });
        for (const [partId, hexVal] of Object.entries(overrides)) {
          const hx = String(hexVal || '').trim().toLowerCase();
          if (!HEX6_RE.test(hx)) {
            throw new Error(`Invalid hex override for #${partId}: "${hexVal}" (expected #rrggbb)`);
          }
          if (!targets.has(partId)) {
            unknownParts.push(partId);
            continue;
          }
          matchedParts.push(partId);
          mergedFills[partId] = hx;
        }
        if (unknownParts.length) {
          warning = [warning, 'Unknown override parts skipped: ' + unknownParts.join(', ')].filter(Boolean).join('. ');
        }
        if (edition === 'mono' && matchedParts.length) usedPalette = 'custom';
      }

      if (!args.harmonize_tokens && !overrides && edition === 'color' && basePal.id === meta.palettes[0].id && typeof loader.getColorSvg === 'function') {
        svg = (await loadAsset('getColorSvg', id)) || CORE.applyPaletteToSvg(graySvg, mergedFills);
      } else {
        svg = CORE.applyPaletteToSvg(graySvg, mergedFills);
      }
    }

    if (tiles > 1 && meta.tiling) {
      svg = CORE.composeTiledSvg(svg, meta.tiling, tiles);
    }

    if (hideSet.size || textOverrides) {
      svg = applyPartAndTextMutations(svg, hideSet, textOverrides);
    }

    const isY = meta.tiling && meta.tiling.axis === 'y';
    const step = meta.tiling?.step || 0;
    const dx = isY ? 0 : step;
    const dy = isY ? step : 0;
    let width = 256 + (tiles - 1) * dx;
    let height = 256 + (tiles - 1) * dy;
    let viewBox = `0 0 ${width} ${height}`;
    const sourceBox = (args.strip_membrane && mcp?.strippedBbox) || mcp?.bbox || [18, 18, 238, 238];
    let effBbox;
    if (fit === 'bbox') {
      // The measured leaf boxes are in the source coordinate system. Match
      // the renderer's per-tile removals before taking their translated union.
      const root = CORE.parseSvgTree(svg);
      function include([left, top, right, bottom], tile) {
        const x = tile * dx, y = tile * dy;
        if (!effBbox) effBbox = [left + x, top + y, right + x, bottom + y];
        else effBbox = [Math.min(effBbox[0], left + x), Math.min(effBbox[1], top + y),
          Math.max(effBbox[2], right + x), Math.max(effBbox[3], bottom + y)];
      }
      for (let i = 0; i < tiles; i++) {
        const hidden = new Set(hideSet);
        const suffix = tiles > 1 ? '-t' + (i + 1) : '';
        if (suffix) {
          for (const key of hideSet) if (key.endsWith(suffix)) hidden.add(CORE.stripTileSuffix(key));
          if (hideSet.has(`${id}-tiled-${tiles}x`)) break;
        }
        // Drop the original measurements even for replacements with empty text.
        for (const key of textOverrides ? Object.keys(mcp?.textIds || {}) : []) {
          if (Object.hasOwn(textOverrides, key) || Object.hasOwn(textOverrides, key + suffix)) hidden.add(key);
        }
        if (hidden.has(id)) continue;
        const box = (hidden.size && visibleBounds(graySvg, id, hidden)) || sourceBox;
        if (box.some(Boolean)) include(box, i);
      }
      if (textOverrides) {
        // Only surviving labels contribute. The offline renderer has no font
        // metrics, so leave space for wide glyphs, ascenders and descenders.
        CORE.walkElements(root, el => {
          if (el.tag !== 'text') return;
          const key = CORE.getAttr(el, 'id');
          const base = CORE.stripTileSuffix(key);
          const target = Object.hasOwn(textOverrides, key) ? key : base;
          if (!Object.hasOwn(textOverrides, target)) return;
          const length = String(textOverrides[target] ?? '').trim().length;
          if (!length) return;
          const em = Number(CORE.getAttr(el, 'font-size'));
          const x = Number(CORE.getAttr(el, 'x')), y = Number(CORE.getAttr(el, 'y'));
          const anchor = CORE.getAttr(el, 'text-anchor');
          const span = Math.ceil(em * (1.1 * length + 0.25));
          const left = x - (anchor === 'end' ? span : anchor === 'middle' ? span / 2 : 0);
          const tile = tiles > 1 ? Number(key.slice(base.length + 2)) - 1 : 0;
          include([Math.floor(left), Math.floor(y - em * 1.25), Math.ceil(left + span), Math.ceil(y + em * 0.5)], tile);
        });
      }
      if (effBbox) {
        // Canonical round strokes are at most two units wide. Reserve their
        // radius and one extra unit for measurement rounding and antialiasing.
        const pad = 1 + Math.ceil(cssMode === 'inline' ? strokeScale : 1);
        const [left, top, right, bottom] = effBbox;
        width = right - left + pad * 2;
        height = bottom - top + pad * 2;
        viewBox = `${left - pad} ${top - pad} ${width} ${height}`;
        CORE.setAttr(root, 'viewBox', viewBox);
        CORE.setAttr(root, 'width', width);
        CORE.setAttr(root, 'height', height);
        svg = CORE.serializeSvgNode(root) + '\n';
      } else {
        effBbox = [0, 0, 0, 0];
        warning = [warning, 'No visible parts remain. Kept the original canvas.'].filter(Boolean).join('. ');
      }
    } else {
      const base = ((args.hide_parts?.length || args.strip_schematic || (args.keep_flux && args.strip_membrane)) &&
        visibleBounds(graySvg, id, hideSet)) || sourceBox;
      effBbox = [base[0], base[1], base[2] + (tiles - 1) * dx, base[3] + (tiles - 1) * dy];
    }

    if (stripOuterSvg && hideSet.has(tiles > 1 ? `${id}-tiled-${tiles}x` : id)) {
      svg = '<g />';
    } else if (cssMode === 'inline') {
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
    } else if (idPrefix || stripOuterSvg) {
      const root = CORE.parseSvgTree(svg);
      if (root) {
        if (idPrefix) CORE.walkElements(root, el => {
          const eid = CORE.getAttr(el, 'id');
          if (eid) CORE.setAttr(el, 'id', idPrefix + eid);
        });
        if (stripOuterSvg) {
          const group = CORE.elementChildren(root).find(el => el.tag === 'g');
          const style = CORE.elementChildren(root).find(el => el.tag === 'style');
          if (group && style) group.children.unshift(style);
          svg = group ? CORE.serializeSvgNode(group) : '<g />';
        } else {
          svg = CORE.serializeSvgNode(root) + '\n';
        }
      }
    }

    return {
      id,
      name: meta.name,
      category: meta.categories[0],
      edition,
      palette: usedPalette,
      tiles,
      css_mode: cssMode,
      viewBox,
      ...(fit === 'bbox' ? { fit, width, height } : {}),
      bbox: effBbox,
      ...assemblyInfo(mcp),
      ...(overrides ? { unknown_parts: unknownParts, matched_parts: matchedParts } : {}),
      ...(warning ? { warning } : {}),
      ...membraneGeometry(mcp),
      ...(mcp && mcp.portFamily ? { portFamily: mcp.portFamily } : {}),
      ...(meta.tiling ? { tiling: meta.tiling } : {}),
      ...(mcp && mcp.relations && mcp.relations.anchorPort ? { anchorPort: mcp.relations.anchorPort } : {}),
      svg,
      ...(includeAttribution ? { credit: CORE.CREDIT_STANDARD, ...(mcp ? { attribution: [...new Set(mcp.attribution || [])] } : {}) } : {})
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
      async getIndexEntry(id, hideParts, strip, keepFlux, schematic) {
        const entry = idxState.mcpById.get(id);
        if (entry && (hideParts?.length || schematic || (strip && keepFlux))) {
          const gray = await loadAsset('getGraySvg', id);
          const hidden = assemblyHidden(entry, strip, schematic, keepFlux);
          for (const part of hideParts || []) hidden.add(part);
          const bbox = gray && visibleBounds(gray, id, hidden);
          if (bbox) return { ...entry, bbox, strippedBbox: strip ? bbox : entry.strippedBbox };
        }
        return entry || null;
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
      reuseTemplates: true,
      harmonize_tokens: Boolean(args.harmonize_tokens),
      defaultEdition: args.default_edition || 'color',
      strokeMode: args.stroke_mode || 'optical'
    });
  }

  async function runListOverview(args = {}) {
    const section = args.section || 'categories';
    if (section === 'mineral_tokens') {
      const withOutlines = families => Object.fromEntries(
        Object.entries(families).map(([family, hexes]) => [family, hexes.map((hex, i) => ({
          name: `${family}-${i + 1}`,
          tone: i + 1,
          fill: hex,
          tonalOutline: CORE.tonalOutline(hex)
        }))])
      );
      return {
        section,
        paletteName: 'T1 Herbarium',
        neutralOutline: CORE.NEUTRAL_OUTLINE,
        outlineFormula: 'same hue, s = min(1, s*1.1 + 0.05), l = clamp(l*0.42, 0.10, 0.36)',
        tokens: withOutlines(CORE.MINERAL_TOKENS),
        materials: withOutlines(CORE.MATERIAL_TOKENS),
        roleFamilies: CORE.ROLE_FAMILIES
      };
    }
    const idxState = await ensureCatalogIndex();
    if (section === 'tileable') {
      const items = idxState.manifest.filter(item => item.tiling).map(item => {
        const ic = idxState.mcpById.get(item.id);
        return {
          id: item.id,
          name: item.name,
          category: item.categories[0],
          portFamily: ic?.portFamily || 'tileable',
          tiling: item.tiling,
          ...(ic ? { bbox: ic.bbox } : {})
        };
      });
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
      for (const item of idxState.manifest) {
        byKind[item.kind] = (byKind[item.kind] || 0) + 1;
        if (item.tiling) tileableCount++;
        if (idxState.mcpById.get(item.id)?.relations?.anchorPort) anchorCount++;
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
    const cats = CORE.CATEGORY_ORDER.map(slug => ({
      slug, label: CORE.CATEGORY_LABELS[slug], count: 0, examples: []
    }));
    const bySlug = new Map(cats.map(cat => [cat.slug, cat]));
    for (const item of idxState.manifest) {
      const cat = bySlug.get(item.categories[0]);
      if (!cat) continue;
      cat.count++;
      if (cat.examples.length < 6) cat.examples.push(item.id);
    }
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
    if (mode === 'provenance') {
      return { mode, ...validateProvenance(args.provenance) };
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
      const text = await loadAsset('getDoc', 'PROMPT.md');
      if (!text) throw Object.assign(new Error(`Resource unavailable: ${u}`), { code: -32002 });
      return { contents: [{ uri: u, mimeType: 'text/markdown', text }] };
    }
    if (u === 'svgcase://guide/mineral-plate-design') {
      const text = await loadAsset('getDoc', 'DESIGN.md');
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
      const [, requested, kind] = iconMatch;
      const id = CORE.canonicalIconId(requested);
      if (id === 'complex-symbol' && requested !== id && kind !== 'meta') {
        const edition = kind === 'mono.svg' ? 'mono' : 'color';
        const rendered = await runRenderIcon({ id: requested, edition, css_mode: 'classes' });
        return { contents: [{ uri: u, mimeType: 'image/svg+xml', text: rendered.svg }] };
      }
      if (kind === 'meta') {
        const meta = await loadAsset('getMeta', id);
        if (!meta) throw Object.assign(new Error(`Icon not found: ${id}`), { code: -32002 });
        return { contents: [{ uri: u, mimeType: 'application/json', text: JSON.stringify(meta, null, 2) }] };
      }
      if (kind === 'mono.svg') {
        const svg = await loadAsset('getGraySvg', id);
        if (!svg) throw Object.assign(new Error(`Icon not found: ${id}`), { code: -32002 });
        return { contents: [{ uri: u, mimeType: 'image/svg+xml', text: svg }] };
      }
      if (kind === 'color.svg') {
        const svg = typeof loader.getColorSvg === 'function' ? await loadAsset('getColorSvg', id) : null;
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
                '1. Establish one supported claim, the focal structure and the scale of each view. Keep mechanisms and quantities grounded in supplied or verified evidence. Use observed proportions for physical subjects and explicit schematic conventions for relationships.',
                '2. Call batch_search_icons with short entity names. Check subject, stage, view and host context. Choose Basic for small repeats and Detailed for a focal edit. Check matchedViews. Drop the detail filter if a part, state or subject changes.',
                FIGURE_DIRECTION,
                '3. Call get_icon_details to inspect scope, ports and parts. Keep each subject independently replaceable. Use illustration.hide for optional groups and illustration.recolor for paintable parts. Check the exposed surfaces.',
                '4. Place verified IDs with <g data-svgcase-ref="<id>" data-box="x y w h" data-edition="' + edition + '" data-fit="bbox"/>. Keep labels, callouts and links separate. Mark changes of scale. Draw missing objects independently from their scientific landmarks.',
                '5. Call hydrate_figure_svg. Inspect at final width and in grayscale for collisions, incorrect attachments and missing assets. Keep supporting objects quiet so the main evidence leads. Retain the standalone SVG and all credits.'
              ].join('\n')
            }
          }
        ]
      };
    }
    if (name === 'draw_mineral_plate_element') {
      const entity = args.entity || 'biological element';
      const edition = args.edition === 'color' ? 'color' : 'mono';
      if (args.detail !== undefined && !DETAIL_FILTER.enum.includes(args.detail)) {
        throw Object.assign(new Error('detail must be "basic" or "detailed"'), { code: -32602 });
      }
      const promptDoc = await loadAsset('getDoc', 'PROMPT.md');
      const fallback = [
        FIGURE_DIRECTION, drawingRule(entity)?.note,
        'Verify the distinguishing scientific structures. Draw an original silhouette with editable groups and test the requested edits. Use flat fills and tonal outlines in color. Avoid gradients, shadows and decorative shine.'
      ].filter(Boolean).join('\n');
      return {
        description: `Draw a standalone 256x256 Mineral Plate element for "${entity}".`,
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: [
                `Draw a single standalone 256x256 svgcase Mineral Plate element depicting: ${entity} (edition: ${edition}).`,
                ...(args.detail ? [`Draw the ${args.detail} version.`] : []),
                ...(args.brief ? [`Design brief — ${args.brief}`] : []),
                'Use search_icons and get_icon_details to check for a suitable subject and existing edit IDs. Use validate_mineral_plate_svg for structural checks and inspect the rendered drawing separately.',
                '',
                promptDoc || fallback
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
                '2. Prefer illustration.recolor targets when available. Call list_catalog_overview(section="mineral_tokens") to select role or material colors preserving tone order.',
                `3. Call render_icon_svg(id="${iconId}", edition="color", overrides={...}, css_mode="inline"). Compare the target to its original appearance. If a group matches but stays unchanged, inspect its child colors. Return the customized SVG and palette rationale.`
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
