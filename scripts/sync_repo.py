#!/usr/bin/env python3
"""Repository sync & validation tool: syncs manifest.json, search-index.json, mcp-index.json, and icons-color/*.svg from icons/*.svg and meta/*.json."""
import argparse
import base64
import hashlib
import itertools
import json
import math
import os
import re
import xml.etree.ElementTree as ET
import zlib
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
ID_RE = re.compile(r"^[a-z][a-z0-9]*(-[a-z0-9]+)*$")
HEX_RE = re.compile(r"^#[0-9a-f]{6}$")
CJK_RE = re.compile(r"[\u3400-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]")
MD_STRIP_RE = re.compile(r"[`*]")
EXPECTED_STYLE = """.ink { stroke:#1a1a1a; stroke-width:2;
           stroke-linecap:round; stroke-linejoin:round }
    .solid { fill:#1a1a1a }
    .fill { fill:#ffffff }
    .fill-accent { fill:#d8d8d8 }
    .fill-deep { fill:#8f8f8f }
    .detail { stroke-width:1 }"""

FORBIDDEN_TAGS = {
    "tspan", "textPath", "title", "desc", "clipPath",
    "linearGradient", "radialGradient", "filter", "image", "foreignObject",
}
SVG_NS = "{http://www.w3.org/2000/svg}"
SHAPE_TAGS = {"g", "path", "circle", "ellipse", "rect", "line", "polygon", "polyline", "text"}
LEAF_TAGS = {SVG_NS + tag for tag in SHAPE_TAGS - {"g"}}
FILLABLE_TAGS = {"path", "circle", "ellipse", "rect", "polygon", "text"}
EXPECTED_FONT_FAMILY = "Liberation Sans, Arial, sans-serif"
GRAY_FILL_CLASSES = {"fill", "fill-accent", "fill-deep"}
COLOR_ATTRS = {"fill", "stroke", "style", "stop-color", "flood-color"}
INDEX_KEYS = ("id", "name", "kind", "categories", "aliases")
VALID_KINDS = {"base", "complex", "variant"}
VALID_CATEGORIES = {
    "plants-crops", "plant-anatomy", "cells-membranes", "nucleic-acids",
    "proteins", "molecules-marks", "labware", "omics-charts", "ai-ml",
}
DECIMAL_CATEGORIES = {"plants-crops", "plant-anatomy", "labware"}
RELATION_LIST_KEYS = {
    "pairsWith", "formsComplexes", "components", "matchedViews",
    "attachesTo", "acceptsMarks", "docksInto",
}
# Optional meta.provenance (see AGENTS.md "Originality & tracing"). Keep in sync with mcp/validate.mjs.
OPTIONAL_META_KEYS = {"relations", "tiling", "provenance", "assembly", "illustration", "series"}
PROVENANCE_REQUIRED = {"title", "rightsHolder", "license", "handling", "figure"}
PROVENANCE_OPTIONAL = {"doi", "url", "version"}
PROVENANCE_HANDLING = {"faithful-restoration", "traced-adapted", "redrawn-from-reference"}
LICENSED_HANDLING = {"faithful-restoration", "traced-adapted"}
TRACEABLE_LICENSES = {"CC0-1.0", "public-domain", "CC-BY-4.0", "CC-BY-3.0", "CC-BY-2.5", "CC-BY-2.0"}
DOI_RE = re.compile(r"^10\.\d{4,9}/\S+$")


NEUTRAL_OUTLINE = "#4a4a4a"


def tonal_outline(hex_color: str) -> str:
    """SVG Case tonal outline: same hue, s*1.1+0.05, l*0.42 clamped to [0.10, 0.36].

    Operation order mirrors `tonalOutline` in index.html exactly so both engines emit identical hexes.
    """
    r, g, b = (int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5))
    mx, mn = max(r, g, b), min(r, g, b)
    l = (mx + mn) / 2
    h = s = 0.0
    if mx != mn:
        d = mx - mn
        s = d / (mx + mn) if l <= 0.5 else d / (2 - mx - mn)
        if mx == r:
            h = ((g - b) / d + (6 if g < b else 0)) / 6
        elif mx == g:
            h = ((b - r) / d + 2) / 6
        else:
            h = ((r - g) / d + 4) / 6
    l2 = max(0.10, min(0.36, l * 0.42))
    s2 = min(1, s * 1.1 + 0.05)
    m2 = l2 * (1 + s2) if l2 <= 0.5 else l2 + s2 - l2 * s2
    m1 = 2 * l2 - m2

    def v(hue):
        if hue < 0:
            hue += 1
        if hue > 1:
            hue -= 1
        if hue < 1 / 6:
            return m1 + (m2 - m1) * hue * 6
        if hue < 0.5:
            return m2
        if hue < 2 / 3:
            return m1 + (m2 - m1) * (2 / 3 - hue) * 6
        return m1

    return "#" + "".join(f"{math.floor(c * 255 + 0.5):02x}" for c in (v(h + 1 / 3), v(h), v(h - 1 / 3)))


def render_color_svg(gray_svg_text: str, fills_map: dict[str, str], root=None) -> str:
    ns = SVG_NS
    if root is None:
        root = ET.fromstring(gray_svg_text)
    top_g = next((c for c in root if c.tag == f"{ns}g"), None)
    root_gid = top_g.attrib.get("id", "") if top_g is not None else ""
    resolved_fill_hex: dict[str, str] = {}
    resolved_stroke_hex: dict[str, str] = {}

    def has_gray_fill_descendant(node) -> bool:
        for d in node.iter():
            t = d.tag.replace(ns, "")
            if t in FILLABLE_TAGS and d.attrib.get("fill") != "none":
                if set(d.attrib.get("class", "").split()) & GRAY_FILL_CLASSES:
                    return True
        return False

    def walk(el, inherited_fill_hex=None, inherited_stroke_hex=None, explicit_solid_ok=False):
        eid = el.attrib.get("id", "")
        direct = eid in fills_map
        tag = el.tag.replace(ns, "")
        classes = set(el.attrib.get("class", "").split())

        fill_hex = fills_map[eid] if direct else inherited_fill_hex
        stroke_hex = inherited_stroke_hex
        if direct and eid != root_gid:
            if tag == "g":
                stroke_hex = fills_map[eid] if not has_gray_fill_descendant(el) else inherited_stroke_hex
            elif (tag == "line" or el.attrib.get("fill") == "none") and "ink" in classes:
                stroke_hex = fills_map[eid]

        solid_ok = (direct and eid != root_gid and tag != "g") or explicit_solid_ok
        if eid:
            if (tag == "line" or el.attrib.get("fill") == "none") and "ink" in classes and stroke_hex:
                resolved_stroke_hex[eid] = stroke_hex
            elif tag in FILLABLE_TAGS and el.attrib.get("fill") != "none" and fill_hex:
                if classes & GRAY_FILL_CLASSES:
                    resolved_fill_hex[eid] = fill_hex
                elif "solid" in classes and solid_ok:
                    resolved_fill_hex[eid] = fill_hex
        for child in el:
            walk(child, fill_hex, stroke_hex, solid_ok)

    walk(root, None, None, False)

    fill_hex_to_cls: dict[str, str] = {}
    for h in resolved_fill_hex.values():
        if h not in fill_hex_to_cls:
            fill_hex_to_cls[h] = f"c{len(fill_hex_to_cls) + 1}"

    stroke_hex_to_cls: dict[str, str] = {}
    for h in resolved_stroke_hex.values():
        if h not in stroke_hex_to_cls:
            stroke_hex_to_cls[h] = f"s{len(stroke_hex_to_cls) + 1}"

    # SVG Case tonal outlines (DESIGN.md §6): stroked filled parts take a darker shade of their own fill.
    inked_fill_hex: set[str] = set()
    gray_inked_left = False
    for d in root.iter():
        t = d.tag.replace(ns, "")
        cls = set(d.attrib.get("class", "").split())
        if t not in FILLABLE_TAGS or d.attrib.get("fill") == "none" or "ink" not in cls:
            continue
        eid = d.attrib.get("id", "")
        if eid in resolved_fill_hex:
            inked_fill_hex.add(resolved_fill_hex[eid])
        elif cls & GRAY_FILL_CLASSES:
            gray_inked_left = True

    extra_css = "".join(f"\n    .{cls} {{ fill:{hx} }}" for hx, cls in fill_hex_to_cls.items())
    extra_css += "".join(f"\n    .{cls} {{ stroke:{hx} }}" for hx, cls in stroke_hex_to_cls.items())
    if gray_inked_left:
        extra_css += f"\n    .fill.ink, .fill-accent.ink, .fill-deep.ink {{ stroke:{NEUTRAL_OUTLINE} }}"
    extra_css += "".join(
        f"\n    .{cls}.ink {{ stroke:{tonal_outline(hx)} }}" for hx, cls in fill_hex_to_cls.items() if hx in inked_fill_hex
    )
    out = gray_svg_text.replace("  </style>", f"{extra_css}\n  </style>", 1)

    for eid, hx in resolved_fill_hex.items():
        c_name = fill_hex_to_cls[hx]
        pattern = re.compile(rf'(id="{re.escape(eid)}"\s+class=")([^"]+)(")')

        def repl_fill(m):
            tokens = [c_name if (t in GRAY_FILL_CLASSES or t == "solid") else t for t in m.group(2).split()]
            return f"{m.group(1)}{' '.join(tokens)}{m.group(3)}"

        out, count = pattern.subn(repl_fill, out, count=1)
        assert count == 1, f"Failed to apply fill class to #{eid}"

    for eid, hx in resolved_stroke_hex.items():
        s_name = stroke_hex_to_cls[hx]
        pattern = re.compile(rf'(id="{re.escape(eid)}"\s+class=")([^"]+)(")')

        def repl_stroke(m):
            return f"{m.group(1)}{m.group(2)} {s_name}{m.group(3)}"

        out, count = pattern.subn(repl_stroke, out, count=1)
        assert count == 1, f"Failed to apply stroke class to #{eid}"

    return out


def clean_search_text(text: str) -> str:
    return MD_STRIP_RE.sub("", text).strip()


def build_search_entry(meta: dict) -> dict:
    """Compact per-icon full-text payload for catalog part-aware search."""
    return {
        "p": {pid: clean_search_text(desc) for pid, desc in meta["description"]["parts"].items()},
        "b": clean_search_text(meta["description"]["biology"]),
        "s": clean_search_text(meta["description"]["scope"]),
        "l": [p["name"] for p in meta["palettes"]],
    }


GENOMIC_TRACK_IDS = {
    "promoter", "enhancer", "exon", "intron", "cds-arrow",
    "terminator", "utr-5p", "utr-3p", "transposon-ltr",
}


def svg_short_hash(svg_text: str) -> str:
    if MEMBRANE_STUB_RE.search(svg_text):
        svg_text += "band-v2|" + "|".join(MEMBRANE_STUB_IDS + SCHEMATIC_FLUX_PARTS)
    return hashlib.sha256(svg_text.encode("utf-8")).hexdigest()[:12]


def detect_port_family(meta: dict) -> str | None:
    icon_id = meta["id"]
    if icon_id == "membrane-bilayer":
        return "lipid-bilayer"
    if "tiling" in meta:
        if icon_id.startswith("soil-"):
            return "soil-strip"
        if icon_id.startswith(("plant-", "graft-plant-")):
            return "plant-strip"
        return "tileable"
    aliases_low = {a.lower() for a in meta.get("aliases", [])}
    if icon_id in GENOMIC_TRACK_IDS or "genomic track" in aliases_low:
        return "genomic-track"
    if "anchorPort" in meta.get("relations", {}):
        return "anchor-mark"
    bio_scope = f"{meta['description']['biology']} {meta['description']['scope']}".lower()
    if icon_id in {"membrane-bilayer", "membrane-lipid-raft"} or "104..152" in bio_scope or "y = 104" in bio_scope:
        return "lipid-bilayer"
    return None


TRAILING_STOP_WORDS = {
    "a", "an", "the", "of", "by", "with", "and", "or", "in", "on", "to", "for", "at", "from", "as", "into", "via",
}


def first_sentence_summary(biology: str, max_len: int = 220) -> str:
    clean = re.sub(r"\s+", " ", clean_search_text(biology)).strip()
    if not clean:
        return ""
    m = re.match(r"^(.+?[.!?])(?:\s|$)", clean)
    sent = m.group(1) if m else clean
    if len(sent) <= max_len:
        return sent
    # Prefer cutting at a clause boundary (; or :) before falling back to word boundary
    for sep in ("; ", ": "):
        idx = sent.rfind(sep, 40, max_len)
        if idx != -1:
            return sent[:idx].rstrip(",;:") + "."
    words = sent[: max_len - 1].rsplit(" ", 1)[0].split(" ")
    while len(words) > 6 and words[-1].lower().rstrip(",;:") in TRAILING_STOP_WORDS:
        words.pop()
    return " ".join(words).rstrip(",;:") + "."


def measure_bboxes(svg_pairs: list[tuple[str, str, dict]]) -> dict[str, dict]:
    """Measure exact getBBox() for a list of (icon_id, svg_text, assembly) using headless Chromium."""
    if not svg_pairs:
        return {}
    from playwright.sync_api import sync_playwright
    out: dict[str, dict] = {}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        page = browser.new_page()
        page.set_content("<html><body style='margin:0'><div id='host'></div></body></html>")
        chunk_size = 80
        for i in range(0, len(svg_pairs), chunk_size):
            batch = svg_pairs[i : i + chunk_size]
            res = page.evaluate("""([items, stubs, overlays]) => {
              const host = document.getElementById('host');
              const out = {};
              for (const [id, svg, asm] of items) {
                host.innerHTML = svg;
                const el = document.getElementById(id);
                const bounds = r => ({
                  x1: Math.round(r.x * 10) / 10,
                  y1: Math.round(r.y * 10) / 10,
                  x2: Math.round((r.x + r.width) * 10) / 10,
                  y2: Math.round((r.y + r.height) * 10) / 10
                });
                out[id] = bounds(el.getBBox());
                // Store leaf extents in document order for offline hide_parts.
                const leaves = el.querySelectorAll('rect,circle,ellipse,path,polygon,polyline,line,text');
                out[id].leaves = Array.from(leaves, node => {
                  const b = bounds(node.getBBox());
                  return [Math.floor(b.x1), Math.floor(b.y1), Math.ceil(b.x2), Math.ceil(b.y2)];
                });
                const remove = Array.from(el.querySelectorAll('[id]')).filter(n => stubs.includes(n.id) || asm.membraneStubs?.includes(n.id));
                if (remove.length) {
                  const stub = remove.find(n => /-(left|l)$/.test(n.id)) || remove[0];
                  const band = stub.getBBox();
                  out[id].membraneY = band.y + band.height / 2;
                  remove.forEach(n => n.remove());
                  for (const node of el.querySelectorAll('[id]')) {
                    if (overlays.includes(node.id) || asm.schematicParts?.includes(node.id)) node.remove();
                  }
                  out[id].stripped = bounds(el.getBBox());
                }
              }
              return out;
            }""", [batch, MEMBRANE_STUB_IDS, SCHEMATIC_FLUX_PARTS])
            out.update(res)
        browser.close()
    return out


def bbox_to_int_quad(bb: dict) -> list[int]:
    x1 = max(0, min(256, math.floor(bb["x1"])))
    y1 = max(0, min(256, math.floor(bb["y1"])))
    x2 = max(x1 + 1, min(256, math.ceil(bb["x2"])))
    y2 = max(y1 + 1, min(256, math.ceil(bb["y2"])))
    return [x1, y1, x2, y2]


TEXT_TAG_RE = re.compile(r"<text\b[^>]*>([^<]+)</text>")
TEXT_ID_RE = re.compile(r'<text\b[^>]*\bid="([^"]+)"[^>]*>([^<]+)</text>')
MEMBRANE_STUB_IDS = """
pm-left pm-left-mid pm-right pm-right-mid
thylakoid-left thylakoid-left-mid thylakoid-right thylakoid-right-mid
er-mem-left er-mem-left-mid er-mem-right er-mem-right-mid fluid-bilayer-left fluid-bilayer-right fluid-mid-left fluid-mid-right
tonoplast-left tonoplast-left-mid tonoplast-right tonoplast-right-mid er-mem-mid er-mem-mid-line
bilayer-core-left bilayer-core-right lipid-heads-left lipid-heads-right
membrane-slabs mem-left mem-mid mem-right pseq-mem-l pseq-mem-r
""".split()
# Keep structural subunits and bound cofactors. Remove diagram annotations
# only for icons with detachable membrane stubs, never by global label ID.
SCHEMATIC_FLUX_PARTS = """
proton-badge atp-badge adp-badge driving-ion counter-solute solute-ion channel-ions pore-ions
phospho-aspartate phospho-badge phospho-site upr-phospho-left upr-phospho-right
influx-arrow influx-arrow-tip efflux-arrow efflux-arrow-tip proton-pump-arrow proton-arrow-tip
transport-arrow transport-arrow-tip flux-arrow flux-arrow-tip proton-drive-arrow proton-drive-tip
atp-product-badge atp-cassette cargo-substrate export-arrow export-arrow-tip
water-flow-arrow water-arrow-top water-arrow-bot water-molecules ion-conduct-arrow ion-arrow-tip
conducted-ions auxin-efflux-arrow auxin-arrow-tip iaa-badge photon-wave photon-tip pq-pool pq-carrier
accept-arrow reject-arrow badge-pos-v badge-neg-v mode-divider-top mode-divider-bot
current-squiggle pseq-current-trace
label-aa label-atp label-b6f label-bip label-cf0 label-cf1 label-fd label-ga label-gb label-gg
label-h2o label-hplus label-hv label-iaa label-ion label-kinase label-lhcii label-lrr
label-motor label-neg-v label-oec label-p label-p1 label-p2 label-pc label-pos-v label-pq
label-protseq label-psi label-psii label-sec61 label-solute label-srp label-v0 label-v1
""".split()

# For thylakoids the stromal side corresponds to the cytosolic face.
# Symmetric carriers and artificial nanopores have no fixed cytosolic face.
CYTOSOL_SIDE = {
    "proton-pump-atpase": "down", "v-atpase-vacuolar-pump": "down",
    "cotransporter-symport-antiport": "both", "ion-channel-gated": "down",
    "abc-transporter": "down", "aquaporin-channel": "down",
    "pin-auxin-efflux-carrier": "down", "receptor-kinase-lrr": "down",
    "gpcr-receptor": "down", "membrane-lipid-raft": "down",
    "er-unfolded-protein-upr": "down", "srp-translocon-targeting": "up",
    "atp-synthase-chloroplast": "down", "photosystem-i": "down",
    "photosystem-ii": "down", "cytochrome-b6f": "down",
    "light-harvesting-complex": "both", "nanopore-protein-pore": "both",
    "nanopore-adaptive-sampling": "both", "protein-nanopore-seq": "both",
}
MEMBRANE_STUB_RE = re.compile(r'\bid="(?:' + '|'.join(MEMBRANE_STUB_IDS) + ')"')
GEOMETRY = REPO / "mcp" / "geometry.mjs"
EDGE_INDEX = REPO / "mcp" / "edge-index.mjs"


EDGE_CATALOG = REPO / "mcp" / "edge-catalog.mjs"
EDGE_ASSETS = REPO / "mcp" / "edge-assets.mjs"


def edge_search(entries, primary=None):
    # Read the two changeable rules from the shared engine rather than duplicating them.
    src = (REPO / "catalog-core.js").read_text(encoding="utf-8")
    block = re.search(r"const BIO_LEMMA = \{(.*?)\};", src, re.S)[1]
    lemma = dict(re.findall(r"(\w+):\s*'([^']+)'", block))
    negative = re.compile(re.search(r"const NEG_SCOPE_RE = /(.*)/i;", src)[1], re.I | re.ASCII)
    table = str.maketrans("′’`–—", "'" * 3 + "--")

    def tokens(text):
        text = text.lower().translate(table)
        result = {}

        def add(t):
            result[t] = None
            if t in lemma:
                result[lemma[t]] = None
            if len(t) >= 5 and t.endswith("ies"):
                result[t[:-3] + "y"] = None
            elif len(t) >= 4 and t.endswith("s") and not t.endswith(("ss", "us", "is")):
                result[t[:-1]] = None
            if t in ("5'", "3'", "5p", "3p"):
                result[t[0] + ("p" if t.endswith("'") else "'")] = None

        for token in re.findall(r"[a-z0-9'+°-]+", text):
            add(token)
            if "-" in token:
                for part in token.split("-"):
                    if part:
                        add(part)
                flat = token.replace("-", "")
                if len(flat) >= 3:
                    add(flat)
            if len(token) >= 2 and token.endswith(("+", "-")):
                result[token[:-1]] = None
        for term in re.findall(r"[a-z0-9]+\([a-z0-9]+\)[a-z0-9]*", text):
            result[term.replace("(", "").replace(")", "")] = None
        return " ".join(result)

    packed = {}
    for key, entry in entries.items():
        scope = " ".join(part for part in re.split(r"(?<=[.;])\s+", entry.get("s", "")) if not negative.search(part))
        fields = dict(p=[[pid, tokens(desc)] for pid, desc in entry.get("p", {}).items()],
                      b=tokens(entry.get("b", "")), s=tokens(scope), l=tokens(" ".join(entry.get("l", []))))
        packed[key] = {"e": 1, **{k: v for k, v in fields.items() if v}}
    if primary is not None:
        labels = dict(re.findall(r"'([a-z-]+)': '([^']+)'", re.search(r"const CATEGORY_LABELS = \{(.*?)\};", src, re.S)[1]))
        for icon in primary:
            cat = icon["category"]
            # Best possible title field for a word, in scoring order.
            fields = [icon["id"], icon["name"].split("(")[0], icon["name"],
                      " ".join(icon["aliases"]), cat + " " + labels[cat]]
            if icon.get("tiling"):
                fields[-1] += " tile tileable seamless repeat"
            ranks = {}
            for rank, text in enumerate(fields):
                for word in tokens(text).split():
                    ranks.setdefault(word, rank)
            packed[icon["id"]]["keys"] = ranks
            packed[icon["id"]]["ids"] = [tokens(pid).split() for pid, _ in packed[icon["id"]].get("p", [])]
    return packed


# JSON-safe ASCII, shared by postings and leaf geometry.
ALPHABET = "".join(chr(i) for i in range(33, 127) if i not in (34, 92))
RADIX = len(ALPHABET) // 2
HEADER = "// Generated by scripts/sync_repo.py --sync. Do not edit.\n"
PACKED_HEADER = HEADER + "import { unpackJSON85 } from './unpack-assets.mjs';\n"


def literal(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def pack_json(value, *, mem_level=zlib.DEF_MEM_LEVEL):
    # The Base85 alphabet needs no escaping in JSON strings. Share one
    # encoding across the search, geometry and lazy artwork modules.
    raw = literal(value).encode()
    encoder = zlib.compressobj(level=9, memLevel=mem_level)
    compressed = encoder.compress(raw) + encoder.flush()
    return base64.b85encode(compressed).decode("ascii"), len(raw)


def packed_expression(value, *, mem_level=zlib.DEF_MEM_LEVEL):
    data, size = pack_json(value, mem_level=mem_level)
    return f"unpackJSON85({literal(data)}, {size})"


def encode_varint(n: int) -> str:
    assert n >= 0, f"negative unsigned varint {n}"
    out = []
    while n >= RADIX:
        out.append(ALPHABET[RADIX + n % RADIX])
        n //= RADIX
    out.append(ALPHABET[n])
    return "".join(out)


def zigzag(d):
    return d << 1 if d >= 0 else (-d << 1) - 1


def unzig(u):
    return (u >> 1) ^ -(u & 1)


def pack_leaf_boxes(boxes):
    """Encode runs of equal quads in SVG document order, relative to the previous quad."""
    prev = (0, 0, 0, 0)
    out = []
    i = 0
    while i < len(boxes):
        box = boxes[i]
        run = 1
        while i + run < len(boxes) and boxes[i + run] == box:
            run += 1
        x1, y1, x2, y2 = (zigzag(v - p) for v, p in zip(box, prev, strict=True))
        out.extend(map(encode_varint, [(x1 << 1) | (run > 1), y1, x2, y2]))
        if run > 1:
            out.append(encode_varint(run - 2))
        prev = box
        i += run
    return "".join(out)


def decode_varints(raw):
    pos = 0
    while pos < len(raw):
        value, scale = 0, 1
        while pos < len(raw):
            digit = ALPHABET.index(raw[pos])
            pos += 1
            value += (digit % RADIX) * scale
            if digit < RADIX:
                yield value
                break
            scale *= RADIX
        else:
            raise ValueError("truncated varint")


def unpack_leaf_boxes(raw, max_boxes=None):
    values = decode_varints(raw)

    def read():
        try:
            return next(values)
        except StopIteration as exc:
            raise ValueError("truncated leaf box") from exc

    boxes = []
    prev = [0, 0, 0, 0]
    for head in values:
        deltas = [head >> 1, read(), read(), read()]
        prev = [p + unzig(u) for p, u in zip(prev, deltas)]
        run = read() + 2 if head & 1 else 1
        if max_boxes is not None and len(boxes) + run > max_boxes:
            raise ValueError("leaf run exceeds SVG size")
        boxes.extend(prev.copy() for _ in range(run))
    return boxes


def geometry_module(leaves):
    packed = {key: pack_leaf_boxes(boxes) for key, boxes in leaves.items()}
    return (PACKED_HEADER + "import { unpackLeafBoxes } from './postings.mjs';\n"
            f"export const stubIds = {literal(MEMBRANE_STUB_IDS)};\n"
            f"export const schematicIds = {literal(SCHEMATIC_FLUX_PARTS)};\n"
            f"export const leafBoxes = unpackLeafBoxes({packed_expression(packed)}, {literal(ALPHABET)});\n")


def load_cached_geometry():
    """Read both legacy and compressed caches without executing JavaScript."""
    if not GEOMETRY.exists():
        return None, None, {}
    exports = dict(re.findall(r"^export const (\w+) = (.+);$", GEOMETRY.read_text(encoding="utf-8"), re.M))
    try:
        stubs = json.loads(exports["stubIds"])
        schematics = json.loads(exports["schematicIds"])
        value = exports["leafBoxes"]
        if value.startswith("{"):  # Unpacked cache from before the migration.
            return stubs, schematics, json.loads(value)
        prefix = "unpackLeafBoxes("
        suffix = f", {literal(ALPHABET)})"
        if not value.startswith(prefix) or not value.endswith(suffix):
            raise ValueError("unknown leaf encoding")
        expr = value[len(prefix):-len(suffix)]
        if expr.startswith("JSON.parse(") and expr.endswith(")"):
            packed = json.loads(json.loads(expr[len("JSON.parse("):-1]))
        elif expr.startswith(("unpackJSON85(", "unpackJSON(")) and expr.endswith(")"):
            codec, args = expr[:-1].split("(", 1)
            data, size = json.loads("[" + args + "]")
            # Accept pre-migration Base64 caches on the first incremental sync.
            compressed = base64.b85decode(data) if codec == "unpackJSON85" else base64.b64decode(data, validate=True)
            raw = zlib.decompress(compressed)
            if len(raw) != size:
                raise ValueError("invalid leaf cache size")
            packed = json.loads(raw)
        else:
            raise ValueError("unknown leaf expression")
        if not isinstance(packed, dict):
            raise ValueError("invalid leaf map")
    except (KeyError, ValueError, TypeError, zlib.error):
        return None, None, {}
    # Bound corrupt runs before expansion. Every leaf occupies at least one
    # tag in its source SVG. The exact XML count is checked after parsing.
    sizes = {p.stem: p.stat().st_size for p in (REPO / "icons").glob("*.svg")}
    leaves = {}
    for key, raw in packed.items():
        if not isinstance(raw, str):
            continue
        try:
            leaves[key] = unpack_leaf_boxes(raw, sizes.get(key, 0))
        except ValueError:
            continue  # Remeasure only this icon on sync. Validation rejects missing keys.
    return stubs, schematics, leaves


PATH_DATA = re.compile(r' d="([^"]*)"')
ASSET_ID = re.compile(r'\bid="([^"]+)"')
PATH_NUMBER = re.compile(r'[0-9]+(?:\.[0-9]+)?')
PATH_UNITS = {"@": 1, "#": 10, "%": 100}


def compact_part_ids(template):
    """Reuse the common prefix of consecutive part IDs within one SVG."""
    previous = ""

    def encode(match):
        nonlocal previous
        name = match[1]
        n = min(len(ALPHABET) - 1, len(os.path.commonprefix((previous, name))))
        previous = name
        return f'id="{ALPHABET[n]}{name[n:]}"'

    return ASSET_ID.sub(encode, template)


def expand_part_ids(template):
    previous = ""

    def decode(match):
        nonlocal previous
        n = ALPHABET.index(match[1][0])
        if n > len(previous):
            raise ValueError("Invalid Edge part prefix")
        previous = previous[:n] + match[1][1:]
        return f'id="{previous}"'

    return ASSET_ID.sub(decode, template)


def asset_block(items, gray_by_id, metas_by_id, catalog):
    """Store identical paths once per block and split their syntax from their coordinates."""
    paths, indices, coordinates = {}, [], []

    def reference(match):
        indices.append(encode_varint(paths.setdefault(match[1], len(paths))))
        return ' d=""'

    # Each template already contains the part names. Encode the keys of
    # each metadata map as deltas between SVG positions, retaining map order
    # even when a palette skips parts or lists them in a different order.
    def fields(mapping, positions):
        prev = 0
        for key in mapping:
            pos = positions[key]
            indices.append(encode_varint(zigzag(pos - prev)))
            prev = pos
        return list(mapping.values())

    templates, metas = [], []
    for key in items:
        template = PATH_DATA.sub(reference, gray_by_id[key])
        templates.append(compact_part_ids(template))
        positions = {name: i for i, name in enumerate(ASSET_ID.findall(template))}
        meta = metas_by_id[key]
        desc = meta["description"]
        # The discovery catalog is already in memory on Edge. Reuse its
        # exact fields while keeping the original key order, including
        # optional empty objects that may be absent from the catalog.
        entry = catalog[key]
        shared = {"name", "kind", "aliases", "relations", "series", "tiling", "assembly"}
        data = {k: None if k in shared and v == entry.get(k) else v for k, v in meta.items()}
        del data["categories"]
        data["description"] = {**desc, "parts": fields(desc["parts"], positions)}
        data["palettes"] = [
            {**{k: v for k, v in p.items() if k not in ("id", "name")},
             "fills": fields(p["fills"], positions)}
            for p in meta["palettes"]
        ]
        metas.append(data)
    patterns = []
    for path in paths:
        assert not set(PATH_UNITS).intersection(path), "invalid path data"
        marker = "%" if re.search(r"\.\d\d", path) else "#" if "." in path else "@"
        scale = PATH_UNITS[marker]
        # Most commands alternate x and y. Predict each number from the one
        # two positions earlier. This does not depend on command semantics.
        a = b = 0

        def number(match):
            nonlocal a, b
            token = match[0]
            if len(token) > 7:
                return token
            value = round(float(token) * scale)
            if token != format_coordinate(value, scale):
                return token  # Preserve noncanonical spellings and extra precision.
            gap = value - a
            a, b = b, value
            coordinates.append(encode_varint(zigzag(gap)))
            return marker

        patterns.append(PATH_NUMBER.sub(number, path))
    # Keep the noisy low digits apart from the much more repetitive high
    # digits before zlib compression. Only continuations use the next column.
    columns = []
    for encoded in itertools.chain(coordinates, indices):
        for i, digit in enumerate(encoded):
            if i == len(columns):
                columns.append([])
            columns[i].append(digit)
    return [metas, templates, patterns, ["".join(c) for c in columns], ALPHABET, "catalog-v1"]


def format_coordinate(value, scale):
    return str(value // scale) if value % scale == 0 else str(value / scale)


def asset_values(columns):
    streams = list(map(iter, columns))
    for _ in range(len(columns[0]) if columns else 0):
        value, scale = 0, 1
        for stream in streams:
            digit = next(stream, None)
            if digit is None:
                raise ValueError("truncated Edge path data")
            d = ALPHABET.index(digit)
            value += (d % RADIX) * scale
            if d < RADIX:
                break
            scale *= RADIX
        else:
            raise ValueError("truncated Edge path data")
        yield value
    if any(next(stream, None) is not None for stream in streams[1:]):
        raise ValueError("unused Edge path digits")


def unpack_asset_block(block, catalog):
    metas, templates, patterns, columns, alphabet, encoding = block
    assert alphabet == ALPHABET
    assert encoding in ("prefix", "catalog-v1")
    values = asset_values(columns)
    paths = []
    for pattern in patterns:
        a = b = 0

        def number(match):
            nonlocal a, b
            gap = next(values)
            a, b = b, a + unzig(gap)
            return format_coordinate(b, PATH_UNITS[match[0]])

        paths.append(re.sub(r"[@#%]", number, pattern))

    def fields(entries, ids):
        pos, mapping = 0, {}
        for value in entries:
            pos += unzig(next(values))
            if not 0 <= pos < len(ids) or ids[pos] in mapping:
                raise ValueError("invalid Edge part reference")
            mapping[ids[pos]] = value
        return mapping

    result = {}
    for meta, template in zip(metas, templates, strict=True):
        if encoding == "catalog-v1":
            entry = catalog[meta["id"]]
            meta = {k: entry[k] if v is None else v for k, v in meta.items()}
            meta["categories"] = [entry["category"]]
            meta["palettes"] = [{**label, **payload} for label, payload in
                                zip(entry["palettes"], meta["palettes"], strict=True)]
        template = expand_part_ids(template)
        svg = re.sub(' d=""', lambda _: ' d="' + paths[next(values)] + '"', template)
        ids = ASSET_ID.findall(template)
        desc = meta["description"]
        meta = {
            **meta,
            "description": {**desc, "parts": fields(desc["parts"], ids)},
            "palettes": [{**p, "fills": fields(p["fills"], ids)} for p in meta["palettes"]],
        }
        result[meta["id"]] = [svg, meta]
    assert next(values, None) is None, "unused Edge path data"
    return result


def edge_assets(ordered_ids, gray_by_id, metas_by_id, catalog):
    """Keep related views together, with independent, bounded lazy reads."""
    blocks, block_of, block_sizes = [], {}, []
    groups = {}
    for key in ordered_ids:
        groups.setdefault(metas_by_id[key].get("series", {}).get("id"), []).append(key)

    block_limit = 524288

    def pack(items):
        block = asset_block(items, gray_by_id, metas_by_id, catalog)
        # Related views share paths, descriptions and palettes. Bound the
        # decoded block after this sharing, before compression on the wire.
        if len(items) > 1 and len(literal(block).encode()) > block_limit:
            mid = len(items) // 2
            pack(items[:mid])
            pack(items[mid:])
            return
        for key in items:
            block_of[key] = len(blocks)
        # Smaller DEFLATE blocks adapt more closely to the different byte
        # distributions in metadata, templates and coordinate columns.
        data, size = pack_json(block, mem_level=6)
        blocks.append(data)
        block_sizes.append(size)

    for series, keys in groups.items():
        if series:
            pack(keys)
            continue
        # Count a shared contour once, as asset_block does. Otherwise a
        # second view can force its own copy of the same paths into a new
        # block. pack() still checks the actual decoded size.
        current, size, paths = [], 0, set()
        for key in keys:
            length = len(gray_by_id[key].encode()) + len(literal(metas_by_id[key]).encode())
            contours = set(PATH_DATA.findall(gray_by_id[key]))
            shared = sum(map(len, paths & contours))
            if current and size + length - shared > block_limit:
                pack(current)
                current, size, shared = [], 0, 0
                paths.clear()
            current.append(key)
            paths.update(contours)
            size += length - shared
        if current:
            pack(current)
    return (HEADER + "// Artwork and metadata: CC BY 4.0, see LICENSE.md.\n"
            + "export const blockOf = " + literal(block_of) + ";\n"
            + "export const blockSizes = " + literal(block_sizes) + ";\n"
            + "export const blocks = [\n" + ",\n".join(map(literal, blocks)) + "\n];\n")


def prefix_row(words):
    """Front-code one independent row of part IDs or sorted search suffixes."""
    previous = ""
    cells = []
    for word in words:
        n = min(len(ALPHABET) - 1, len(os.path.commonprefix((previous, word))))
        cells.append(ALPHABET[n] + word[n:])
        previous = word
    return " ".join(cells)


def edge_modules(mcp, entries, geometry_bytes, asset_bytes):
    # Store each word once. Its postings identify fields in catalog order:
    # biology, scope, palettes, then the descriptions of the named parts.
    postings = {}
    names = {}
    rows = []
    field = 0
    for entry in edge_search(entries, mcp["icons"]).values():
        parts = entry.get("p", [])
        for word, rank in entry["keys"].items():
            names.setdefault(word, []).append((field, rank))
        for pos, words in enumerate(entry["ids"]):
            for word in words:
                names.setdefault(word, []).append((field + 3 + pos, None))
        rows.append(prefix_row(pid for pid, _ in parts))
        for text in [entry.get(k, "") for k in "bsl"] + [t for _, t in parts]:
            for word in text.split():
                postings.setdefault(word, []).append(field)
            field += 1
    # Delta + base-46 ASCII varint (46 terminal + 46 continuation chars). Each
    # word's fields are stored as gaps n - prev (prev starts at 0), so equal
    # consecutive fields (a word repeated within one field) stay representable
    # and the encoding grows linearly instead of jumping at the 92^2 = 8,464
    # fixed-width cliff.
    alphabet, radix = ALPHABET, RADIX
    words = sorted(postings.keys() | names.keys())
    # Prefix-compressed vocabulary. A cold query opens just the relevant
    # three-letter blocks, instead of splitting 30,000 mostly unused words.
    blocks = {}
    for word in words:
        blocks.setdefault(word[:3], []).append(word[3:])
    def block_cells(prefix, suffixes, is_names=False):
        cells = []
        for t in suffixes:
            word = prefix + t
            prev = 0
            buf = []
            if not is_names:
                for n in postings.get(word, []):
                    buf.append(encode_varint(n - prev))
                    prev = n
            else:
                for n, rank in names.get(word, []):
                    # A rank follows the terminal char; it must be one digit that
                    # is itself a terminal char, or the decoder cannot tell them apart.
                    assert rank is None or (isinstance(rank, int) and not isinstance(rank, bool)
                                            and 0 <= rank <= 9
                                            and alphabet.index(str(rank)) < radix), f"bad rank {rank!r}"
                    buf.append(encode_varint(n - prev) + (str(rank) if rank is not None else ""))
                    prev = n
            cells.append("".join(buf))
        return " ".join(cells)

    packed = "\n".join(block_cells(k, suffixes, False) for k, suffixes in blocks.items())
    keys_payload = "\n".join(block_cells(k, suffixes, True) for k, suffixes in blocks.items())
    prefixes = " ".join(blocks)
    suffixes = "\n".join(prefix_row(row) for row in blocks.values())
    catalog = PACKED_HEADER + "export const [mcpIndex, parts, names, words] = "
    # Shorter DEFLATE blocks adapt to the switch from metadata to search
    # vocabulary. Keep the default for the more uniform postings and boxes.
    catalog += packed_expression([mcp, rows, keys_payload, [prefixes, suffixes, "prefix"]], mem_level=5) + ";\n"
    index = PACKED_HEADER + "import { mcpIndex, words, parts, names } from './edge-catalog.mjs';\n"
    index += "import { unpackSearch } from './postings.mjs';\nexport { mcpIndex };\n"
    index += f"export const searchIndex = unpackSearch(mcpIndex.icons, words, parts, names, {packed_expression(packed)}, {literal(alphabet)});\n"
    index_bytes = len(index.encode())
    assert index_bytes <= 750000, f"Edge postings ({index_bytes} B) exceed the 750 KB budget"
    # Reserve space for the runtime within EdgeOne's 5 MiB package.
    edge_data_bytes = index_bytes + len(catalog.encode()) + geometry_bytes + asset_bytes
    assert edge_data_bytes <= 4500000, f"Edge data modules ({edge_data_bytes} B) exceed the 4.5 MB budget"
    return index, catalog


def extract_svg_texts(svg_txt: str) -> list[str]:
    """Return deduplicated visible <text> labels already baked into an icon SVG."""
    out: list[str] = []
    seen: set[str] = set()
    for m in TEXT_TAG_RE.finditer(svg_txt or ""):
        t = re.sub(r"\s+", " ", m.group(1)).strip()
        if t and t not in seen:
            seen.add(t)
            out.append(t)
            if len(out) >= 6:
                break
    return out


def extract_svg_text_ids(svg_txt: str) -> dict[str, str]:
    """Return {textElementId: label} map for built-in SVG <text> nodes (supports deterministic relabeling)."""
    out: dict[str, str] = {}
    for m in TEXT_ID_RE.finditer(svg_txt or ""):
        tid = m.group(1).strip()
        val = re.sub(r"\s+", " ", m.group(2)).strip()
        if tid and val and tid not in out:
            out[tid] = val
            if len(out) >= 8:
                break
    return out


def validate_assembly(stem, asm, seen_ids):
    assert isinstance(asm, dict) and asm.get("role") in (
        "structural-archetype", "soluble-archetype", "container-archetype"), f"{stem}: invalid assembly role"
    assert asm.keys() <= {"role", "cytosolSide", "membraneStubs", "schematicParts", "lumenBox", "labelZone"}, stem
    for key, choices in (("cytosolSide", ("down", "up", "both")), ("labelZone", ("inside", "outside", "none"))):
        if key in asm:
            assert asm[key] in choices, f"{stem}: invalid {key}"
    for key in ("membraneStubs", "schematicParts"):
        if key in asm:
            ids = asm[key]
            assert isinstance(ids, list) and ids and all(isinstance(i, str) and i in seen_ids for i in ids) and len(set(ids)) == len(ids), f"{stem}: invalid {key}"
    if "lumenBox" in asm:
        b = asm["lumenBox"]
        assert (isinstance(b, list) and len(b) == 4 and all(type(x) is int for x in b)
                and 18 <= b[0] < b[2] <= 238 and 18 <= b[1] < b[3] <= 238), f"{stem}: invalid lumenBox"


def validate_series(stem: str, meta: dict, members: dict) -> None:
    """A series may vary in developmental stage, morphology or both, independently of detail."""
    if "series" not in meta:
        return
    info = meta["series"]
    assert isinstance(info, dict) and "id" in info and len(info) > 1, f"{stem}: series needs id and stage or form"
    assert info.keys() <= {"id", "stage", "form"}, f"{stem}: invalid series keys"
    assert all(isinstance(v, str) and ID_RE.fullmatch(v) for v in info.values()), f"{stem}: invalid series slug"
    art = meta.get("illustration", {})
    key = (info["id"], info.get("stage"), info.get("form"), art.get("detail"))
    assert key not in members, f"{stem}: duplicate series entry with {members.get(key)}"
    members[key] = stem


def validate_illustration(stem: str, meta: dict, group: ET.Element) -> None:
    """Check declared editing targets without imposing the new contract on legacy icons."""
    info = meta["illustration"]
    keys = {"family", "detail", "view", "role", "hide", "recolor"}
    assert isinstance(info, dict) and info.keys() == keys, f"{stem}: invalid illustration keys"
    assert isinstance(info["family"], str) and ID_RE.fullmatch(info["family"]), f"{stem}: invalid illustration.family"
    assert info["detail"] in ("basic", "detailed"), f"{stem}: invalid illustration.detail"
    assert info["role"] in ("object", "component", "context"), f"{stem}: invalid illustration.role"
    assert info["view"] in ("side-profile", "oblique", "three-quarter", "top-down",
                            "cross-section", "longitudinal-section"), f"{stem}: invalid illustration.view"
    elements = {el.get("id"): el for el in group.iter() if el.get("id")}
    parts = meta["description"]["parts"]
    for key in ("hide", "recolor"):
        ids = info[key]
        assert isinstance(ids, list) and all(isinstance(i, str) for i in ids), f"{stem}: invalid illustration.{key}"
        assert len(set(ids)) == len(ids), f"{stem}: duplicate illustration.{key} target"
        for target in ids:
            assert target in parts and target in elements and target != stem, (
                f"{stem}: illustration.{key} target #{target} must name a documented SVG part"
            )
    for target in info["recolor"]:
        el = elements[target]
        tag = el.tag.removeprefix(SVG_NS)
        classes = set(el.get("class", "").split())
        # A parent group may have individually painted children that ignore group overrides.
        stroke = (tag == "line" or el.get("fill") == "none") and "ink" in classes
        fill = tag in FILLABLE_TAGS and el.get("fill") != "none" and classes & (GRAY_FILL_CLASSES | {"solid"})
        assert el.tag in LEAF_TAGS and (stroke or fill), f"{stem}: #{target} is not directly recolorable"
    for ref in re.findall(r"`#([^`\s]+)`", meta["description"]["biology"]):
        if not re.fullmatch(r"(?:[a-fA-F0-9]{3,4}|[a-fA-F0-9]{6}|[a-fA-F0-9]{8})", ref):
            assert ref in elements, f"{stem}: biology references missing SVG part #{ref}"


def validate_provenance(stem: str, prov) -> None:
    """Validate optional meta.provenance: a non-empty list of source records."""
    assert isinstance(prov, list) and prov, f"{stem}: provenance must be a non-empty list"
    seen = set()
    for rec in prov:
        assert isinstance(rec, dict), f"{stem}: provenance entries must be objects"
        keys = set(rec.keys())
        assert PROVENANCE_REQUIRED <= keys, f"{stem}: provenance missing {sorted(PROVENANCE_REQUIRED - keys)}"
        assert keys <= PROVENANCE_REQUIRED | PROVENANCE_OPTIONAL, f"{stem}: unknown provenance keys {sorted(keys - PROVENANCE_REQUIRED - PROVENANCE_OPTIONAL)}"
        for k, v in rec.items():
            assert isinstance(v, str) and v.strip() == v and v, f"{stem}: provenance.{k} must be a trimmed non-empty string"
        assert "doi" in rec or "url" in rec, f"{stem}: provenance needs a doi or url"
        if "doi" in rec:
            assert DOI_RE.match(rec["doi"]), f"{stem}: invalid provenance doi {rec['doi']!r}"
        if "url" in rec:
            assert rec["url"].startswith("https://"), f"{stem}: provenance url must use https://"
        assert rec["handling"] in PROVENANCE_HANDLING, f"{stem}: invalid provenance handling {rec['handling']!r}"
        if rec["handling"] in LICENSED_HANDLING:
            assert rec["license"] in TRACEABLE_LICENSES, (
                f"{stem}: {rec['handling']} sources must be CC0, public domain, or CC BY (got {rec['license']!r})"
            )
        key = (rec.get("doi") or rec.get("url"), rec["figure"])
        assert key not in seen, f"{stem}: duplicate provenance record {key}"
        seen.add(key)


def provenance_attributions(meta: dict) -> list[str]:
    """Third-party credit lines for restored or traced/adapted sources (surfaced in mcp-index.json)."""
    out = []
    for rec in meta.get("provenance", []):
        if rec["handling"] not in LICENSED_HANDLING:
            continue
        link = f"https://doi.org/{rec['doi']}" if "doi" in rec else rec["url"]
        version = f", {rec['version']}" if "version" in rec else ""
        verb = "Restored from" if rec["handling"] == "faithful-restoration" else "Adapted from"
        out.append(f"{verb} {rec['figure']} of \"{rec['title']}\" ({rec['rightsHolder']}{version}), {link}, {rec['license']}.")
    return out


def build_mcp_entry(meta: dict, bbox: list[int], svg_hash: str, svg_txt: str = "", stripped=None, membrane_y=None) -> dict:
    """Compact MCP discovery record for one icon (no raw SVG path geometry)."""
    w = max(1, bbox[2] - bbox[0])
    h = max(1, bbox[3] - bbox[1])
    entry = {
        "id": meta["id"],
        "name": meta["name"],
        "kind": meta["kind"],
        "category": meta["categories"][0],
        "aliases": meta["aliases"],
        "bbox": bbox,
        "aspect": round(w / h, 2),
        "partCount": len(meta["description"]["parts"]),
        "palettes": [{"id": p["id"], "name": p["name"]} for p in meta["palettes"]],
        "summary": first_sentence_summary(meta["description"]["biology"]),
        "svgHash": svg_hash,
    }
    if "tiling" in meta:
        entry["tiling"] = meta["tiling"]
    if "series" in meta:
        entry["series"] = meta["series"]
        # A short taxon sentence can be identical across every stage. Keep
        # that information in the entry, and surface the first visual cue.
        biology = re.sub(r"^[^.!?()]+\([^()]+\)\.\s+", "", meta["description"]["biology"])
        entry["summary"] = first_sentence_summary(biology)
    if "illustration" in meta:
        entry["illustration"] = {k: meta["illustration"][k] for k in ("family", "detail", "role", "view")}
        if "roots" in meta["illustration"]["hide"]:
            entry["canHideRoots"] = True
    pf = detect_port_family(meta)
    if pf:
        entry["portFamily"] = pf
    texts = extract_svg_texts(svg_txt)
    if texts:
        entry["texts"] = texts
    text_ids = extract_svg_text_ids(svg_txt)
    if text_ids:
        entry["textIds"] = text_ids
    asm = meta.get("assembly", {})
    if asm:
        entry["assembly"] = asm
        entry["usageRole"] = ("context-organelle" if meta["id"] in {
            "vacuole", "nucleus", "plant-cell-overview", "animal-cell-overview"} else asm["role"])
    if asm.get("membraneStubs") or MEMBRANE_STUB_RE.search(svg_txt or ""):
        entry["portFamily"] = "lipid-bilayer"
        assert stripped, f"{meta['id']}: run --sync with Chromium for stripped bounds"
        entry["hasMembraneStubs"] = True
        entry["strippedBbox"] = stripped
        entry["membraneY"] = membrane_y
        side = asm.get("cytosolSide") or CYTOSOL_SIDE[meta["id"]]
        entry["nativeCytosolSide"] = side
        entry["nativeLumenOrExteriorSide"] = {"up": "down", "down": "up", "both": "both"}[side]
        pct = round(100 * (membrane_y - stripped[1]) / (stripped[3] - stripped[1]), 2)
        assert 0 < pct < 100, meta["id"]
        entry["bandPct"] = pct
        entry["bandPctFlipY"] = round(100 - pct, 2)
        entry["strippedAspect"] = round((stripped[2] - stripped[0]) / (stripped[3] - stripped[1]), 2)
    if "relations" in meta and meta["relations"]:
        entry["relations"] = meta["relations"]
    attributions = provenance_attributions(meta)
    if attributions:
        entry["attribution"] = attributions
    return entry


CORE_VER_RE = re.compile(r"""^const\s+VERSION\s*=\s*['"]([0-9]+\.[0-9]+\.[0-9]+)['"];""", re.MULTILINE)
INDEX_CORE_SRC_RE = re.compile(r'(<script\s+src="catalog-core\.js)(?:\?v=[^"]*)?("></script>)')


def read_catalog_version() -> str:
    core_txt = (REPO / "catalog-core.js").read_text(encoding="utf-8")
    m = CORE_VER_RE.search(core_txt)
    assert m, "catalog-core.js: missing const VERSION = 'X.Y.Z';"
    return m.group(1)


def geometry_cache_issue(item, svg_hash, svg, group, boxes, asm):
    """Return the first reason this icon needs fresh measurements, if any."""
    def valid_quad(q):
        return (isinstance(q, list) and len(q) == 4 and all(type(v) is int for v in q)
                and 18 <= q[0] < q[2] <= 238 and 18 <= q[1] < q[3] <= 238)

    if item.get("svgHash") != svg_hash:
        return "stale svgHash"
    if not valid_quad(item.get("bbox")):
        return "invalid bbox or outside [18, 238]"
    if asm != item.get("assembly", {}):
        return "stale assembly"
    if asm.get("membraneStubs") or MEMBRANE_STUB_RE.search(svg):
        y = item.get("membraneY")
        stripped = item.get("strippedBbox")
        if not valid_quad(stripped) or type(y) not in (int, float) or not stripped[1] < y < stripped[3]:
            return "invalid strippedBbox or membraneY"
    elif "strippedBbox" in item or "membraneY" in item:
        return "unexpected membrane geometry"
    if not isinstance(boxes, list) or len(boxes) != sum(el.tag in LEAF_TAGS for el in group.iter()):
        return "missing geometry or wrong leaf count"
    return None


def sync_all(use_browser=True, full_bbox=False):
    manifest_path = REPO / "manifest.json"
    search_index_path = REPO / "search-index.json"
    mcp_index_path = REPO / "mcp-index.json"
    existing_order = []
    if manifest_path.exists():
        existing = json.loads(manifest_path.read_text(encoding="utf-8"))
        existing_order = [m["id"] for m in existing]

    stubs, schematics, leaves = load_cached_geometry()
    if stubs != MEMBRANE_STUB_IDS or schematics != SCHEMATIC_FLUX_PARTS:
        leaves = {}
    cached_mcp = {}
    if mcp_index_path.exists():
        prev_mcp = json.loads(mcp_index_path.read_text(encoding="utf-8"))
        cached_mcp = {item["id"]: item for item in prev_mcp.get("icons", [])}

    meta_files = {p.stem: p for p in sorted((REPO / "meta").glob("*.json"))}
    existing_ids = set(existing_order)
    ordered_ids = [i for i in existing_order if i in meta_files] + [
        i for i in sorted(meta_files) if i not in existing_ids
    ]

    index_entries = []
    search_entries = {}
    metas_by_id = {}
    series_members = {}
    gray_by_id = {}
    hash_by_id = {}
    to_measure: list[tuple[str, str, dict]] = []
    color_dir = REPO / "icons-color"
    color_dir.mkdir(exist_ok=True)

    for icon_id in ordered_ids:
        data = json.loads(meta_files[icon_id].read_text(encoding="utf-8"))
        metas_by_id[icon_id] = data
        validate_series(icon_id, data, series_members)
        entry = {k: data[k] for k in INDEX_KEYS}
        if "series" in data:
            entry["series"] = data["series"]
            if "illustration" in data:
                entry["detail"] = data["illustration"]["detail"]
        if "tiling" in data:
            entry["tiling"] = data["tiling"]
        index_entries.append(entry)
        search_entries[icon_id] = build_search_entry(data)
        gray_txt = (REPO / "icons" / f"{icon_id}.svg").read_text(encoding="utf-8")
        gray_by_id[icon_id] = gray_txt
        sh = svg_short_hash(gray_txt)
        hash_by_id[icon_id] = sh
        root = ET.fromstring(gray_txt)
        group = root.find(f"{SVG_NS}g[@id='{icon_id}']")
        assert group is not None, f"{icon_id}: missing icon group"
        if "illustration" in data:
            validate_illustration(icon_id, data, group)
        issue = geometry_cache_issue(cached_mcp.get(icon_id, {}), sh, gray_txt, group, leaves.get(icon_id), data.get("assembly", {}))
        if issue or full_bbox:
            if not use_browser:
                raise ValueError(f"{icon_id}: {issue}, rerun --sync with Chromium")
            to_measure.append((icon_id, gray_txt, data.get("assembly", {})))
        col_txt = render_color_svg(gray_txt, data["palettes"][0]["fills"], root)
        (color_dir / f"{icon_id}.svg").write_text(col_txt, encoding="utf-8")

    measured = measure_bboxes(to_measure) if to_measure else {}
    ver = read_catalog_version()
    mcp_icons = []
    for icon_id in ordered_ids:
        sh = hash_by_id[icon_id]
        stripped = membrane_y = None
        if icon_id in measured:
            leaves[icon_id] = measured[icon_id]["leaves"]
            if "stripped" in measured[icon_id]:
                stripped = bbox_to_int_quad(measured[icon_id]["stripped"])
                membrane_y = measured[icon_id]["membraneY"]
            bbox = bbox_to_int_quad(measured[icon_id])
        else:
            item = cached_mcp[icon_id]
            bbox, stripped, membrane_y = item["bbox"], item.get("strippedBbox"), item.get("membraneY")
        mcp_icons.append(build_mcp_entry(metas_by_id[icon_id], bbox, sh, gray_by_id[icon_id], stripped, membrane_y))

    mcp_payload = {
        "version": ver,
        "count": len(mcp_icons),
        "icons": mcp_icons,
    }

    geometry = geometry_module({k: leaves[k] for k in ordered_ids}).encode()
    assets = edge_assets(ordered_ids, gray_by_id, metas_by_id, {m["id"]: m for m in mcp_icons}).encode()
    edge, catalog = edge_modules(mcp_payload, search_entries, len(geometry), len(assets))
    manifest_path.write_text(
        json.dumps(index_entries, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    search_index_path.write_text(
        json.dumps(search_entries, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    mcp_index_path.write_text(
        json.dumps(mcp_payload, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    GEOMETRY.write_bytes(geometry)
    EDGE_INDEX.write_text(edge, encoding="utf-8")
    EDGE_CATALOG.write_text(catalog, encoding="utf-8")
    EDGE_ASSETS.write_bytes(assets)
    idx_path = REPO / "index.html"
    idx_txt = idx_path.read_text(encoding="utf-8")
    new_idx_txt, n_sub = INDEX_CORE_SRC_RE.subn(rf"\1?v={ver}\2", idx_txt, count=1)
    assert n_sub == 1, "index.html: missing <script src=\"catalog-core.js...\">"
    if new_idx_txt != idx_txt:
        idx_path.write_text(new_idx_txt, encoding="utf-8")
    print(
        f"Synced manifest.json, search-index.json, mcp-index.json ({len(mcp_icons)} icons, "
        f"{len(measured)} measured), icons-color/*.svg, and index.html?v={ver}"
    )
    return measured


def validate(check_bbox=True, full_bbox=False, fresh_measured=None):
    ver = read_catalog_version()
    idx_txt = (REPO / "index.html").read_text(encoding="utf-8")
    assert f'<script src="catalog-core.js?v={ver}"></script>' in idx_txt, (
        f"index.html: script tag must reference catalog-core.js?v={ver} (run scripts/sync_repo.py --sync)"
    )

    svg_files = sorted((REPO / "icons").glob("*.svg"))
    col_files = sorted((REPO / "icons-color").glob("*.svg"))
    meta_files = sorted((REPO / "meta").glob("*.json"))
    svg_ids = [p.stem for p in svg_files]
    col_ids = [p.stem for p in col_files]
    meta_ids = [p.stem for p in meta_files]
    assert set(svg_ids) == set(meta_ids), f"icons/ vs meta/ mismatch: {set(svg_ids) ^ set(meta_ids)}"
    assert set(svg_ids) == set(col_ids), f"icons/ vs icons-color/ mismatch: {set(svg_ids) ^ set(col_ids)}"
    all_icon_ids = set(svg_ids)

    manifest = json.loads((REPO / "manifest.json").read_text(encoding="utf-8"))
    manifest_by_id = {m["id"]: m for m in manifest}
    series_members = {}
    assert set(manifest_by_id.keys()) == all_icon_ids, "manifest.json vs icons/ mismatch"

    search_index = json.loads((REPO / "search-index.json").read_text(encoding="utf-8"))
    assert set(search_index.keys()) == all_icon_ids, "search-index.json vs icons/ mismatch"

    mcp_index = json.loads((REPO / "mcp-index.json").read_text(encoding="utf-8"))
    assert mcp_index.get("version") == ver, f"mcp-index.json version={mcp_index.get('version')!r} != {ver!r}"
    assert mcp_index.get("count") == len(all_icon_ids), "mcp-index.json count mismatch"
    mcp_by_id = {m["id"]: m for m in mcp_index.get("icons", [])}
    assert set(mcp_by_id.keys()) == all_icon_ids, "mcp-index.json vs icons/ mismatch"

    stubs, schematics, leaves = load_cached_geometry()
    rules_match = stubs == MEMBRANE_STUB_IDS and schematics == SCHEMATIC_FLUX_PARTS
    measured = dict(fresh_measured or {})
    to_measure = []
    cache_errors = []
    source = EDGE_ASSETS.read_text(encoding="utf-8")
    block_of = json.loads(source.split("export const blockOf = ", 1)[1].split(";\n", 1)[0])
    blocks = json.loads(source.split("export const blocks = ", 1)[1].split(";\n", 1)[0])
    sizes = json.loads(source.split("export const blockSizes = ", 1)[1].split(";\n", 1)[0])
    raw_blocks = [zlib.decompress(base64.b85decode(b)) for b in blocks]
    assert sizes == list(map(len, raw_blocks)), "stale Edge asset sizes"
    packed = [unpack_asset_block(json.loads(block), mcp_by_id) for block in raw_blocks]
    assert set(block_of) == all_icon_ids and sum(map(len, packed)) == len(all_icon_ids), "stale Edge assets"
    ns = SVG_NS
    drawings = {}
    for p in svg_files:
        stem = p.stem
        assert ID_RE.match(stem) and len(stem.split("-")) <= 4, f"Invalid stem: {stem}"
        txt = p.read_text(encoding="utf-8")
        root = ET.fromstring(txt)
        assert root.attrib.get("viewBox") == "0 0 256 256"
        assert root.attrib.get("width") == "256" and root.attrib.get("height") == "256"
        style_el = root.find(f"{ns}style")
        assert style_el is not None and style_el.text.strip() == EXPECTED_STYLE.strip()

        top_gs = [c for c in root if c.tag == f"{ns}g"]
        assert len(top_gs) == 1 and top_gs[0].attrib.get("id") == stem

        # Flag renamed copies for review. Keep labels, geometry and painting order.
        # Identical shapes alone cannot establish biological equivalence.
        drawing = ET.canonicalize(txt, strip_text=True, exclude_attrs={"id"})
        key = hashlib.sha256(drawing.encode()).digest()
        previous = drawings.setdefault(key, stem)
        if previous != stem:
            print(f"Review matching artwork in {previous} and {stem} before publishing.")

        seen_ids = set()
        for el in root.iter():
            tag = el.tag.replace(ns, "")
            assert tag not in FORBIDDEN_TAGS, f"{stem}: forbidden <{tag}>"
            assert "scale(" not in el.attrib.get("transform", "")
            if tag in SHAPE_TAGS:
                eid = el.attrib.get("id", "")
                assert eid and ID_RE.match(eid) and not eid.endswith("-0") and eid not in seen_ids
                seen_ids.add(eid)
            if tag == "text":
                assert "solid" in el.attrib.get("class", "").split(), f"{stem}: <text> missing .solid class"
                assert el.attrib.get("font-family") == EXPECTED_FONT_FAMILY, f"{stem}: unexpected <text> font-family"
                assert el.attrib.get("font-weight") == "700", f"{stem}: <text> must use font-weight=700"
                assert el.attrib.get("text-anchor") in {"middle", "start", "end"}, f"{stem}: invalid <text> text-anchor"
                fs = el.attrib.get("font-size", "")
                assert fs.isdigit() and 8 <= int(fs) <= 72, f"{stem}: invalid <text> font-size={fs!r}"
                assert (el.text or "").strip(), f"{stem}: empty <text>"
            for attr in COLOR_ATTRS:
                if attr in el.attrib:
                    assert attr == "fill" and el.attrib[attr] == "none"

        for tag_m in re.finditer(r"<([a-zA-Z0-9]+)\b([^>]*?)>", txt):
            if 'class="' in tag_m.group(2):
                assert re.search(r'\bid="[^"]+"\s+class="[^"]+"', tag_m.group(2)), (
                    f"{stem}: element <{tag_m.group(1)}> must place id=\"...\" immediately before class=\"...\""
                )

        meta_raw = (REPO / "meta" / f"{stem}.json").read_text(encoding="utf-8")
        assert not CJK_RE.search(meta_raw), f"{stem}: non-English CJK characters in meta"
        meta = json.loads(meta_raw)
        assert packed[block_of[stem]][stem] == [txt, meta], f"{stem}: stale Edge asset"

        attrs = re.findall(r'\b(?:d|points|cx|cy|r|rx|ry|x|y|x1|y1|x2|y2|width|height)="([^"]+)"', txt)
        nums = [float(n) for a in attrs for n in re.findall(r"-?\d+(?:\.\d+)?", a)]
        _faithful = any(
            isinstance(r, dict) and r.get("handling") == "faithful-restoration"
            for r in (meta.get("provenance") or [])
        )
        _cats = meta.get("categories") or []
        _decimal_ok = _faithful or (bool(_cats) and _cats[0] in DECIMAL_CATEGORIES)
        if _decimal_ok:
            # Plants, labware, and faithful restorations may use up to 2 decimal places so fine
            # tapering contours, vessel rims, and short curves stay smooth without stair-stepping.
            dec = [n for a in attrs for n in re.findall(r"-?\d+\.\d+", a) if len(n.split(".")[1]) > 2]
            assert not dec, f"{stem}: coordinates may have at most 2 decimal places ({dec[:3]})"
        else:
            assert all(n == int(n) for n in nums), f"{stem}: non-integer coordinate"
        assert set(meta.keys()) - OPTIONAL_META_KEYS == {
            "id", "name", "kind", "categories", "aliases", "description", "palettes",
        }, f"{stem}: unexpected meta keys"
        if "assembly" in meta:
            validate_assembly(stem, meta["assembly"], seen_ids)
        if "illustration" in meta:
            validate_illustration(stem, meta, top_gs[0])
        assert meta["id"] == stem, f"{stem}: meta.id={meta['id']!r} mismatch"
        assert meta["kind"] in VALID_KINDS, f"{stem}: invalid kind"
        assert (
            isinstance(meta["categories"], list)
            and len(meta["categories"]) == 1
            and meta["categories"][0] in VALID_CATEGORIES
        ), f"{stem}: categories must be a 1-element list in VALID_CATEGORIES, got {meta['categories']}"
        validate_series(stem, meta, series_members)
        expected_manifest = {k: meta[k] for k in INDEX_KEYS}
        if "series" in meta:
            expected_manifest["series"] = meta["series"]
            if "illustration" in meta:
                expected_manifest["detail"] = meta["illustration"]["detail"]
        if "tiling" in meta:
            t = meta["tiling"]
            assert isinstance(t, dict) and set(t.keys()) == {"axis", "step", "span"}, f"{stem}: invalid tiling keys"
            assert t["axis"] in {"x", "y"}, f"{stem}: invalid tiling axis"
            assert isinstance(t["step"], int) and 32 <= t["step"] <= 220, f"{stem}: invalid tiling step"
            assert (
                isinstance(t["span"], list)
                and len(t["span"]) == 2
                and all(isinstance(v, int) for v in t["span"])
                and 18 <= t["span"][0] < t["span"][1] <= 238
                and (t["span"][1] - t["span"][0]) == t["step"]
            ), f"{stem}: invalid tiling span"
            expected_manifest["tiling"] = t
        assert manifest_by_id[stem] == expected_manifest
        assert search_index[stem] == build_search_entry(meta), f"{stem}: search-index.json out of sync"
        mcp_entry = mcp_by_id[stem]
        sh = svg_short_hash(txt)
        issue = geometry_cache_issue(mcp_entry, sh, txt, top_gs[0], leaves.get(stem), meta.get("assembly", {}))
        if check_bbox and stem not in measured and (full_bbox or not rules_match or issue):
            to_measure.append((stem, txt, meta.get("assembly", {})))
        if issue:
            cache_errors.append(f"{stem}: {issue}")
        else:
            expected_mcp = build_mcp_entry(meta, mcp_entry["bbox"], sh, txt,
                                           mcp_entry.get("strippedBbox"), mcp_entry.get("membraneY"))
            assert mcp_entry == expected_mcp, f"{stem}: mcp-index.json out of sync"
        for part_id in meta["description"]["parts"]:
            assert part_id in seen_ids, f"{stem}: missing #{part_id}"
        assert meta["palettes"], f"{stem}: empty palettes list"
        seen_pal_ids = set()
        palette_outputs = {}
        for idx, pal in enumerate(meta["palettes"]):
            assert set(pal.keys()) == {"id", "name", "rationale", "fills"}
            assert ID_RE.match(pal["id"]) and pal["id"] not in seen_pal_ids, f"{stem}: invalid/duplicate palette id {pal['id']!r}"
            seen_pal_ids.add(pal["id"])
            for fid, hexv in pal["fills"].items():
                assert fid in seen_ids and HEX_RE.match(hexv)
            rendered = render_color_svg(txt, pal["fills"], root)
            # Child fills may override the only change made to a parent group.
            previous = palette_outputs.setdefault(rendered, pal["id"])
            assert previous == pal["id"], f"{stem}: {previous} and {pal['id']} produce identical SVGs"
            if idx == 0:
                col_txt = (REPO / "icons-color" / f"{stem}.svg").read_text(encoding="utf-8")
                assert col_txt == rendered, f"{stem}: icons-color out of sync"
        if "provenance" in meta:
            validate_provenance(stem, meta["provenance"])
        if "relations" in meta:
            for rk, rv in meta["relations"].items():
                if rk == "anchorPort":
                    assert (
                        isinstance(rv, dict)
                        and set(rv.keys()) == {"id", "x", "y"}
                        and rv["id"] in seen_ids
                        and isinstance(rv["x"], int)
                        and isinstance(rv["y"], int)
                    ), f"{stem}: invalid anchorPort {rv!r}"
                elif rk in RELATION_LIST_KEYS:
                    assert isinstance(rv, list) and len(rv) == len(set(rv)), f"{stem}: duplicate relation targets in {rk}"
                    for t in rv:
                        assert t in all_icon_ids and t != stem, f"{stem}: invalid/self relation target {t!r}"
                else:
                    raise AssertionError(f"{stem}: unknown relation key {rk!r}")

    if to_measure:
        measured.update(measure_bboxes(to_measure))
    for stem, bb in measured.items():
        item = mcp_by_id[stem]
        assert item.get("bbox") == bbox_to_int_quad(bb), f"{stem}: stale bbox"
        stripped = bbox_to_int_quad(bb["stripped"]) if "stripped" in bb else None
        assert item.get("strippedBbox") == stripped, f"{stem}: stale strippedBbox"
        assert item.get("membraneY") == bb.get("membraneY"), f"{stem}: stale membraneY"
        assert leaves.get(stem) == bb["leaves"], f"{stem}: stale leaf boxes"

    assert not cache_errors, f"{cache_errors[0]} (run scripts/sync_repo.py --sync)"
    assert rules_match, "stale geometry stubIds or schematicIds"
    assert list(leaves) == [m["id"] for m in mcp_index["icons"]], "stale geometry key order"
    geometry = geometry_module(leaves).encode()
    assert GEOMETRY.read_bytes() == geometry, "stale geometry"
    edge, catalog = edge_modules(mcp_index, search_index, len(geometry), EDGE_ASSETS.stat().st_size)
    assert EDGE_INDEX.read_text(encoding="utf-8") == edge, "stale Edge postings"
    assert EDGE_CATALOG.read_text(encoding="utf-8") == catalog, "stale Edge dictionary or metadata"
    print(f"Validated {len(svg_files)} grayscale + {len(col_files)} colored SVGs and mcp-index.json successfully.")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--sync", action="store_true")
    browser = ap.add_mutually_exclusive_group()
    browser.add_argument("--no-browser", action="store_true", help="only validate cached geometry in Python")
    browser.add_argument("--full-bbox", action="store_true", help="remeasure all SVGs in Chromium")
    args = ap.parse_args()
    measured = sync_all(use_browser=not args.no_browser, full_bbox=args.full_bbox) if args.sync else {}
    validate(check_bbox=not args.no_browser, full_bbox=args.full_bbox, fresh_measured=measured)
