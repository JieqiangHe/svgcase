#!/usr/bin/env python3
"""Generate compact, low-noise Mineral Plate overview SVGs (light & dark) for README.md.

Reads real first-parent git history, manifest.json, meta/*.json, and git tags to emit
zero-dependency, system-font SVGs (800x178) aligned with GitHub Light & Dark themes.
"""
from __future__ import annotations

import html
import json
import math
import subprocess
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
OUT_DIR = REPO / "assets"

SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"
MONO = "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace"

# Mineral Plate T1 (Herbarium) category palette calibrated for GitHub Light & Dark cards.
CAT_STYLE: dict[str, tuple[str, str, str]] = {
    "omics-charts":    ("Omics & Charts",    "#7a6b96", "#a494c2"),  # violet
    "nucleic-acids":   ("Nucleic Acids",     "#4f7399", "#7ba4cf"),  # blue
    "plant-anatomy":   ("Plant Anatomy",     "#96764f", "#c2a27a"),  # earth
    "proteins":        ("Proteins",          "#43827a", "#6db5ac"),  # teal
    "molecules-marks": ("Molecules & Marks", "#b06158", "#d6867d"),  # red / clay
    "labware":         ("Labware",           "#737f8a", "#93a0ad"),  # neutral
    "cells-membranes": ("Cells & Membranes", "#b59a47", "#d6be6d"),  # yellow / ochre
    "plants-crops":    ("Plants & Crops",    "#47875b", "#6db583"),  # green
}


def collect_data() -> dict:
    """Collect real catalog metrics and first-parent daily icon history from git."""
    manifest = json.loads((REPO / "manifest.json").read_text(encoding="utf-8"))
    metas = [
        json.loads(p.read_text(encoding="utf-8"))
        for p in sorted((REPO / "meta").glob("*.json"))
    ]
    total = len(manifest)
    total_parts = sum(len(m["description"]["parts"]) for m in metas)

    counts = Counter(m["categories"][0] for m in manifest)
    cats = []
    for slug, cnt in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0])):
        label, col_l, col_d = CAT_STYLE.get(slug, (slug, "#737f8a", "#93a0ad"))
        cats.append({
            "slug": slug,
            "label": label,
            "count": cnt,
            "light": col_l,
            "dark": col_d,
        })

    log = subprocess.check_output(
        ["git", "log", "--first-parent", "--reverse", "--format=%H|%ct|%s", "HEAD"],
        cwd=str(REPO),
        text=True,
    ).strip().splitlines()

    day_end: dict[str, int] = {}
    prev_set: set[str] = set()
    first_day: datetime | None = None
    last_day: datetime | None = None

    for line in log:
        sha, ct, _msg = line.split("|", 2)
        dt = datetime.fromtimestamp(int(ct), tz=timezone.utc)
        ds = dt.strftime("%Y-%m-%d")
        files = subprocess.check_output(
            ["git", "ls-tree", "-r", "--name-only", sha, "--", "icons"],
            cwd=str(REPO),
            text=True,
        ).strip().splitlines()
        cur_set = {f for f in files if f.endswith(".svg")}
        if not cur_set and first_day is None:
            continue
        if first_day is None:
            first_day = datetime(dt.year, dt.month, dt.day, tzinfo=timezone.utc)
        last_day = datetime(dt.year, dt.month, dt.day, tzinfo=timezone.utc)
        day_end[ds] = len(cur_set)
        prev_set = cur_set

    daily: list[dict] = []
    if first_day is not None and last_day is not None:
        cur_d = first_day
        running = 0
        while cur_d <= last_day:
            ds = cur_d.strftime("%Y-%m-%d")
            if ds in day_end:
                running = day_end[ds]
            daily.append({
                "date": ds,
                "dt": cur_d,
                "label": cur_d.strftime("%b %-d"),
                "total": running,
            })
            cur_d += timedelta(days=1)

    if daily and daily[-1]["total"] != total:
        today = datetime.now(tz=timezone.utc)
        today_mid = datetime(today.year, today.month, today.day, tzinfo=timezone.utc)
        if daily[-1]["dt"] == today_mid:
            daily[-1]["total"] = total
        else:
            daily.append({
                "date": today_mid.strftime("%Y-%m-%d"),
                "dt": today_mid,
                "label": today_mid.strftime("%b %-d"),
                "total": total,
            })

    tags = subprocess.check_output(
        ["git", "tag", "-l", "--sort=-creatordate"],
        cwd=str(REPO),
        text=True,
    ).strip().splitlines()
    version = tags[0] if tags else "v1.0.0"

    return {
        "total": total,
        "parts": total_parts,
        "cats": cats,
        "daily": daily,
        "version": version,
    }


def nice_y_max(peak: int) -> int:
    """Clean Y-axis ceiling leaving quiet visual headroom above the peak."""
    target = max(100.0, peak * 1.12)
    step = 100 if target <= 1000 else 200
    return int(math.ceil(target / step) * step)


def theme_tokens(dark: bool) -> dict[str, str]:
    if dark:
        return {
            "card": "#161b22",
            "border": "#30363d",
            "divider": "#262c36",
            "track": "#21262d",
            "pill_bg": "#21262d",
            "pill_border": "#30363d",
            "fg": "#e6edf3",
            "fg2": "#9198a1",
            "fg3": "#6e7681",
            "line": "#7ba4cf",
            "grid": "#262c36",
            "axis": "#30363d",
        }
    return {
        "card": "#ffffff",
        "border": "#d0d7de",
        "divider": "#eaeef2",
        "track": "#eff2f5",
        "pill_bg": "#f6f8fa",
        "pill_border": "#d8dee4",
        "fg": "#1f2328",
        "fg2": "#59636e",
        "fg3": "#76818e",
        "line": "#4b698b",
        "grid": "#eaeef2",
        "axis": "#d8dee4",
    }


def render_svg(data: dict, dark: bool) -> str:
    W, H = 800, 178
    t = theme_tokens(dark)
    ck = "dark" if dark else "light"
    cats = data["cats"]
    series = data["daily"]
    total = data["total"]

    pad_x = 24
    split_x = 412.5

    # ── Left Column: Hero Count + Clean Single-Series Area Curve ──────────────
    lx1 = 388.0
    px0, px1 = float(pad_x), 385.0
    py0, py1 = 76.0, 144.0
    pw, ph = px1 - px0, py1 - py0
    peak_val = max((d["total"] for d in series), default=total)
    y_max = nice_y_max(max(peak_val, total))
    n_pts = len(series)
    step_x = pw / max(1, n_pts - 1)

    mid_y = py0 + ph * 0.5
    pts = [(px0 + i * step_x, py1 - (d["total"] / y_max) * ph) for i, d in enumerate(series)]
    line_d = " ".join(f'{"M" if i == 0 else "L"}{x:.1f} {y:.1f}' for i, (x, y) in enumerate(pts))
    area_d = f'{line_d} L{pts[-1][0]:.1f} {py1:.1f} L{pts[0][0]:.1f} {py1:.1f} Z'
    ex, ey = pts[-1]

    # Just 3 calm X-axis anchors: start, midpoint, end
    tick_idxs = [0, (n_pts - 1) // 2, n_pts - 1] if n_pts >= 3 else list(range(n_pts))
    ticks_svg: list[str] = []
    for ti in tick_idxs:
        tx = lx1 if ti == n_pts - 1 else (px0 + ti * step_x)
        anchor = "start" if ti == 0 else ("end" if ti == n_pts - 1 else "middle")
        ticks_svg.append(
            f'    <text x="{tx:.1f}" y="160" text-anchor="{anchor}" font-family="{MONO}" '
            f'font-size="10" fill="{t["fg3"]}">{html.escape(series[ti]["label"])}</text>'
        )

    # ── Right Column: 8 Clean Category Bars (Counts Only, No % Duplication) ───
    rx0 = 436.0
    rx1 = float(W - pad_x)       # 776.0
    bar_x0 = rx0 + 114.0         # 550.0
    bar_max_w = (rx1 - 36.0) - bar_x0  # 190.0
    max_cat = max(1, cats[0]["count"]) if cats else 1

    bars_svg: list[str] = []
    row_y0 = 49.0
    row_step = 15.8
    for i, c in enumerate(cats):
        yy = row_y0 + i * row_step
        bw = max(6.0, (c["count"] / max_cat) * bar_max_w)
        bars_svg.append(
            f'    <text x="{rx0:.1f}" y="{yy:.1f}" font-family="{SANS}" font-size="11.2" '
            f'font-weight="500" fill="{t["fg"]}">{html.escape(c["label"])}</text>'
        )
        bars_svg.append(
            f'    <rect x="{bar_x0:.1f}" y="{yy - 7.2:.1f}" width="{bar_max_w:.1f}" height="6.5" '
            f'rx="3.25" fill="{t["track"]}"/>'
        )
        bars_svg.append(
            f'    <rect x="{bar_x0:.1f}" y="{yy - 7.2:.1f}" width="{bw:.1f}" height="6.5" '
            f'rx="3.25" fill="{c[ck]}"/>'
        )
        bars_svg.append(
            f'    <text x="{rx1:.1f}" y="{yy:.1f}" text-anchor="end" font-family="{SANS}" '
            f'font-size="11" font-weight="600" fill="{t["fg2"]}" '
            f'style="font-variant-numeric:tabular-nums">{c["count"]}</text>'
        )

    ver_esc = html.escape(data["version"])
    ver_w = max(38, len(data["version"]) * 6.4 + 10)

    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-label="svgcase overview: {total} elements and {data["parts"]} editable parts across {len(cats)} categories">
  <defs>
    <linearGradient id="scArea" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="{t["line"]}" stop-opacity="{"0.24" if dark else "0.15"}"/>
      <stop offset="100%" stop-color="{t["line"]}" stop-opacity="0.0"/>
    </linearGradient>
  </defs>

  <rect x="0.5" y="0.5" width="{W - 1}" height="{H - 1}" rx="10" fill="{t["card"]}" stroke="{t["border"]}" stroke-width="1"/>
  <line x1="{split_x:.1f}" y1="20" x2="{split_x:.1f}" y2="{H - 20}" stroke="{t["divider"]}" stroke-width="1"/>

  <!-- Left column: Hero metric + airy growth curve -->
  <text x="{pad_x}" y="27" font-family="{MONO}" font-size="10" font-weight="600" letter-spacing="0.6" fill="{t["fg3"]}">ELEMENTS</text>
  <rect x="{lx1 - ver_w:.1f}" y="15.5" width="{ver_w:.0f}" height="16" rx="4" fill="{t["pill_bg"]}" stroke="{t["pill_border"]}" stroke-width="1"/>
  <text x="{lx1 - ver_w / 2:.1f}" y="26.5" text-anchor="middle" font-family="{MONO}" font-size="9.5" font-weight="500" fill="{t["fg2"]}">{ver_esc}</text>

  <text x="{pad_x}" y="56" font-family="{SANS}" font-size="25" font-weight="700" fill="{t["fg"]}" style="font-variant-numeric:tabular-nums">{total}</text>
  <text x="{lx1:.1f}" y="54" text-anchor="end" font-family="{SANS}" font-size="11.5" fill="{t["fg3"]}" style="font-variant-numeric:tabular-nums">{data["parts"]:,} editable parts</text>

  <g>
    <line x1="{px0:.1f}" y1="{mid_y:.1f}" x2="{px1:.1f}" y2="{mid_y:.1f}" stroke="{t["grid"]}" stroke-width="1" stroke-dasharray="2.5 3.5"/>
    <line x1="{px0:.1f}" y1="{py1:.1f}" x2="{px1:.1f}" y2="{py1:.1f}" stroke="{t["axis"]}" stroke-width="1"/>
    <path d="{area_d}" fill="url(#scArea)"/>
    <path d="{line_d}" fill="none" stroke="{t["line"]}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="{ex:.1f}" cy="{ey:.1f}" r="6.5" fill="{t["line"]}" fill-opacity="0.20"/>
    <circle cx="{ex:.1f}" cy="{ey:.1f}" r="3.3" fill="{t["line"]}" stroke="{t["card"]}" stroke-width="1.6"/>
{chr(10).join(ticks_svg)}
  </g>

  <!-- Right column: 8 categories -->
  <text x="{rx0:.1f}" y="27" font-family="{MONO}" font-size="10" font-weight="600" letter-spacing="0.6" fill="{t["fg3"]}">BY CATEGORY</text>
  <text x="{rx1:.1f}" y="27" text-anchor="end" font-family="{MONO}" font-size="10" fill="{t["fg3"]}">svgcase.svguest.online</text>
  <g>
{chr(10).join(bars_svg)}
  </g>
</svg>
'''


def main() -> None:
    data = collect_data()
    OUT_DIR.mkdir(exist_ok=True)
    light_svg = render_svg(data, dark=False)
    dark_svg = render_svg(data, dark=True)
    ET.fromstring(light_svg)
    ET.fromstring(dark_svg)
    (OUT_DIR / "growth-chart.svg").write_text(light_svg, encoding="utf-8")
    (OUT_DIR / "growth-chart-dark.svg").write_text(dark_svg, encoding="utf-8")
    print(
        f"Generated clean Mineral Plate overview SVGs: "
        f"light={len(light_svg):,}B, dark={len(dark_svg):,}B "
        f"({data['total']} elements, {data['parts']} parts, {data['version']})"
    )


if __name__ == "__main__":
    main()
