#!/usr/bin/env python3
"""Repository sync & validation tool: syncs manifest.json, search-index.json, and icons-color/*.svg from icons/*.svg and meta/*.json."""
import argparse
import json
import math
import re
import xml.etree.ElementTree as ET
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
SHAPE_TAGS = {"g", "path", "circle", "ellipse", "rect", "line", "polygon", "polyline", "text"}
FILLABLE_TAGS = {"path", "circle", "ellipse", "rect", "polygon", "text"}
EXPECTED_FONT_FAMILY = "Liberation Sans, Arial, sans-serif"
GRAY_FILL_CLASSES = {"fill", "fill-accent", "fill-deep"}
COLOR_ATTRS = {"fill", "stroke", "style", "stop-color", "flood-color"}
INDEX_KEYS = ("id", "name", "kind", "categories", "aliases")
VALID_KINDS = {"base", "complex", "variant"}
VALID_CATEGORIES = {
    "plants-crops", "plant-anatomy", "cells-membranes", "nucleic-acids",
    "proteins", "molecules-marks", "labware", "omics-charts",
}
RELATION_LIST_KEYS = {
    "pairsWith", "formsComplexes", "components", "matchedViews",
    "attachesTo", "acceptsMarks", "docksInto",
}


NEUTRAL_OUTLINE = "#4a4a4a"


def tonal_outline(hex_color: str) -> str:
    """Mineral Plate B2 outline: same hue, s*1.1+0.05, l*0.42 clamped to [0.10, 0.36].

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


def render_color_svg(gray_svg_text: str, fills_map: dict[str, str]) -> str:
    ns = "{http://www.w3.org/2000/svg}"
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

    # Mineral Plate tonal outlines (DESIGN.md §6): stroked filled parts take a darker shade of their own fill.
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


CORE_VER_RE = re.compile(r"""^const\s+VERSION\s*=\s*['"]([0-9]+\.[0-9]+\.[0-9]+)['"];""", re.MULTILINE)
INDEX_CORE_SRC_RE = re.compile(r'(<script\s+src="catalog-core\.js)(?:\?v=[^"]*)?("></script>)')


def read_catalog_version() -> str:
    core_txt = (REPO / "catalog-core.js").read_text(encoding="utf-8")
    m = CORE_VER_RE.search(core_txt)
    assert m, "catalog-core.js: missing const VERSION = 'X.Y.Z';"
    return m.group(1)


def sync_all():
    manifest_path = REPO / "manifest.json"
    search_index_path = REPO / "search-index.json"
    existing_order = []
    if manifest_path.exists():
        existing = json.loads(manifest_path.read_text(encoding="utf-8"))
        existing_order = [m["id"] for m in existing]

    meta_files = {p.stem: p for p in sorted((REPO / "meta").glob("*.json"))}
    ordered_ids = [i for i in existing_order if i in meta_files] + [
        i for i in sorted(meta_files) if i not in existing_order
    ]

    index_entries = []
    search_entries = {}
    color_dir = REPO / "icons-color"
    color_dir.mkdir(exist_ok=True)

    for icon_id in ordered_ids:
        data = json.loads(meta_files[icon_id].read_text(encoding="utf-8"))
        entry = {k: data[k] for k in INDEX_KEYS}
        if "tiling" in data:
            entry["tiling"] = data["tiling"]
        index_entries.append(entry)
        search_entries[icon_id] = build_search_entry(data)
        gray_txt = (REPO / "icons" / f"{icon_id}.svg").read_text(encoding="utf-8")
        col_txt = render_color_svg(gray_txt, data["palettes"][0]["fills"])
        (color_dir / f"{icon_id}.svg").write_text(col_txt, encoding="utf-8")

    manifest_path.write_text(
        json.dumps(index_entries, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    search_index_path.write_text(
        json.dumps(search_entries, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    ver = read_catalog_version()
    idx_path = REPO / "index.html"
    idx_txt = idx_path.read_text(encoding="utf-8")
    new_idx_txt, n_sub = INDEX_CORE_SRC_RE.subn(rf"\1?v={ver}\2", idx_txt, count=1)
    assert n_sub == 1, "index.html: missing <script src=\"catalog-core.js...\">"
    if new_idx_txt != idx_txt:
        idx_path.write_text(new_idx_txt, encoding="utf-8")
    print(f"Synced manifest.json, search-index.json, icons-color/*.svg ({len(index_entries)} icons), and index.html?v={ver}")


def validate(check_bbox=True):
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
    assert set(manifest_by_id.keys()) == all_icon_ids, "manifest.json vs icons/ mismatch"

    search_index = json.loads((REPO / "search-index.json").read_text(encoding="utf-8"))
    assert set(search_index.keys()) == all_icon_ids, "search-index.json vs icons/ mismatch"

    ns = "{http://www.w3.org/2000/svg}"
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

        attrs = re.findall(r'\b(?:d|points|cx|cy|r|rx|ry|x|y|x1|y1|x2|y2|width|height)="([^"]+)"', txt)
        nums = [float(n) for a in attrs for n in re.findall(r"-?\d+(?:\.\d+)?", a)]
        assert all(n == int(n) for n in nums), f"{stem}: non-integer coordinate"

        meta_raw = (REPO / "meta" / f"{stem}.json").read_text(encoding="utf-8")
        assert not CJK_RE.search(meta_raw), f"{stem}: non-English CJK characters in meta"
        meta = json.loads(meta_raw)
        assert set(meta.keys()) - {"relations", "tiling"} == {
            "id", "name", "kind", "categories", "aliases", "description", "palettes",
        }, f"{stem}: unexpected meta keys"
        assert meta["id"] == stem, f"{stem}: meta.id={meta['id']!r} mismatch"
        assert meta["kind"] in VALID_KINDS, f"{stem}: invalid kind"
        assert (
            isinstance(meta["categories"], list)
            and len(meta["categories"]) == 1
            and meta["categories"][0] in VALID_CATEGORIES
        ), f"{stem}: categories must be a 1-element list in VALID_CATEGORIES, got {meta['categories']}"
        expected_manifest = {k: meta[k] for k in INDEX_KEYS}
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
        for part_id in meta["description"]["parts"]:
            assert part_id in seen_ids, f"{stem}: missing #{part_id}"
        assert meta["palettes"], f"{stem}: empty palettes list"
        seen_pal_ids = set()
        for idx, pal in enumerate(meta["palettes"]):
            assert set(pal.keys()) == {"id", "name", "rationale", "fills"}
            assert ID_RE.match(pal["id"]) and pal["id"] not in seen_pal_ids, f"{stem}: invalid/duplicate palette id {pal['id']!r}"
            seen_pal_ids.add(pal["id"])
            for fid, hexv in pal["fills"].items():
                assert fid in seen_ids and HEX_RE.match(hexv)
            rendered = render_color_svg(txt, pal["fills"])
            if idx == 0:
                col_txt = (REPO / "icons-color" / f"{stem}.svg").read_text(encoding="utf-8")
                assert col_txt == rendered, f"{stem}: icons-color out of sync"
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

    if check_bbox:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            page = browser.new_page()
            for p in svg_files:
                txt = p.read_text(encoding="utf-8")
                page.set_content(f"<html><body style='margin:0'>{txt}</body></html>")
                bb = page.evaluate("""(id) => {
                  const r = document.getElementById(id).getBBox();
                  return {x1: Math.round(r.x*10)/10, y1: Math.round(r.y*10)/10,
                          x2: Math.round((r.x+r.width)*10)/10, y2: Math.round((r.y+r.height)*10)/10};
                }""", p.stem)
                assert bb["x1"] >= 18 and bb["y1"] >= 18 and bb["x2"] <= 238 and bb["y2"] <= 238
            browser.close()
    print(f"Validated {len(svg_files)} grayscale + {len(col_files)} colored SVGs successfully.")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--sync", action="store_true")
    ap.add_argument("--no-browser", action="store_true")
    args = ap.parse_args()
    if args.sync:
        sync_all()
    validate(check_bbox=not args.no_browser)
