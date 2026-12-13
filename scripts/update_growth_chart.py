#!/usr/bin/env python3
"""Generate cute svgcase specimen-briefcase growth SVGs (light & dark) for README.md.

Uses real inline-flattened svgcase Mineral Plate icons from icons-color/*.svg
filling five progressive svgcase briefcases (echoing logo/svgcase.svg) from real git history.
"""
from __future__ import annotations

import json
import re
import subprocess
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
OUT_DIR = REPO / "assets"
SVG_NS = "http://www.w3.org/2000/svg"
XLINK_NS = "http://www.w3.org/1999/xlink"

# Real svgcase icons (lightweight, high-contrast filled shapes on both light & dark backgrounds).
SPECIMEN_IDS = [
    # Stage 1: Nov 30 (1 -> 25)
    "dna-b-helix",
    "mark-methyl",
    # Stage 2: Dec 1 (169)
    "chloroplast",
    "mitochondrion",
    "mark-phospho",
    "micropipette",
    "nucleosome",
    # Stage 3: Dec 2-3 (257)
    "apple-whole",
    "cherry-pair",
    "peach-whole",
    "culture-jar-plant",
    "stoma-kidney-open",
    # Stage 4: Dec 6-7 (397)
    "flask-erlenmeyer",
    "beaker",
    "heatmap-cluster",
    "antibody-igg",
    "petri-dish-top",
    "single-cell-droplet",
    # Stage 5: Dec 8-13 (546)
    "bacteriophage-t4",
    "yeast-budding-cell",
    "circos-collinearity-ring",
    "plant-virus-icosahedral",
    "venn-diagram-three",
    "cue-light-sun",
]


def collect_milestones() -> list[dict]:
    """Read real first-parent git history and build 5 chronological suitcase milestones."""
    log = subprocess.check_output(
        ["git", "log", "--first-parent", "--reverse", "--format=%H|%ad|%ct|%s", "--date=short", "HEAD"],
        cwd=str(REPO),
        text=True,
    ).strip().splitlines()

    by_day: dict[str, int] = {}
    for line in log:
        sha, day, _ts, _msg = line.split("|", 3)
        files = subprocess.check_output(
            ["git", "ls-tree", "-r", "--name-only", sha, "--", "icons"],
            cwd=str(REPO),
            text=True,
        ).strip().splitlines()
        n = sum(1 for f in files if f.endswith(".svg"))
        if n > 0:
            by_day[day] = n

    manifest = json.loads((REPO / "manifest.json").read_text(encoding="utf-8"))
    cur_total = len(manifest)

    def fmt_day(d: str) -> str:
        dt = datetime.strptime(d, "%Y-%m-%d").replace(tzinfo=timezone.utc)
        return dt.strftime("%b %-d")

    days = sorted(by_day.keys())
    latest_day = days[-1] if days else datetime.now(tz=timezone.utc).strftime("%Y-%m-%d")

    c1 = by_day.get("2026-11-30", by_day[days[0]])
    c2 = by_day.get("2026-12-01", c1)
    c3 = by_day.get("2026-12-03", by_day.get("2026-12-02", c2))
    c4 = by_day.get("2026-12-07", by_day.get("2026-12-06", c3))
    c5 = cur_total

    return [
        {
            "count": c1,
            "count_label": f"{c1}",
            "sub_count": "1 → 25",
            "date": "Nov 30",
            "caption": "DNA & tracks",
        },
        {
            "count": c2,
            "count_label": f"{c2}",
            "sub_count": f"+{c2 - c1}",
            "date": "Dec 1",
            "caption": "cells & PTMs",
        },
        {
            "count": c3,
            "count_label": f"{c3}",
            "sub_count": f"+{c3 - c2}",
            "date": "Dec 3",
            "caption": "crops & stress",
        },
        {
            "count": c4,
            "count_label": f"{c4}",
            "sub_count": f"+{c4 - c3}",
            "date": "Dec 6–7",
            "caption": "labware & omics",
        },
        {
            "count": c5,
            "count_label": f"{c5}",
            "sub_count": f"+{c5 - c4}",
            "date": f"Dec 8–{fmt_day(latest_day).split()[-1]}" if latest_day.startswith("2026-12-") else fmt_day(latest_day),
            "caption": "500+ & MCP",
        },
    ]


def esc(s: str) -> str:
    return (
        str(s)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def parse_css_rules(css_text: str) -> list[tuple[list[str], int, int, list[tuple[str, str]]]]:
    clean = re.sub(r"/\*[\s\S]*?\*/", "", css_text or "")
    rules = []
    order = 0
    for m in re.finditer(r"([^{}]+)\{([^{}]*)\}", clean):
        sels = [s.strip() for s in m.group(1).split(",") if s.strip()]
        decls = []
        for part in m.group(2).split(";"):
            if ":" not in part:
                continue
            k, v = part.split(":", 1)
            k, v = k.strip().lower(), v.strip()
            if k and v:
                decls.append((k, v))
        if not decls:
            continue
        for sel in sels:
            cls = re.findall(r"\.([a-zA-Z0-9_-]+)", sel)
            if cls:
                rules.append((cls, len(cls), order, decls))
                order += 1
    return rules


def flatten_icon_to_def(icon_id: str, bbox: list[int], stroke_boost: float = 1.6) -> str:
    """Flatten icons-color/{icon_id}.svg into a centered <g id='ic-{icon_id}'> normalized to ~24x24."""
    raw = (REPO / "icons-color" / f"{icon_id}.svg").read_text(encoding="utf-8")
    root = ET.fromstring(raw)
    ns = f"{{{SVG_NS}}}"

    style_el = root.find(f"{ns}style")
    rules = parse_css_rules(style_el.text if style_el is not None else "")
    top_g = root.find(f"{ns}g")
    assert top_g is not None, f"Missing top <g> in {icon_id}"

    bx1, by1, bx2, by2 = bbox
    bw, bh = max(1, bx2 - bx1), max(1, by2 - by1)
    scale = 24.0 / max(bw, bh)
    cx, cy = (bx1 + bx2) / 2.0, (by1 + by2) / 2.0

    def serialize(el: ET.Element) -> str:
        tag = el.tag.replace(ns, "")
        if tag == "style":
            return ""
        attrs = dict(el.attrib)
        attrs.pop("id", None)
        cls_str = attrs.pop("class", "")
        if cls_str:
            cls_set = set(cls_str.split())
            matched = sorted(
                (r for r in rules if all(c in cls_set for c in r[0])),
                key=lambda r: (r[1], r[2]),
            )
            computed: dict[str, str] = {}
            for _, _, _, decls in matched:
                for k, v in decls:
                    computed[k] = v
            for k, v in computed.items():
                if k == "stroke-width":
                    try:
                        sw = float(v) * stroke_boost
                        attrs[k] = f"{sw:.2f}".rstrip("0").rstrip(".")
                        continue
                    except ValueError:
                        pass
                attrs[k] = v

        attr_str = "".join(f' {k}="{esc(v)}"' for k, v in attrs.items())
        children = [serialize(c) for c in el]
        text = esc((el.text or "").strip()) if tag == "text" else ""
        if not children and not text:
            return f"<{tag}{attr_str}/>"
        inner = text + "".join(children)
        return f"<{tag}{attr_str}>{inner}</{tag}>"

    inner_xml = "".join(serialize(c) for c in top_g)
    tf = f"scale({scale:.4f}) translate({-cx:.1f} {-cy:.1f})"
    return f'    <g id="ic-{icon_id}" transform="{tf}">{inner_xml}</g>'


def build_case_specimens(stage_idx: int) -> tuple[list[tuple[str, float, float, float, float]], list[tuple[str, float, float, float, float]]]:
    """Return (inside_items, peeking_items) as (icon_id, x, y, scale, rot_deg) in briefcase coords (0..136, 0..90)."""
    if stage_idx == 0:
        return (
            [
                ("dna-b-helix", 46, 73, 1.02, -8),
                ("mark-methyl", 84, 75, 0.88, 7),
            ],
            [],
        )
    if stage_idx == 1:
        return (
            [
                ("dna-b-helix", 22, 73, 1.0, -7),
                ("chloroplast", 48, 74, 1.08, -3),
                ("mitochondrion", 76, 74, 1.05, 4),
                ("mark-phospho", 100, 74, 0.85, 8),
                ("micropipette", 118, 73, 0.96, 12),
            ],
            [],
        )
    if stage_idx == 2:
        return (
            [
                ("dna-b-helix", 20, 74, 0.95, -6),
                ("chloroplast", 46, 75, 1.02, -2),
                ("mitochondrion", 73, 75, 1.0, 3),
                ("nucleosome", 98, 74, 0.96, -4),
                ("micropipette", 119, 73, 0.92, 10),
                ("apple-whole", 30, 52, 0.96, -7),
                ("cherry-pair", 56, 51, 0.98, 5),
                ("culture-jar-plant", 84, 52, 0.95, -3),
                ("stoma-kidney-open", 109, 53, 0.92, 6),
            ],
            [],
        )
    if stage_idx == 3:
        return (
            [
                ("dna-b-helix", 19, 75, 0.92, -6),
                ("chloroplast", 44, 76, 0.98, -2),
                ("mitochondrion", 70, 76, 0.96, 3),
                ("nucleosome", 95, 75, 0.92, -3),
                ("micropipette", 118, 74, 0.9, 10),
                ("apple-whole", 24, 53, 0.92, -6),
                ("cherry-pair", 49, 52, 0.95, 5),
                ("culture-jar-plant", 75, 53, 0.92, -3),
                ("peach-whole", 99, 53, 0.92, 5),
                ("stoma-kidney-open", 119, 54, 0.88, -5),
                ("flask-erlenmeyer", 22, 31, 0.92, -5),
                ("heatmap-cluster", 49, 31, 0.9, 2),
                ("antibody-igg", 75, 31, 0.92, -4),
                ("single-cell-droplet", 100, 31, 0.9, 4),
                ("beaker", 120, 31, 0.86, 6),
            ],
            [],
        )
    return (
        [
            ("dna-b-helix", 18, 76, 0.9, -6),
            ("chloroplast", 43, 76, 0.96, -2),
            ("mitochondrion", 68, 76, 0.94, 3),
            ("nucleosome", 93, 76, 0.9, -3),
            ("micropipette", 117, 75, 0.88, 9),
            ("apple-whole", 21, 56, 0.9, -6),
            ("cherry-pair", 46, 56, 0.92, 5),
            ("culture-jar-plant", 71, 56, 0.9, -3),
            ("peach-whole", 95, 56, 0.9, 5),
            ("stoma-kidney-open", 118, 56, 0.86, -4),
            ("flask-erlenmeyer", 20, 36, 0.88, -5),
            ("heatmap-cluster", 45, 36, 0.86, 2),
            ("antibody-igg", 70, 36, 0.88, -4),
            ("single-cell-droplet", 95, 36, 0.86, 4),
            ("petri-dish-top", 118, 36, 0.86, 6),
            ("bacteriophage-t4", 22, 16, 0.86, -6),
            ("circos-collinearity-ring", 47, 16, 0.86, 3),
            ("yeast-budding-cell", 72, 16, 0.86, -4),
            ("venn-diagram-three", 96, 16, 0.84, 5),
            ("plant-virus-icosahedral", 118, 16, 0.84, -5),
        ],
        [
            # Playfully peeking on the left of the handle; right side stays cleanly reserved for the luggage tag!
            ("cherry-pair", 19, -7, 0.84, -14),
            ("cue-light-sun", 39, -5, 0.68, 10),
        ],
    )


def render_svg(milestones: list[dict], bboxes: dict[str, list[int]], dark: bool) -> str:
    W, H = 860, 260
    font = "Liberation Sans, -apple-system, BlinkMacSystemFont, Segoe UI, Helvetica, Arial, sans-serif"
    mono = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"

    if not dark:
        ink = "#1f2328"
        muted = "#57606a"
        faint = "#8c959f"
        case_bg = "#ffffff"
        fill_tint = "#edf5ef"
        fill_line = "#8bbb9a"
        arrow_col = "#9da3aa"
        delta_col = "#3d7a50"
        tag_bg = "#f7f2e3"
        tag_bd = "#9a813c"
        tag_tx = "#5c4a1b"
        bio_col = "#d0d7de"
    else:
        ink = "#e6edf3"
        muted = "#8b949e"
        faint = "#6e7681"
        case_bg = "#161b22"
        fill_tint = "#1b2b22"
        fill_line = "#4b8b5e"
        arrow_col = "#484f58"
        delta_col = "#7ec495"
        tag_bg = "#2b2517"
        tag_bd = "#cdb779"
        tag_tx = "#f7f2e3"
        bio_col = "#30363d"

    defs_icons = [flatten_icon_to_def(cid, bboxes[cid]) for cid in SPECIMEN_IDS]

    cw, ch = 136.0, 90.0
    gap = 34.0
    total_row_w = 5 * cw + 4 * gap
    start_x = (W - total_row_w) / 2.0
    case_y = 88.0
    max_count = max(m["count"] for m in milestones)
    milestone_tag_lbl = f"{(max_count // 100) * 100}+!"

    clip_defs = []
    cases_svg = []
    arrows_svg = []

    for idx, m in enumerate(milestones):
        bx = start_x + idx * (cw + gap)
        by = case_y
        ratio = max(0.06, min(1.0, m["count"] / max_count))
        fill_h = ch * ratio
        fill_y = ch - fill_h

        clip_id = f"clip-case-{idx}"
        clip_defs.append(f'    <clipPath id="{clip_id}"><rect x="1.5" y="1.5" width="{cw - 3:.1f}" height="{ch - 3:.1f}" rx="4.5"/></clipPath>')

        inside, peeking = build_case_specimens(idx)
        inside_uses = [
            f'        <use href="#ic-{cid}" xlink:href="#ic-{cid}" transform="translate({ix:.1f} {iy:.1f}){f" rotate({rot})" if rot else ""} scale({sc:.2f})"/>'
            for cid, ix, iy, sc, rot in inside
        ]
        peeking_uses = [
            f'      <use href="#ic-{cid}" xlink:href="#ic-{cid}" transform="translate({ix:.1f} {iy:.1f}){f" rotate({rot})" if rot else ""} scale({sc:.2f})"/>'
            for cid, ix, iy, sc, rot in peeking
        ]

        # Centered faint "bio|" callback to logo/svgcase.svg in spacious Case 1
        bio_mark = ""
        if idx == 0:
            bio_mark = (
                f'      <text x="64" y="42" text-anchor="middle" font-family="{mono}" font-size="18" font-weight="600" fill="{bio_col}">bio</text>'
                f'<line x1="83" y1="26" x2="83" y2="45" stroke="{bio_col}" stroke-width="1.7" stroke-linecap="round"/>'
            )

        hx1, hx2, hy_top = 49.0, 87.0, -13.0
        handle_d = f"M{hx1:.0f} 0 V{hy_top + 5:.0f} Q{hx1:.0f} {hy_top:.0f} {hx1 + 5:.0f} {hy_top:.0f} H{hx2 - 5:.0f} Q{hx2:.0f} {hy_top:.0f} {hx2:.0f} {hy_top + 5:.0f} V0"

        tag_svg = ""
        if idx == 4:
            tag_svg = f'''      <g transform="translate(88 -10)">
        <path d="M-2 2 Q9 -4 17 2" fill="none" stroke="{tag_bd}" stroke-width="1.3" stroke-linecap="round"/>
        <g transform="translate(16 2) rotate(-8)">
          <rect x="0" y="-8.5" width="42" height="17" rx="4" fill="{tag_bg}" stroke="{tag_bd}" stroke-width="1.3"/>
          <circle cx="5.5" cy="0" r="1.6" fill="{case_bg}" stroke="{tag_bd}" stroke-width="1.1"/>
          <text x="25" y="3.6" text-anchor="middle" font-family="{font}" font-size="9.5" font-weight="800" fill="{tag_tx}">{esc(milestone_tag_lbl)}</text>
        </g>
      </g>'''

        waterline = (
            f'        <line x1="2" y1="{fill_y:.1f}" x2="{cw - 2:.1f}" y2="{fill_y:.1f}" stroke="{fill_line}" stroke-width="1" stroke-dasharray="3 3" opacity="0.8"/>'
            if ratio < 0.98
            else ""
        )

        # Uniform aligned header baseline across all 5 cases
        top_y = -32
        delta_txt = esc(m["sub_count"])
        header_svg = f'''      <text x="{cw / 2:.1f}" y="{top_y - 14}" text-anchor="middle" font-family="{font}" font-size="22" font-weight="800" fill="{ink}">{esc(m["count_label"])}</text>
      <text x="{cw / 2:.1f}" y="{top_y + 2}" text-anchor="middle" font-family="{mono}" font-size="10.5" font-weight="600" fill="{delta_col if idx > 0 else muted}">{delta_txt}</text>'''

        footer_svg = f'''      <text x="{cw / 2:.1f}" y="{ch + 24:.0f}" text-anchor="middle" font-family="{font}" font-size="12.5" font-weight="700" fill="{ink}">{esc(m["date"])}</text>
      <text x="{cw / 2:.1f}" y="{ch + 41:.0f}" text-anchor="middle" font-family="{font}" font-size="11" font-weight="500" fill="{muted}">{esc(m["caption"])}</text>'''

        cases_svg.append(f'''  <g id="stage-{idx + 1}" transform="translate({bx:.1f} {by:.1f})">
{header_svg}
    <path d="{handle_d}" fill="none" stroke="{ink}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="0" y="0" width="{cw:.0f}" height="{ch:.0f}" rx="6" fill="{case_bg}"/>
    <g clip-path="url(#{clip_id})">
      <rect x="0" y="{fill_y:.1f}" width="{cw:.0f}" height="{fill_h + 2:.1f}" fill="{fill_tint}"/>
{waterline}
{bio_mark}
{chr(10).join(inside_uses)}
    </g>
    <rect x="0" y="0" width="{cw:.0f}" height="{ch:.0f}" rx="6" fill="none" stroke="{ink}" stroke-width="2.7"/>
{chr(10).join(peeking_uses)}
{tag_svg}
{footer_svg}
  </g>''')

        if idx < len(milestones) - 1:
            ax = bx + cw + 8.0
            ay = by + ch / 2.0
            arrows_svg.append(
                f'  <path d="M{ax:.1f} {ay:.1f} H{ax + 15:.1f} M{ax + 10.5:.1f} {ay - 4.5:.1f} L{ax + 15.5:.1f} {ay:.1f} L{ax + 10.5:.1f} {ay + 4.5:.1f}" '
                f'fill="none" stroke="{arrow_col}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'
            )

    bottom_note = (
        f'  <text x="{W / 2:.0f}" y="{H - 12}" text-anchor="middle" font-family="{font}" font-size="11" font-weight="500" fill="{faint}">'
        f'How the svgcase filled up · {milestones[-1]["count"]} Mineral Plate elements across 8 categories (Nov 30 – Dec 13, 2026)'
        f'</text>'
    )

    return f'''<svg xmlns="{SVG_NS}" xmlns:xlink="{XLINK_NS}" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-label="How svgcase grew from 1 to {milestones[-1]["count"]} scientific vector elements across 5 stages">
  <defs>
{chr(10).join(clip_defs)}
{chr(10).join(defs_icons)}
  </defs>

{chr(10).join(cases_svg)}
{chr(10).join(arrows_svg)}
{bottom_note}
</svg>
'''


def main() -> None:
    mcp_data = json.loads((REPO / "mcp-index.json").read_text(encoding="utf-8"))
    bboxes = {ic["id"]: ic["bbox"] for ic in mcp_data["icons"]}
    milestones = collect_milestones()
    OUT_DIR.mkdir(exist_ok=True)
    light_svg = render_svg(milestones, bboxes, dark=False)
    dark_svg = render_svg(milestones, bboxes, dark=True)
    ET.fromstring(light_svg)
    ET.fromstring(dark_svg)
    (OUT_DIR / "growth-chart.svg").write_text(light_svg, encoding="utf-8")
    (OUT_DIR / "growth-chart-dark.svg").write_text(dark_svg, encoding="utf-8")
    print(
        f"Generated & validated specimen-briefcase charts: light={len(light_svg)//1024}KB, dark={len(dark_svg)//1024}KB "
        f"({[m['count'] for m in milestones]})"
    )


if __name__ == "__main__":
    main()
