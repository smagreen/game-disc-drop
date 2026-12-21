"""Disc Drop: glass & glow v2. Larger, tighter dials with short channels; detailed discs."""
import math
import sys

W, H = 576, 830

# Player's view. Centres mirrored from the rulebook diagram, radii scaled from it.
# id, cx, cy, r, slot clock-angles, arrow clock-angle
DIALS = [
    (1, 291, 190, 62, [210], 0),
    (2, 221, 315, 76, [30, 150, 270], 315),
    (3, 336, 410, 62, [90, 270], 45),
    (4, 191, 500, 90, [0, 90, 180, 270], 315),
    (5, 381, 590, 100, [18 + k * 72 for k in range(5)], 45),
]
# channels between dials: (from, to)
LINKS = [(1, 2), (2, 3), (2, 4), (3, 4), (3, 5), (4, 5)]
SLOT_W = 32
DISC_R = 14

# discs for illustration: (dial, slot index, number, colour)
PLACED = [(2, 2, 1, "cyan"), (4, 1, 2, "cyan"), (5, 3, 1, "magenta")]
CHUTE = [3, 4, 5]

COL = {
    "cyan": ("#e9fdff", "#7ae7ff", "#1b8fb3", "#4fd1ff"),
    "magenta": ("#fff0fb", "#ff8ae6", "#a3238a", "#ff4fd8"),
}


def pt(cx, cy, r, deg):
    a = math.radians(deg)
    return cx + r * math.sin(a), cy - r * math.cos(a)


def clock_angle(x1, y1, x2, y2):
    return math.degrees(math.atan2(x2 - x1, -(y2 - y1))) % 360


def defs(p):
    d = []
    d.append(f'''
    <linearGradient id="{p}board" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1d2632"/><stop offset="1" stop-color="#0f141b"/></linearGradient>
    <radialGradient id="{p}dial" cx="38%" cy="30%" r="80%">
      <stop offset="0" stop-color="#a8e9ff" stop-opacity="0.38"/>
      <stop offset="0.55" stop-color="#3a7894" stop-opacity="0.42"/>
      <stop offset="1" stop-color="#0e2a38" stop-opacity="0.75"/></radialGradient>
    <linearGradient id="{p}sheen" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.35"/>
      <stop offset="0.35" stop-color="#ffffff" stop-opacity="0.04"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>
    <radialGradient id="{p}hub" cx="35%" cy="30%" r="70%">
      <stop offset="0" stop-color="#f4feff"/><stop offset="0.5" stop-color="#7fcfe6"/><stop offset="1" stop-color="#1f5a70"/></radialGradient>
    <filter id="{p}glow" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="{p}softglow" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="6"/></filter>
    ''')
    for key, (hi, mid, lo, glow) in COL.items():
        d.append(f'''
    <radialGradient id="{p}rim{key}" cx="50%" cy="50%" r="50%">
      <stop offset="0.72" stop-color="{lo}"/><stop offset="0.86" stop-color="{mid}"/><stop offset="1" stop-color="{lo}"/></radialGradient>
    <radialGradient id="{p}face{key}" cx="40%" cy="35%" r="75%">
      <stop offset="0" stop-color="{hi}"/><stop offset="0.6" stop-color="{mid}"/><stop offset="1" stop-color="{lo}"/></radialGradient>
    <linearGradient id="{p}metal{key}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f2f6fa"/><stop offset="0.45" stop-color="#8d99a6"/><stop offset="0.55" stop-color="#c9d2db"/><stop offset="1" stop-color="#4d5966"/></linearGradient>
    <radialGradient id="{p}core{key}" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#ffffff"/><stop offset="0.45" stop-color="{glow}"/><stop offset="1" stop-color="{lo}"/></radialGradient>''')
    return "".join(d)


def disc_acrylic(p, x, y, n, col, r=DISC_R):
    hi, mid, lo, glow = COL[col]
    s = []
    s.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r*1.25:.1f}" fill="{glow}" opacity="0.45" filter="url(#{p}softglow)"/>')
    s.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="url(#{p}rim{col})" stroke="{hi}" stroke-width="0.8"/>')
    s.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r*0.74:.1f}" fill="url(#{p}face{col})" stroke="{lo}" stroke-width="0.8"/>')
    # knurled edge dots
    for k in range(16):
        dx, dy = pt(x, y, r * 0.87, k * 22.5)
        s.append(f'<circle cx="{dx:.1f}" cy="{dy:.1f}" r="{r*0.045:.2f}" fill="{hi}" opacity="0.8"/>')
    # specular arc
    s.append(f'<path d="M {x-r*0.55:.1f} {y-r*0.25:.1f} A {r*0.6:.1f} {r*0.6:.1f} 0 0 1 {x+r*0.15:.1f} {y-r*0.6:.1f}" '
             f'fill="none" stroke="#fff" stroke-width="{r*0.11:.1f}" stroke-linecap="round" opacity="0.75"/>')
    s.append(f'<text x="{x:.1f}" y="{y+r*0.33:.1f}" text-anchor="middle" font-size="{r*0.95:.1f}" font-weight="800" '
             f'font-family="Avenir Next, Helvetica, sans-serif" fill="{lo}" stroke="{hi}" stroke-width="{r*0.04:.2f}">{n}</text>')
    return "".join(s)


def disc_metal(p, x, y, n, col, r=DISC_R):
    hi, mid, lo, glow = COL[col]
    s = []
    s.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r*1.2:.1f}" fill="{glow}" opacity="0.35" filter="url(#{p}softglow)"/>')
    s.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="url(#{p}metal{col})" stroke="#2b333c" stroke-width="0.8"/>')
    for k in range(12):
        x1, y1 = pt(x, y, r * 0.93, k * 30)
        x2, y2 = pt(x, y, r * 0.78, k * 30)
        s.append(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="#39434e" stroke-width="{r*0.05:.2f}"/>')
    s.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r*0.66:.1f}" fill="#0b1016" stroke="#c9d2db" stroke-width="{r*0.05:.2f}"/>')
    s.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r*0.56:.1f}" fill="url(#{p}core{col})" opacity="0.95"/>')
    s.append(f'<text x="{x:.1f}" y="{y+r*0.27:.1f}" text-anchor="middle" font-size="{r*0.78:.1f}" font-weight="800" '
             f'font-family="Avenir Next, Helvetica, sans-serif" fill="#0b1016">{n}</text>')
    return "".join(s)


def board(p, disc_fn):
    o = [f'<svg viewBox="0 0 {W} {H}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block">',
         f"<defs>{defs(p)}</defs>",
         f'<rect width="{W}" height="{H}" fill="#0d1117"/>',
         f'<rect x="56" y="20" width="{W-112}" height="740" rx="18" fill="url(#{p}board)" stroke="#2a3340" stroke-width="3"/>']
    # faint horizontal ribs like the original frame
    for y in (250, 360, 470, 580, 690):
        o.append(f'<line x1="34" y1="{y}" x2="{W-34}" y2="{y}" stroke="#ffffff" stroke-opacity="0.035" stroke-width="2"/>')
    by = {d[0]: d for d in DIALS}
    # chutes into dial 1 (left ~10:30, right ~1:30)
    for side in (-1, 1):
        ex, ey = pt(291, 190, 62, 315 if side < 0 else 45)
        sx = 291 + side * 200
        path = f"M {sx} 40 Q {sx - side*10} 120 {ex:.0f} {ey:.0f}"
        o.append(f'<path d="{path}" fill="none" stroke="#0a0e13" stroke-width="{SLOT_W+8}" stroke-linecap="round"/>')
        o.append(f'<path d="{path}" fill="none" stroke="#4fd1ff" stroke-opacity="0.25" stroke-width="{SLOT_W+8}" stroke-linecap="round" filter="url(#{p}glow)" style="mix-blend-mode:screen"/>')
        o.append(f'<path d="{path}" fill="none" stroke="#0a0e13" stroke-width="{SLOT_W+4}" stroke-linecap="round"/>')
    # channels between dials (short recessed bridges)
    for a, b in LINKS:
        _, x1, y1, r1, _, _ = by[a]
        _, x2, y2, r2, _, _ = by[b]
        ang = clock_angle(x1, y1, x2, y2)
        sx, sy = pt(x1, y1, r1 - 6, ang)
        ex, ey = pt(x2, y2, r2 - 6, (ang + 180) % 360)
        o.append(f'<line x1="{sx:.1f}" y1="{sy:.1f}" x2="{ex:.1f}" y2="{ey:.1f}" stroke="#4fd1ff" stroke-opacity="0.35" stroke-width="{SLOT_W+6}" stroke-linecap="round"/>')
        o.append(f'<line x1="{sx:.1f}" y1="{sy:.1f}" x2="{ex:.1f}" y2="{ey:.1f}" stroke="#080b10" stroke-width="{SLOT_W+2}" stroke-linecap="round"/>')
    # dial 5 -> tray at 8 o'clock
    _, x5, y5, r5, _, _ = by[5]
    tx, ty = pt(x5, y5, r5 - 6, 240)
    o.append(f'<path d="M {tx:.1f} {ty:.1f} L {tx-30:.1f} {ty+40:.1f} L {tx-30:.1f} 720" fill="none" stroke="#4fd1ff" stroke-opacity="0.35" stroke-width="{SLOT_W+6}" stroke-linecap="round" stroke-linejoin="round"/>')
    o.append(f'<path d="M {tx:.1f} {ty:.1f} L {tx-30:.1f} {ty+40:.1f} L {tx-30:.1f} 720" fill="none" stroke="#080b10" stroke-width="{SLOT_W+2}" stroke-linecap="round" stroke-linejoin="round"/>')
    # base + tray
    o.append(f'<rect x="16" y="752" width="{W-32}" height="70" rx="10" fill="#141b24" stroke="#2a3340" stroke-width="2"/>')
    o.append(f'<rect x="{tx-110:.0f}" y="732" width="200" height="72" rx="10" fill="#06090d" stroke="#4fd1ff" stroke-opacity="0.6" stroke-width="2" filter="url(#{p}glow)"/>')
    # dials
    for did, cx, cy, r, slots, arrow in DIALS:
        o.append(f'<circle cx="{cx}" cy="{cy}" r="{r+6}" fill="#4fd1ff" opacity="0.18" filter="url(#{p}softglow)"/>')
        o.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#{p}dial)" stroke="#4fd1ff" stroke-width="3" filter="url(#{p}glow)"/>')
        for k in range(36):
            a = k * 10
            x1, y1 = pt(cx, cy, r - 3, a)
            x2, y2 = pt(cx, cy, r - (11 if k % 3 == 0 else 6), a)
            o.append(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="#bdf2ff" stroke-opacity="0.7" stroke-width="1.2"/>')
        o.append(f'<circle cx="{cx}" cy="{cy}" r="{r*0.7:.1f}" fill="none" stroke="#bdf2ff" stroke-opacity="0.15" stroke-width="1"/>')
        for a in slots:
            depth = SLOT_W * 1.7
            o.append(f'<rect x="{cx-SLOT_W/2-2}" y="{cy-r-4}" width="{SLOT_W+4}" height="{depth+4:.1f}" rx="{SLOT_W/2+2}" fill="#4fd1ff" opacity="0.55" transform="rotate({a} {cx} {cy})"/>')
            o.append(f'<rect x="{cx-SLOT_W/2}" y="{cy-r-4}" width="{SLOT_W}" height="{depth+2:.1f}" rx="{SLOT_W/2}" fill="#06090d" transform="rotate({a} {cx} {cy})"/>')
        # sheen
        o.append(f'<circle cx="{cx}" cy="{cy}" r="{r-2}" fill="url(#{p}sheen)"/>')
        ax, ay = pt(cx, cy, r * 0.5, arrow)
        o.append(f'<path d="M {ax:.1f} {ay-7:.1f} l 7 11 l -14 0 z" fill="#ff4fd8" filter="url(#{p}glow)" transform="rotate({arrow} {ax:.1f} {ay:.1f})"/>')
        fx, fy = pt(cx, cy, r + 14, arrow)
        o.append(f'<path d="M {fx:.1f} {fy+7:.1f} l 7 -11 l -14 0 z" fill="#4fd1ff" filter="url(#{p}glow)" transform="rotate({arrow} {fx:.1f} {fy:.1f})"/>')
        o.append(f'<circle cx="{cx}" cy="{cy}" r="{max(11, r*0.18):.1f}" fill="url(#{p}hub)" stroke="#bdf2ff" stroke-width="1.5"/>')
    # discs in slots
    for did, si, n, col in PLACED:
        _, cx, cy, r, slots, _ = by[did]
        x, y = pt(cx, cy, r - SLOT_W * 0.75, slots[si])
        o.append(disc_fn(p, x, y, n, col))
    # discs in left chute
    for i, n in enumerate(CHUTE):
        t = 0.12 + i * 0.2
        ex, ey = pt(291, 190, 62, 315)
        x0, y0, x1, y1 = 91, 40, 101, 120
        x = (1-t)**2*x0 + 2*(1-t)*t*x1 + t*t*ex
        y = (1-t)**2*y0 + 2*(1-t)*t*y1 + t*t*ey
        o.append(disc_fn(p, x, y, n, "cyan"))
    o.append("</svg>")
    return "".join(o)


def closeup(p, disc_fn, title):
    return (f'<svg viewBox="0 0 260 110" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block;background:#0d1117;border-radius:8px">'
            f"<defs>{defs(p)}</defs>"
            + disc_fn(p, 70, 55, 3, "cyan", r=38) + disc_fn(p, 190, 55, 4, "magenta", r=38) + "</svg>")


def main(out):
    html = f'''<h2>Glass &amp; glow v2: bigger, tighter dials and more detailed discs</h2>
<p class="subtitle">Dials are now sized and spaced from the rulebook diagram (mirrored to your side), with short glowing channels between them at the exits you gave me.
Which disc style do you prefer? The board on each side uses that style. A magenta disc on dial 5 shows the second colour used in the 10-disc game.</p>
<div class="cards">
  <div class="card" data-choice="acrylic" onclick="toggleSelect(this)">
    <div class="card-image" style="background:#0d1117;padding:12px;display:block"><div style="max-width:260px;margin:0 auto 10px">{closeup("ca", disc_acrylic, "")}</div>{board("ba", disc_acrylic)}</div>
    <div class="card-body"><h3>A: Glowing acrylic token</h3><p>Translucent coloured puck with a bevelled rim, a knurled dotted edge, a specular highlight and an engraved number. Soft and jewel-like.</p></div>
  </div>
  <div class="card" data-choice="metal" onclick="toggleSelect(this)">
    <div class="card-image" style="background:#0d1117;padding:12px;display:block"><div style="max-width:260px;margin:0 auto 10px">{closeup("cm", disc_metal, "")}</div>{board("bm", disc_metal)}</div>
    <div class="card-body"><h3>B: Machined ring with glowing core</h3><p>Brushed-steel outer ring with milled grip notches around a lit coloured core showing the number. More mechanical, like a precision part.</p></div>
  </div>
</div>'''
    with open(out, "w") as f:
        f.write(html)


if __name__ == "__main__":
    main(sys.argv[1])
