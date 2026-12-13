#!/usr/bin/env python3
"""Generate cute Mineral Plate element-growth SVGs (light & dark) for README.md from git history & manifest.json."""
from __future__ import annotations

import json
import math
import subprocess
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
OUT_DIR = REPO / "assets"

# Mineral Plate T1 colors: (label, light_fill, light_stroke, dark_fill, dark_stroke)
CAT_META = {
    "omics-charts":    ("Omics & Charts",    "#ccc5d8", "#655681", "#7e7199", "#ccc5d8"),
    "nucleic-acids":   ("Nucleic Acids",     "#c0cedd", "#4b698b", "#5c7ca0", "#c0cedd"),
    "plant-anatomy":   ("Plant Anatomy",     "#d4c2a3", "#6e5638", "#8f7553", "#d4c2a3"),
    "proteins":        ("Proteins",          "#c2dbd8", "#4d8981", "#558f87", "#c2dbd8"),
    "molecules-marks": ("Molecules & Marks", "#e3caba", "#98623e", "#a87654", "#e3caba"),
    "labware":         ("Labware & Assays",  "#cbcfd2", "#606b76", "#6e7985", "#cbcfd2"),
    "cells-membranes": ("Cells & Membranes", "#e7dab6", "#9a813c", "#a38c4c", "#e7dab6"),
    "plants-crops":    ("Plants & Crops",    "#c1dcc9", "#4b8b5e", "#56966a", "#c1dcc9"),
}


def collect_history() -> list[tuple[datetime, int, str]]:
    """Collect (timestamp_utc, icon_count, subject) along first-parent git history starting from first icon."""
    log = subprocess.check_output(
        ["git", "log", "--first-parent", "--reverse", "--format=%H|%ct|%s", "HEAD"],
        cwd=str(REPO),
        text=True,
    ).strip().splitlines()

    pts: list[tuple[datetime, int, str]] = []
    for line in log:
        sha, ts_str, msg = line.split("|", 2)
        files = subprocess.check_output(
            ["git", "ls-tree", "-r", "--name-only", sha, "--", "icons"],
            cwd=str(REPO),
            text=True,
        ).strip().splitlines()
        n = sum(1 for f in files if f.endswith(".svg"))
        if n == 0 and not pts:
            continue
        dt = datetime.fromtimestamp(int(ts_str), tz=timezone.utc)
        pts.append((dt, n, msg))

    manifest = json.loads((REPO / "manifest.json").read_text(encoding="utf-8"))
    cur_n = len(manifest)
    if pts and pts[-1][1] != cur_n:
        pts.append((datetime.now(tz=timezone.utc), cur_n, "Current catalog"))
    return pts


def collect_categories() -> list[tuple[str, int]]:
    manifest = json.loads((REPO / "manifest.json").read_text(encoding="utf-8"))
    counts = Counter(m["categories"][0] for m in manifest)
    return sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))


def compress_points(pts: list[tuple[datetime, int, str]]) -> list[tuple[float, int, str]]:
    """Keep all count-changing points plus start and end, mapped to fractional days since first icon."""
    t0 = pts[0][0]
    t0_midnight = datetime(t0.year, t0.month, t0.day, tzinfo=timezone.utc)
    kept: list[tuple[float, int, str]] = []
    prev_n = -1
    for i, (dt, n, msg) in enumerate(pts):
        day_f = (dt - t0_midnight).total_seconds() / 86400.0
        if i == 0 or i == len(pts) - 1 or n != prev_n:
            kept.append((day_f, n, msg))
            prev_n = n
    return kept


def smooth_monotone_path(coords: list[tuple[float, float]]) -> str:
    """Fritsch-Carlson monotone cubic spline (smooth, zero overshoot on plateaus)."""
    if not coords:
        return ""
    if len(coords) == 1:
        return f"M{coords[0][0]:.1f} {coords[0][1]:.1f}"
    filtered: list[tuple[float, float]] = [coords[0]]
    for pt in coords[1:-1]:
        if abs(pt[0] - filtered[-1][0]) >= 1.8 or abs(pt[1] - filtered[-1][1]) >= 4.0:
            filtered.append(pt)
    filtered.append(coords[-1])

    n = len(filtered)
    xs = [p[0] for p in filtered]
    ys = [p[1] for p in filtered]
    ds = [(ys[i + 1] - ys[i]) / max(0.01, xs[i + 1] - xs[i]) for i in range(n - 1)]

    m = [0.0] * n
    m[0] = ds[0]
    m[-1] = ds[-1]
    for i in range(1, n - 1):
        m[i] = 0.0 if ds[i - 1] * ds[i] <= 0 else (ds[i - 1] + ds[i]) * 0.5

    for i in range(n - 1):
        if abs(ds[i]) < 1e-6:
            m[i] = 0.0
            m[i + 1] = 0.0
        else:
            a = m[i] / ds[i]
            b = m[i + 1] / ds[i]
            h = math.hypot(a, b)
            if h > 3.0:
                t = 3.0 / h
                m[i] = t * a * ds[i]
                m[i + 1] = t * b * ds[i]

    segs = [f"M{xs[0]:.1f} {ys[0]:.1f}"]
    for i in range(n - 1):
        dx = xs[i + 1] - xs[i]
        c1x = xs[i] + dx / 3.0
        c1y = ys[i] + m[i] * dx / 3.0
        c2x = xs[i + 1] - dx / 3.0
        c2y = ys[i + 1] - m[i + 1] * dx / 3.0
        segs.append(f"C{c1x:.1f} {c1y:.1f} {c2x:.1f} {c2y:.1f} {xs[i + 1]:.1f} {ys[i + 1]:.1f}")
    return " ".join(segs)


def esc(s: str) -> str:
    return (
        s.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def render_svg(
    pts: list[tuple[datetime, int, str]],
    cats: list[tuple[str, int]],
    dark: bool,
) -> str:
    W, H = 860, 428
    px0, py0 = 62.0, 98.0
    px1, py1 = 812.0, 266.0
    pw, ph = px1 - px0, py1 - py0

    total = sum(c for _, c in cats)
    series = compress_points(pts)
    t0 = pts[0][0]
    t0_mid = datetime(t0.year, t0.month, t0.day, tzinfo=timezone.utc)
    max_day = max(p[0] for p in series)
    x_min = -0.35
    x_max = max(max_day + 0.55, 1.0)
    y_max = max(600, int(math.ceil((max(p[1] for p in series) + 65) / 100.0) * 100))

    def sx(day_f: float) -> float:
        return px0 + (day_f - x_min) / (x_max - x_min) * pw

    def sy(val: float) -> float:
        return py1 - (val / y_max) * ph

    coords = [(sx(d), sy(n)) for d, n, _ in series]
    line_d = smooth_monotone_path(coords)
    area_d = f"{line_d} L{coords[-1][0]:.1f} {py1:.1f} L{coords[0][0]:.1f} {py1:.1f} Z"

    if not dark:
        bg = "#fbfaf6"
        border = "#e3dfd4"
        ink = "#233029"
        muted = "#64726a"
        grid = "#ebe7dc"
        soil_fill = "#efe6d6"
        soil_stroke = "#a0825d"
        soil_dot = "#c5ae8b"
        vine = "#4b8b5e"
        vine_soft = "#c1dcc9"
        leaf_fill = "#c1dcc9"
        leaf_deep = "#8bbb9a"
        leaf_stroke = "#356b46"
        pot_fill = "#e3caba"
        pot_rim = "#c89c7e"
        pot_stroke = "#834d2a"
        cheek = "#e2bfbb"
        blossom = "#f7f2e3"
        blossom_petal = "#e2bfbb"
        blossom_stroke = "#98473e"
        star_fill = "#e7dab6"
        star_stroke = "#9a813c"
        pill_g_bg = "#e8f3eb"
        pill_g_bd = "#8bbb9a"
        pill_g_tx = "#2f6440"
        pill_b_bg = "#e7edf3"
        pill_b_bd = "#89a1bd"
        pill_b_tx = "#365678"
        bubble_bg = "#ffffff"
        bubble_bd = "#8bbb9a"
        trim_bg = "#f5ece5"
        trim_bd = "#c89c7e"
        trim_tx = "#7a4a2a"
        milestone_line = "#cdb779"
        bar_bg = "#f1eee6"
        face_ink = "#233029"
    else:
        bg = "#13191d"
        border = "#28333b"
        ink = "#eef3f0"
        muted = "#93a3ab"
        grid = "#212b32"
        soil_fill = "#28231d"
        soil_stroke = "#8f7553"
        soil_dot = "#5c4b37"
        vine = "#7ec495"
        vine_soft = "#3a6e4c"
        leaf_fill = "#4b8b5e"
        leaf_deep = "#6cb082"
        leaf_stroke = "#c1dcc9"
        pot_fill = "#8c6146"
        pot_rim = "#a87654"
        pot_stroke = "#e3caba"
        cheek = "#c8867e"
        blossom = "#e7dab6"
        blossom_petal = "#c8867e"
        blossom_stroke = "#f5e7e6"
        star_fill = "#cdb779"
        star_stroke = "#f7f2e3"
        pill_g_bg = "#1c2d23"
        pill_g_bd = "#4b8b5e"
        pill_g_tx = "#b8dfc4"
        pill_b_bg = "#1a2530"
        pill_b_bd = "#4b698b"
        pill_b_tx = "#bdd2e8"
        bubble_bg = "#1b242a"
        bubble_bd = "#6cb082"
        trim_bg = "#2b211a"
        trim_bd = "#98623e"
        trim_tx = "#e3caba"
        milestone_line = "#8a753a"
        bar_bg = "#1b2329"
        face_ink = "#233029"

    font = "Liberation Sans, -apple-system, BlinkMacSystemFont, Segoe UI, Helvetica, Arial, sans-serif"

    # Y gridlines + 500+ milestone line
    y_grid_svg = []
    for yv in [0, 150, 300, 450, 600]:
        if yv > y_max:
            continue
        yy = sy(yv)
        if yv > 0:
            y_grid_svg.append(
                f'    <line x1="{px0:.0f}" y1="{yy:.1f}" x2="{px1:.0f}" y2="{yy:.1f}" stroke="{grid}" stroke-width="1" />'
            )
        y_grid_svg.append(
            f'    <text x="{px0 - 10:.0f}" y="{yy + 4:.1f}" text-anchor="end" font-family="{font}" font-size="11" font-weight="600" fill="{muted}">{yv}</text>'
        )

    y500 = sy(500)
    y_grid_svg.append(
        f'    <line x1="{px0:.0f}" y1="{y500:.1f}" x2="{px1:.0f}" y2="{y500:.1f}" stroke="{milestone_line}" stroke-width="1.2" stroke-dasharray="4 4" opacity="0.85" />'
    )
    y_grid_svg.append(
        f'    <text x="{px0 + 6:.0f}" y="{y500 - 5:.1f}" text-anchor="start" font-family="{font}" font-size="10" font-weight="700" fill="{star_stroke}">500+ milestone</text>'
    )

    # X axis ticks (clamped to actual last calendar day, never overflowing past data)
    last_day_int = int(math.floor(max_day))
    if last_day_int <= 16:
        tick_days = list(range(0, last_day_int + 1, 2))
        if last_day_int not in tick_days:
            if tick_days and last_day_int - tick_days[-1] == 1:
                tick_days[-1] = last_day_int
            else:
                tick_days.append(last_day_int)
    else:
        step = max(2, last_day_int // 7)
        tick_days = list(range(0, last_day_int + 1, step))
        if last_day_int not in tick_days:
            tick_days.append(last_day_int)

    x_ticks_svg = []
    for d in tick_days:
        if d == 0:
            xx = sx(series[0][0])
        elif d == last_day_int:
            xx = sx(series[-1][0])
        else:
            xx = sx(float(d) + 0.5)
        lbl = (t0_mid + timedelta(days=d)).strftime("%b %-d")
        x_ticks_svg.append(
            f'    <line x1="{xx:.1f}" y1="{py1 + 7.5:.1f}" x2="{xx:.1f}" y2="{py1 + 11.5:.1f}" stroke="{soil_stroke}" stroke-width="1.2" stroke-linecap="round" />'
        )
        x_ticks_svg.append(
            f'    <text x="{xx:.1f}" y="{py1 + 25:.1f}" text-anchor="middle" font-family="{font}" font-size="11" font-weight="600" fill="{muted}">{lbl}</text>'
        )

    # Cute soil strip pebbles
    pebbles = []
    for i in range(14):
        px = px0 + 26 + i * ((pw - 52) / 13.0)
        py = py1 + (3.6 if i % 2 == 0 else 5.0)
        r = 1.6 if i % 3 == 0 else 1.2
        pebbles.append(f'<circle cx="{px:.1f}" cy="{py:.1f}" r="{r}" fill="{soil_dot}" />')

    # Key milestones (all data-driven from real git history)
    p_start = series[0]
    p_day2 = max((p for p in series if p[0] < 2.0), key=lambda p: p[1])
    # Settled end-of-plateau count before Dec 6 surge (e.g. 257 on Dec 3)
    mid_candidates = [p for p in series if 2.0 <= p[0] < 5.0]
    p_mid = mid_candidates[-1] if mid_candidates else None
    p_dip = None
    best_drop = 0
    for i in range(1, len(series)):
        drop = series[i - 1][1] - series[i][1]
        if drop > best_drop:
            best_drop = drop
            p_dip = series[i]
    peak_n = max(p[1] for p in series)
    p_peak = next(p for p in series if p[1] == peak_n)
    p_end = series[-1]

    milestones_svg = []

    # 1. Start seed sprout (Nov 30: 1st icon) — compact pill centered cleanly over Nov 30
    st_x, st_y = sx(p_start[0]), sy(p_start[1])
    milestones_svg.append(f'''    <g transform="translate({st_x:.1f} {st_y:.1f})">
      <line x1="0" y1="-21" x2="0" y2="-33" stroke="{pot_stroke}" stroke-width="1.1" stroke-dasharray="2 2" opacity="0.7" />
      <rect x="-28" y="-54" width="64" height="20" rx="10" fill="{bubble_bg}" stroke="{border}" stroke-width="1.2" />
      <text x="4" y="-40.5" text-anchor="middle" font-family="{font}" font-size="10" font-weight="700" fill="{muted}">1st · DNA</text>
      <path d="M0 -3 C-9 -12 -11 -20 -3 -20 C1 -20 3 -12 0 -3 Z" fill="{leaf_fill}" stroke="{leaf_stroke}" stroke-width="1.5" stroke-linejoin="round" />
      <path d="M0 -3 C8 -10 13 -16 6 -18 C2 -19 0 -11 0 -3 Z" fill="{leaf_deep}" stroke="{leaf_stroke}" stroke-width="1.5" stroke-linejoin="round" />
      <circle cx="0" cy="0" r="3.8" fill="{pot_rim}" stroke="{pot_stroke}" stroke-width="1.6" />
    </g>''')

    # 2. Dec 1 burst (169) — sprout leaves + directly attached pill right above
    sp1_x, sp1_y = sx(p_day2[0]), sy(p_day2[1])
    milestones_svg.append(f'''    <g transform="translate({sp1_x:.1f} {sp1_y:.1f})">
      <line x1="0" y1="-19" x2="0" y2="-31" stroke="{leaf_stroke}" stroke-width="1.1" stroke-dasharray="2 2" opacity="0.75" />
      <rect x="-24" y="-52" width="48" height="21" rx="10.5" fill="{bubble_bg}" stroke="{leaf_stroke}" stroke-width="1.3" />
      <text x="0" y="-38" text-anchor="middle" font-family="{font}" font-size="11" font-weight="700" fill="{ink}">{p_day2[1]}</text>
      <path d="M-2 -2 C-15 -6 -21 -17 -9 -21 C-2 -23 2 -11 -2 -2 Z" fill="{leaf_fill}" stroke="{leaf_stroke}" stroke-width="1.5" stroke-linejoin="round" />
      <path d="M2 -2 C11 -13 21 -13 19 -4 C17 3 8 2 2 -2 Z" fill="{leaf_deep}" stroke="{leaf_stroke}" stroke-width="1.5" stroke-linejoin="round" />
      <circle cx="0" cy="0" r="3.8" fill="{bg}" stroke="{vine}" stroke-width="2" />
    </g>''')

    # 3. Dec 3 plateau (257)
    if p_mid:
        mx, my = sx(p_mid[0]), sy(p_mid[1])
        milestones_svg.append(f'''    <g transform="translate({mx:.1f} {my:.1f})">
      <line x1="0" y1="-6" x2="0" y2="-16" stroke="{pill_b_bd}" stroke-width="1.1" stroke-dasharray="2 2" />
      <rect x="-24" y="-37" width="48" height="21" rx="10.5" fill="{bubble_bg}" stroke="{pill_b_bd}" stroke-width="1.3" />
      <text x="0" y="-23" text-anchor="middle" font-family="{font}" font-size="11" font-weight="700" fill="{pill_b_tx}">{p_mid[1]}</text>
      <circle cx="0" cy="0" r="4.3" fill="{pill_b_bg}" stroke="{pill_b_tx}" stroke-width="1.8" />
    </g>''')

    # 4. Quality trim dip (397) — pill shifted cleanly right of the curve so it never crosses the Dec 6 climb
    if p_dip:
        dx, dy = sx(p_dip[0]), sy(p_dip[1])
        milestones_svg.append(f'''    <g transform="translate({dx:.1f} {dy:.1f})">
      <path d="M0 5 L0 26 L12 26" fill="none" stroke="{trim_bd}" stroke-width="1.2" stroke-dasharray="2 2" />
      <rect x="12" y="15" width="96" height="22" rx="11" fill="{trim_bg}" stroke="{trim_bd}" stroke-width="1.2" />
      <text x="60" y="29.5" text-anchor="middle" font-family="{font}" font-size="10" font-weight="700" fill="{trim_tx}">{p_dip[1]} · quality trim</text>
      <circle cx="0" cy="0" r="4.5" fill="{trim_bg}" stroke="{trim_bd}" stroke-width="2" />
    </g>''')

    # 5. Cute smiling blooming flower at peak (546) with gentle Mineral-gold sparkles
    pk_x, pk_y = sx(p_peak[0]), sy(p_peak[1])
    end_x, end_y = sx(p_end[0]), sy(p_end[1])
    milestones_svg.append(f'''    <g transform="translate({pk_x:.1f} {pk_y:.1f})">
      <circle cx="0" cy="-10.5" r="6.2" fill="{blossom_petal}" stroke="{blossom_stroke}" stroke-width="1.4" />
      <circle cx="10" cy="-3.2" r="6.2" fill="{blossom_petal}" stroke="{blossom_stroke}" stroke-width="1.4" />
      <circle cx="6.2" cy="8.5" r="6.2" fill="{blossom_petal}" stroke="{blossom_stroke}" stroke-width="1.4" />
      <circle cx="-6.2" cy="8.5" r="6.2" fill="{blossom_petal}" stroke="{blossom_stroke}" stroke-width="1.4" />
      <circle cx="-10" cy="-3.2" r="6.2" fill="{blossom_petal}" stroke="{blossom_stroke}" stroke-width="1.4" />
      <circle cx="0" cy="0" r="7.2" fill="{blossom}" stroke="{star_stroke}" stroke-width="1.5" />
      <circle cx="-2.3" cy="-0.8" r="1.1" fill="{face_ink}" />
      <circle cx="2.3" cy="-0.8" r="1.1" fill="{face_ink}" />
      <path d="M-2.1 1.7 Q0 3.9 2.1 1.7" fill="none" stroke="{face_ink}" stroke-width="1.2" stroke-linecap="round" />
      <path d="M-22 -15 L-20.7 -11.9 L-17.6 -10.6 L-20.7 -9.3 L-22 -6.2 L-23.3 -9.3 L-26.4 -10.6 L-23.3 -11.9 Z" fill="{star_fill}" stroke="{star_stroke}" stroke-width="0.9" stroke-linejoin="round" />
      <path d="M21 -17 L22 -14.6 L24.4 -13.6 L22 -12.6 L21 -10.2 L20 -12.6 L17.6 -13.6 L20 -14.6 Z" fill="{star_fill}" stroke="{star_stroke}" stroke-width="0.9" stroke-linejoin="round" />
    </g>''')

    # 6. End badge (546 SVGs) with tidy dotted stem
    milestones_svg.append(f'''    <g transform="translate({end_x:.1f} {end_y:.1f})">
      <line x1="0" y1="-6" x2="0" y2="-15" stroke="{bubble_bd}" stroke-width="1.2" stroke-dasharray="2 2" />
      <rect x="-56" y="-40" width="76" height="25" rx="12.5" fill="{bubble_bg}" stroke="{bubble_bd}" stroke-width="1.6" />
      <text x="-18" y="-23" text-anchor="middle" font-family="{font}" font-size="12.5" font-weight="800" fill="{pill_g_tx}">{total} SVGs</text>
      <circle cx="0" cy="0" r="5" fill="{vine}" stroke="{bg}" stroke-width="2" />
    </g>''')

    # Bottom category stacked capsule ribbon + 2x4 legend (generous breathing space!)
    bar_x, bar_y, bar_w, bar_h = 62.0, 334.0, 750.0, 14.0
    cat_segs = []
    cur_x = bar_x
    gap = 3.0
    usable_w = bar_w - gap * (len(cats) - 1)
    for idx, (slug, cnt) in enumerate(cats):
        label, lf, ls, df, ds = CAT_META[slug]
        fill_c = df if dark else lf
        stroke_c = ds if dark else ls
        seg_w = (cnt / total) * usable_w
        rx = 6.0 if (idx == 0 or idx == len(cats) - 1) else 3.0
        cat_segs.append(
            f'    <rect x="{cur_x:.1f}" y="{bar_y:.1f}" width="{seg_w:.1f}" height="{bar_h:.1f}" rx="{rx:.1f}" fill="{fill_c}" stroke="{stroke_c}" stroke-width="1.2" />'
        )
        cur_x += seg_w + gap

    legend_items = []
    col_w = bar_w / 4.0
    for idx, (slug, cnt) in enumerate(cats):
        label, lf, ls, df, ds = CAT_META[slug]
        fill_c = df if dark else lf
        stroke_c = ds if dark else ls
        col = idx % 4
        row = idx // 4
        lx = bar_x + col * col_w
        ly = 374.0 + row * 24.0
        legend_items.append(
            f'    <g transform="translate({lx:.1f} {ly:.1f})">'
            f'<rect x="0" y="-10" width="12" height="12" rx="4" fill="{fill_c}" stroke="{stroke_c}" stroke-width="1.3" />'
            f'<text x="18" y="0" font-family="{font}" font-size="11.5" font-weight="600" fill="{ink}">{esc(label)}</text>'
            f'<text x="{col_w - 18:.1f}" y="0" text-anchor="end" font-family="{font}" font-size="11.5" font-weight="700" fill="{muted}">{cnt}</text>'
            f'</g>'
        )

    mascot = f'''  <g id="mascot-seedling" transform="translate(30 22)">
    <circle cx="22" cy="24" r="22" fill="{pill_g_bg}" stroke="{pill_g_bd}" stroke-width="1.4" />
    <path d="M22 25 L22 15" fill="none" stroke="{leaf_stroke}" stroke-width="2" stroke-linecap="round" />
    <path d="M22 17 C12 16 8 9 15 6 C20 4 22 11 22 17 Z" fill="{leaf_fill}" stroke="{leaf_stroke}" stroke-width="1.6" stroke-linejoin="round" />
    <path d="M22 16 C31 15 35 8 28 5 C24 3 22 10 22 16 Z" fill="{leaf_deep}" stroke="{leaf_stroke}" stroke-width="1.6" stroke-linejoin="round" />
    <path d="M12 25 L32 25 L29.5 39 C29.2 40.5 28 41.5 26.5 41.5 L17.5 41.5 C16 41.5 14.8 40.5 14.5 39 Z" fill="{pot_fill}" stroke="{pot_stroke}" stroke-width="1.6" stroke-linejoin="round" />
    <rect x="10" y="22.5" width="24" height="4.5" rx="2.2" fill="{pot_rim}" stroke="{pot_stroke}" stroke-width="1.5" />
    <circle cx="18.2" cy="32.5" r="1.25" fill="{pot_stroke}" />
    <circle cx="25.8" cy="32.5" r="1.25" fill="{pot_stroke}" />
    <ellipse cx="15.5" cy="34.5" rx="1.8" ry="1.1" fill="{cheek}" />
    <ellipse cx="28.5" cy="34.5" rx="1.8" ry="1.1" fill="{cheek}" />
    <path d="M20.2 34.4 Q22 36.4 23.8 34.4" fill="none" stroke="{pot_stroke}" stroke-width="1.3" stroke-linecap="round" />
  </g>'''

    date_span = f"{pts[0][0].strftime('%b %-d')} – {pts[-1][0].strftime('%b %-d, %Y')}"

    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-label="svgcase element growth chart: {total} Mineral Plate elements across {len(cats)} categories">
  <defs>
    <linearGradient id="vineArea" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="{vine_soft}" stop-opacity="{0.55 if not dark else 0.45}" />
      <stop offset="100%" stop-color="{vine_soft}" stop-opacity="0.04" />
    </linearGradient>
  </defs>

  <rect x="1" y="1" width="{W - 2}" height="{H - 2}" rx="18" fill="{bg}" stroke="{border}" stroke-width="1.5" />

{mascot}
  <text x="86" y="42" font-family="{font}" font-size="18" font-weight="800" fill="{ink}">svgcase Element Growth</text>
  <text x="86" y="61" font-family="{font}" font-size="12" font-weight="500" fill="{muted}">Mineral Plate scientific vector garden · {esc(date_span)}</text>

  <g transform="translate(626 28)">
    <rect x="0" y="0" width="104" height="28" rx="14" fill="{pill_g_bg}" stroke="{pill_g_bd}" stroke-width="1.3" />
    <text x="52" y="18" text-anchor="middle" font-family="{font}" font-size="12" font-weight="700" fill="{pill_g_tx}">{total} elements</text>
  </g>
  <g transform="translate(738 28)">
    <rect x="0" y="0" width="92" height="28" rx="14" fill="{pill_b_bg}" stroke="{pill_b_bd}" stroke-width="1.3" />
    <text x="46" y="18" text-anchor="middle" font-family="{font}" font-size="12" font-weight="700" fill="{pill_b_tx}">{len(cats)} categories</text>
  </g>

  <g id="y-grid">
{chr(10).join(y_grid_svg)}
  </g>

  <path d="{area_d}" fill="url(#vineArea)" />
  <path d="{line_d}" fill="none" stroke="{vine}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />

  <rect x="{px0:.0f}" y="{py1:.1f}" width="{pw:.0f}" height="7.5" rx="3.75" fill="{soil_fill}" stroke="{soil_stroke}" stroke-width="1.3" />
  <g id="soil-pebbles">
    {''.join(pebbles)}
  </g>

  <g id="x-ticks">
{chr(10).join(x_ticks_svg)}
  </g>

  <g id="milestones">
{chr(10).join(milestones_svg)}
  </g>

  <text x="62" y="324" font-family="{font}" font-size="11" font-weight="700" fill="{muted}">BY CATEGORY</text>
  <rect x="{bar_x - 2:.1f}" y="{bar_y - 2:.1f}" width="{bar_w + 4:.1f}" height="{bar_h + 4:.1f}" rx="8" fill="{bar_bg}" />
  <g id="category-bar">
{chr(10).join(cat_segs)}
  </g>

  <g id="category-legend">
{chr(10).join(legend_items)}
  </g>
</svg>
'''


def main() -> None:
    pts = collect_history()
    cats = collect_categories()
    OUT_DIR.mkdir(exist_ok=True)
    (OUT_DIR / "growth-chart.svg").write_text(render_svg(pts, cats, dark=False), encoding="utf-8")
    (OUT_DIR / "growth-chart-dark.svg").write_text(render_svg(pts, cats, dark=True), encoding="utf-8")
    print(f"Generated assets/growth-chart.svg and assets/growth-chart-dark.svg ({sum(c for _, c in cats)} icons, {len(pts)} commits)")


if __name__ == "__main__":
    main()
