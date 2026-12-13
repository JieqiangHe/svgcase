#!/usr/bin/env python3
"""Generate GitHub Star-History style Element History SVGs (light & dark) for README.md.

Uses real first-parent git history + manifest.json, the xkcdify SVG filter, and an
embedded SIL OFL 1.1 Handlee subset font (scripts/fonts/handlee-subset.woff2).
"""
from __future__ import annotations

import base64
import json
import math
import subprocess
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
OUT_DIR = REPO / "assets"
FONT_PATH = REPO / "scripts" / "fonts" / "handlee-subset.woff2"


def collect_history() -> list[tuple[datetime, int]]:
    """Collect (timestamp_utc, icon_count) along first-parent git history starting at first icon."""
    log = subprocess.check_output(
        ["git", "log", "--first-parent", "--reverse", "--format=%H|%ct|%s", "HEAD"],
        cwd=str(REPO),
        text=True,
    ).strip().splitlines()

    pts: list[tuple[datetime, int]] = []
    for line in log:
        sha, ts_str, _msg = line.split("|", 2)
        files = subprocess.check_output(
            ["git", "ls-tree", "-r", "--name-only", sha, "--", "icons"],
            cwd=str(REPO),
            text=True,
        ).strip().splitlines()
        n = sum(1 for f in files if f.endswith(".svg"))
        if n == 0 and not pts:
            continue
        pts.append((datetime.fromtimestamp(int(ts_str), tz=timezone.utc), n))

    manifest = json.loads((REPO / "manifest.json").read_text(encoding="utf-8"))
    cur_n = len(manifest)
    if pts and pts[-1][1] != cur_n:
        pts.append((datetime.now(tz=timezone.utc), cur_n))
    return pts


def curve_monotone_x(coords: list[tuple[float, float]]) -> str:
    """Fritsch-Carlson monotone cubic spline (d3.curveMonotoneX equivalent, zero overshoot)."""
    if not coords:
        return ""
    if len(coords) == 1:
        return f"M{coords[0][0]:.1f} {coords[0][1]:.1f}"
    filtered: list[tuple[float, float]] = [coords[0]]
    for pt in coords[1:-1]:
        if abs(pt[0] - filtered[-1][0]) >= 2.0 or abs(pt[1] - filtered[-1][1]) >= 3.0:
            filtered.append(pt)
    filtered.append(coords[-1])

    n = len(filtered)
    xs = [p[0] for p in filtered]
    ys = [p[1] for p in filtered]
    ds = [(ys[i + 1] - ys[i]) / max(0.01, xs[i + 1] - xs[i]) for i in range(n - 1)]

    m = [0.0] * n
    m[0], m[-1] = ds[0], ds[-1]
    for i in range(1, n - 1):
        m[i] = 0.0 if ds[i - 1] * ds[i] <= 0 else (ds[i - 1] + ds[i]) * 0.5

    for i in range(n - 1):
        if abs(ds[i]) < 1e-6:
            m[i] = m[i + 1] = 0.0
        else:
            a, b = m[i] / ds[i], m[i + 1] / ds[i]
            h = math.hypot(a, b)
            if h > 3.0:
                t = 3.0 / h
                m[i] = t * a * ds[i]
                m[i + 1] = t * b * ds[i]

    segs = [f"M{xs[0]:.1f} {ys[0]:.1f}"]
    for i in range(n - 1):
        dx = xs[i + 1] - xs[i]
        segs.append(
            f"C{xs[i] + dx / 3:.1f} {ys[i] + m[i] * dx / 3:.1f} "
            f"{xs[i + 1] - dx / 3:.1f} {ys[i + 1] - m[i + 1] * dx / 3:.1f} "
            f"{xs[i + 1]:.1f} {ys[i + 1]:.1f}"
        )
    return " ".join(segs)


def nice_y_ticks(max_val: int) -> tuple[float, list[int]]:
    """Compute clean rounded Y-axis ceiling and 5-6 tick marks (skipping 0 like Star History)."""
    raw_step = max(10.0, max_val / 5.5)
    mag = 10 ** math.floor(math.log10(raw_step))
    norm = raw_step / mag
    if norm <= 1.0:
        step = int(1 * mag)
    elif norm <= 2.0:
        step = int(2 * mag)
    elif norm <= 2.5:
        step = int(2.5 * mag)
    elif norm <= 5.0:
        step = int(5 * mag)
    else:
        step = int(10 * mag)
    y_max = int(math.ceil((max_val + step * 0.35) / step) * step)
    ticks = list(range(step, y_max + 1, step))
    return float(y_max), ticks


def nice_x_ticks(t0_mid: datetime, min_d: float, max_d: float) -> list[tuple[float, str]]:
    """Generate 5-7 crisp evenly spaced date ticks along the X-axis."""
    span_days = max(1, int(math.floor(max_d)))
    if span_days <= 16:
        days = list(range(0, span_days + 1, 2))
        if span_days not in days:
            if days and span_days - days[-1] == 1:
                days[-1] = span_days
            else:
                days.append(span_days)
    else:
        step = max(2, round(span_days / 6))
        days = list(range(0, span_days + 1, step))
        if span_days not in days:
            if days and span_days - days[-1] < step * 0.55:
                days[-1] = span_days
            else:
                days.append(span_days)

    out: list[tuple[float, str]] = []
    for d in days:
        dt = t0_mid + timedelta(days=d)
        df = min_d if d == 0 else (max_d if d == span_days else float(d) + 0.5)
        lbl = dt.strftime("%b %-d") if span_days < 300 else dt.strftime("%b '%y")
        out.append((df, lbl))
    return out


def render_svg(pts: list[tuple[datetime, int]], font_b64: str, dark: bool) -> str:
    t0 = pts[0][0]
    t0_mid = datetime(t0.year, t0.month, t0.day, tzinfo=timezone.utc)
    raw: list[tuple[float, int]] = []
    prev_n = -1
    for i, (dt, n) in enumerate(pts):
        df = (dt - t0_mid).total_seconds() / 86400.0
        if i == 0 or i == len(pts) - 1 or n != prev_n:
            raw.append((df, n))
            prev_n = n

    W, H = 800, 533
    ml, mr, mt, mb = 78.0, 36.0, 62.0, 64.0
    pw, ph = W - ml - mr, H - mt - mb

    min_d = raw[0][0]
    max_d = max(p[0] for p in raw)
    peak_n = max(p[1] for p in raw)
    final_n = raw[-1][1]
    y_max, y_tick_vals = nice_y_ticks(peak_n)

    def sx(df: float) -> float:
        return ml + ((df - min_d) / max(1.0, max_d - min_d)) * pw

    def sy(v: float) -> float:
        return mt + ph - (v / y_max) * ph

    coords = [(sx(d), sy(n)) for d, n in raw]
    curve_d = curve_monotone_x(coords)

    bg = "#0d1117" if dark else "#ffffff"
    stroke = "#ffffff" if dark else "#000000"
    line_col = "#ff6b6b" if dark else "#dd4528"
    wm_col = "#8b949e" if dark else "#666666"
    font = "'Handlee', 'Comic Sans MS', cursive"

    y_ticks_svg = []
    for yv in y_tick_vals:
        yy = sy(yv)
        y_ticks_svg.append(
            f'    <line x1="{ml - 5:.1f}" y1="{yy:.1f}" x2="{ml:.1f}" y2="{yy:.1f}" '
            f'stroke="{stroke}" stroke-width="1.6" filter="url(#xkcdify)"/>'
        )
        y_ticks_svg.append(
            f'    <text x="{ml - 12:.1f}" y="{yy + 6:.1f}" text-anchor="end" '
            f'font-family="{font}" font-size="16" fill="{stroke}">{yv}</text>'
        )

    x_ticks_svg = []
    for df, lbl in nice_x_ticks(t0_mid, min_d, max_d):
        xx = sx(df)
        x_ticks_svg.append(
            f'    <text x="{xx:.1f}" y="{mt + ph + 24:.1f}" text-anchor="middle" '
            f'font-family="{font}" font-size="16" fill="{stroke}">{lbl}</text>'
        )

    lx, ly = ml + 16, mt + 14
    lw, lh = 166, 34
    end_x, end_y = coords[-1]

    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-label="svgcase Element History: {final_n} elements">
  <metadata>Handlee font Copyright (c) 2012 Jonnie Hallman, SIL Open Font License 1.1.</metadata>
  <defs>
    <style type="text/css"><![CDATA[
      @font-face {{
        font-family: 'Handlee';
        src: url(data:font/woff2;base64,{font_b64}) format('woff2');
        font-weight: 400;
        font-style: normal;
      }}
    ]]></style>
    <filter id="xkcdify" filterUnits="userSpaceOnUse" x="-10" y="-10" width="{W + 20}" height="{H + 20}">
      <feTurbulence type="fractalNoise" baseFrequency="0.05" result="noise"/>
      <feDisplacementMap scale="5" xChannelSelector="R" yChannelSelector="G" in="SourceGraphic" in2="noise"/>
    </filter>
  </defs>

  <rect x="0" y="0" width="{W}" height="{H}" fill="{bg}"/>

  <text x="{W / 2:.0f}" y="38" text-anchor="middle" font-family="{font}" font-size="22" font-weight="bold" fill="{stroke}">Element History</text>

  <path d="M{ml:.1f} {mt:.1f} V{mt + ph:.1f}" fill="none" stroke="{stroke}" stroke-width="2.2" filter="url(#xkcdify)"/>
  <path d="M{ml:.1f} {mt + ph:.1f} H{ml + pw:.1f}" fill="none" stroke="{stroke}" stroke-width="2.2" filter="url(#xkcdify)"/>

  <g>
{chr(10).join(y_ticks_svg)}
{chr(10).join(x_ticks_svg)}
  </g>

  <text x="{ml + pw / 2:.1f}" y="{H - 14}" text-anchor="middle" font-family="{font}" font-size="18" fill="{stroke}">Date</text>
  <text x="{-(mt + ph / 2):.1f}" y="22" text-anchor="middle" transform="rotate(-90)" font-family="{font}" font-size="18" fill="{stroke}">svgcase Elements</text>

  <path d="{curve_d}" fill="none" stroke="{line_col}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" filter="url(#xkcdify)"/>
  <circle cx="{end_x:.1f}" cy="{end_y:.1f}" r="4.5" fill="{line_col}" filter="url(#xkcdify)"/>
  <text x="{end_x - 8:.1f}" y="{end_y - 12:.1f}" text-anchor="end" font-family="{font}" font-size="16" font-weight="bold" fill="{line_col}">{final_n}</text>

  <g>
    <rect x="{lx:.1f}" y="{ly:.1f}" width="{lw}" height="{lh}" rx="5" ry="5" fill="{bg}" fill-opacity="0.88" stroke="{stroke}" stroke-width="2" filter="url(#xkcdify)"/>
    <rect x="{lx + 11:.1f}" y="{ly + 12:.1f}" width="10" height="10" rx="2" ry="2" fill="{line_col}"/>
    <text x="{lx + 29:.1f}" y="{ly + 23:.1f}" font-family="{font}" font-size="16" fill="{stroke}">JieqiangHe/svgcase</text>
  </g>

  <g transform="translate({W - 196} {H - 28})" fill="{wm_col}" stroke="{wm_col}">
    <rect x="0" y="3" width="16" height="11" rx="1.8" fill="none" stroke-width="1.5"/>
    <path d="M5 3 V1.5 Q5 0 6.5 0 H9.5 Q11 0 11 1.5 V3" fill="none" stroke-width="1.5"/>
    <text x="22" y="13.5" stroke="none" font-family="{font}" font-size="14" fill="{wm_col}">svgcase.svguest.online</text>
  </g>
</svg>
'''


def main() -> None:
    font_b64 = base64.b64encode(FONT_PATH.read_bytes()).decode("ascii")
    pts = collect_history()
    OUT_DIR.mkdir(exist_ok=True)
    light_svg = render_svg(pts, font_b64, dark=False)
    dark_svg = render_svg(pts, font_b64, dark=True)
    ET.fromstring(light_svg)
    ET.fromstring(dark_svg)
    (OUT_DIR / "growth-chart.svg").write_text(light_svg, encoding="utf-8")
    (OUT_DIR / "growth-chart-dark.svg").write_text(dark_svg, encoding="utf-8")
    print(f"Generated Star-History style Element History SVGs: light={len(light_svg)//1024}KB, dark={len(dark_svg)//1024}KB ({pts[-1][1]} elements)")


if __name__ == "__main__":
    main()
