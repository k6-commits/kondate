"""パーソナル（目的・からだ・食べる時間）の道具の絵：旗、体重計、時計、メジャー、ダンベル、ハート、太陽、月。"""
import math

from foods import food
from scenes import INDIGO, KAKI
from studio import TAU, blob, box, clamp, disc, group, lathe, lerp, material, mix, place, plate2d, rgb, sheet, smooth, tube


def rounded_rect(w, h, r, n=14):
    """角の丸い四角の輪（plate2d に渡す点の列）。"""
    out = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return out


def gold(name='gold'):
    return material(name, '#f0b63c', rough=0.22, coat=0.8, coat_rough=0.07)


@food('flag', elev=14)
def flag():
    """めざす所の旗（目的）。"""
    cloth = material('cloth', None, rough=0.42, sheen=0.25, coat=0.25, coat_rough=0.2)
    a, b = rgb('#e87a3a'), rgb('#bf4f1a')

    def f(u, v):
        x = 0.05 + 1.95 * u
        return (x, 0.20 * math.sin(u * 5.6) * (0.25 + 0.75 * u), 2.62 - 1.30 * v - 0.10 * u + 0.05 * math.sin(u * 5.6 + 0.8))
    obs = [sheet('flag', f, cloth, 70, 34, 0.055, paint=lambda p, u, v: mix(b, a, 0.5 + 0.5 * math.cos(u * 5.6 + 0.3))),
           tube('pole', [(0, 0, 0.1), (0, 0, 1.4), (0, 0, 2.86)], 0.075, material('pole', '#e9dfcb', rough=0.3, coat=0.6), seg=28, rows=30),
           blob('knob', (0, 0, 2.92), (0.155, 0.155, 0.155), gold()),
           lathe('base', [(0, 0.30), (0.34, 0.30), (0.56, 0.25), (0.66, 0.14), (0.66, 0.05), (0.60, 0.0), (0, 0)], material('base', INDIGO, rough=0.25, coat=0.7, coat_rough=0.08), seg=96, rows=50)]
    group(obs, (0, 0, 0), (0, 0, -8))


@food('scale', elev=40)
def scale():
    """体重計（からだ・体重）。"""
    body = material('sbody', '#fbf6ea', rough=0.25, coat=0.6, coat_rough=0.08)
    pad = material('spad', '#dfe7f1', rough=0.55, coat=0.1)
    face = material('sface', None, rough=0.3, coat=0.7, coat_rough=0.06)
    rim = material('srim', INDIGO, rough=0.25, coat=0.7, coat_rough=0.08)
    hand = material('shand', KAKI, rough=0.28, coat=0.6)
    paper, tick, good = rgb('#fffdf6'), rgb('#5b5247'), rgb('#a9c98a')

    def paint(x, y, q, z):
        r = math.hypot(x, y) / 0.60
        a = math.degrees(math.atan2(y, x)) % 360
        if 0.62 < r < 0.90 and 60 < a < 122:
            return good
        if 0.70 < r < 0.90 and 12 < a < 168 and abs((a - 12) % 13 - 0.0) < 2.1:
            return tick
        return paper
    obs = [plate2d('body', [rounded_rect(2.5, 2.3, 0.46)], 0.34, body, 0.13),
           place(plate2d('padl', [rounded_rect(0.80, 1.18, 0.24)], 0.10, pad, 0.04), (-0.62, -0.38, 0.17)),
           place(plate2d('padr', [rounded_rect(0.80, 1.18, 0.24)], 0.10, pad, 0.04), (0.62, -0.38, 0.17)),
           place(lathe('rim', [(0, 0.12), (0.62, 0.12), (0.70, 0.10), (0.73, 0.04), (0.73, -0.06), (0, -0.06)], rim, seg=120, rows=40), (0, 0.58, 0.20)),
           place(disc('face', 0.60, 0.05, face, paint, rings=70, seg=260), (0, 0.58, 0.325)),
           place(box('hand', (0.075, 0.52, 0.045), hand, 0.02), (0.065, 0.80, 0.375), (0, 0, -16)),
           place(blob('pin', (0, 0, 0), (0.10, 0.10, 0.05), hand), (0, 0.57, 0.37))]
    group(obs, (0, 0, 0), (0, 0, 14))


@food('clock', elev=12)
def clock():
    """食べる時間の時計。緑の所が、食べてよい時間。"""
    rim = material('crim', INDIGO, rough=0.25, coat=0.75, coat_rough=0.07)
    face = material('cface', None, rough=0.32, coat=0.6, coat_rough=0.08)
    hand = material('chand', '#3b342c', rough=0.3, coat=0.6)
    pin = material('cpin', KAKI, rough=0.28, coat=0.6)
    paper, green, tick = rgb('#fffdf6'), rgb('#a5c987'), rgb('#6b6156')

    def paint(x, y, q, z):
        r = math.hypot(x, y)
        a = (math.pi / 2 - math.atan2(y, x)) % TAU
        k = (a / TAU * 12) % 1.0
        if 0.76 < r < 0.88 and min(k, 1 - k) < (0.07 if round(a / TAU * 12) % 3 == 0 else 0.045):
            return tick
        return green if 0.12 < r < 0.68 and a < TAU * 8 / 12 else paper
    obs = [lathe('rim', [(0, 0.42), (0.98, 0.42), (1.10, 0.40), (1.18, 0.30), (1.18, 0.14), (1.10, 0.02), (0, 0.0)], rim, seg=140, rows=70),
           place(disc('face', 0.97, 0.06, face, paint, rings=90, seg=360), (0, 0, 0.425))]
    for ang, L, w in ((0, 0.62, 0.10), (240, 0.52, 0.10)):
        q = math.radians(ang)
        obs.append(place(box('hand', (w, L, 0.05), hand, 0.024), (0.42 * L * math.sin(q), 0.42 * L * math.cos(q), 0.50), (0, 0, -ang)))
    obs.append(place(blob('pin', (0, 0, 0), (0.13, 0.13, 0.07), pin), (0, 0, 0.52)))
    group(obs, (0, 0, 1.18), (78, 0, 10))


@food('tape', elev=30)
def tape():
    """巻いたメジャー（ダイエット）。"""
    m = material('tapem', None, rough=0.35, coat=0.45, coat_rough=0.12)
    yel, dark, red = rgb('#f6c638'), rgb('#4a3b22'), rgb('#d9481f')
    turns, r0, r1, tail = 3.35, 0.42, 0.94, 1.95
    pts, n = [], 1700
    # うずまき → そのまま接線の方向へ、はしを流す
    for i in range(1200):
        t = i / 1199
        a = -math.pi / 2 + TAU * turns * t
        r = lerp(r0, r1, t)
        pts.append((r * math.cos(a), r * math.sin(a)))
    ex, ey = pts[-1]
    dx, dy = ex - pts[-6][0], ey - pts[-6][1]
    d = math.hypot(dx, dy)
    dx, dy = dx / d, dy / d
    for i in range(1, 501):
        s = i / 500 * tail
        bend = 0.42 * math.sin(s / tail * math.pi * 1.25) - 0.30 * (s / tail) ** 2
        pts.append((ex + dx * s - dy * bend, ey + dy * s + dx * bend))
    ln = [0.0]
    for p, q in zip(pts, pts[1:]):
        ln.append(ln[-1] + math.hypot(q[0] - p[0], q[1] - p[1]))
    total = ln[-1]
    step = 0.118
    H = 0.60

    def at(u):
        want = u * total
        lo, hi = 0, len(ln) - 1
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if ln[mid] <= want:
                lo = mid
            else:
                hi = mid
        k = (want - ln[lo]) / max(ln[hi] - ln[lo], 1e-9)
        return lerp(pts[lo][0], pts[hi][0], k), lerp(pts[lo][1], pts[hi][1], k)

    def f(u, v):
        x, y = at(u)
        return (x, y, H * (1 - v))

    def paint(p, u, v):
        s = u * total
        k = s / step
        near = abs(k - round(k)) * step
        big = round(k) % 5 == 0
        if near < (0.017 if big else 0.012) and v < (0.55 if big else 0.32):
            return red if round(k) % 10 == 0 else dark
        return yel
    ob = sheet('tape', f, m, n, 20, 0.034, paint=paint)
    tip = material('tip', '#b9b2a6', rough=0.22, metal=0.6, coat=0.5)
    x, y = at(1.0)
    x2, y2 = at(0.992)
    yaw = math.degrees(math.atan2(y - y2, x - x2))
    end = place(box('tip', (0.13, 0.075, H * 1.03), tip, 0.02), (x, y, H / 2), (0, 0, yaw))
    group([ob, end], (0, 0, 0), (0, 0, -34))


@food('dumbbell', elev=24)
def dumbbell():
    """ダンベル（筋トレ）。"""
    bar = material('bar', '#b9b2a6', rough=0.20, metal=0.75, coat=0.4)
    big = material('big', INDIGO, rough=0.28, coat=0.65, coat_rough=0.09)
    small = material('small', KAKI, rough=0.28, coat=0.65, coat_rough=0.09)

    def wheel(r, w, m):
        b = min(w * 0.30, 0.11)
        return lathe('w', [(0, w / 2), (r * 0.62, w / 2), (r - b, w / 2), (r - b * 0.3, w / 2 - b * 0.3), (r, w / 2 - b), (r, -w / 2 + b), (r - b * 0.3, -w / 2 + b * 0.3), (r - b, -w / 2), (r * 0.62, -w / 2), (0, -w / 2)], m, seg=110, rows=90)
    obs = [tube('bar', [(-1.62, 0, 0), (0, 0, 0), (1.62, 0, 0)], 0.115, bar, seg=40, rows=20)]
    for s in (-1, 1):
        obs += [place(wheel(0.80, 0.34, big), (s * 0.80, 0, 0), (0, 90, 0)), place(wheel(0.60, 0.26, small), (s * 1.13, 0, 0), (0, 90, 0)),
                place(wheel(0.20, 0.16, bar), (s * 1.38, 0, 0), (0, 90, 0))]
    group(obs, (0, 0, 0.80), (0, 0, 28))


@food('heart', elev=8)
def heart():
    """ハート（健康）。"""
    m = material('heart', None, rough=0.18, sss=0.18, sss_color=(1.0, 0.25, 0.18), sss_scale=0.15, coat=0.9, coat_rough=0.05)
    a, b = rgb('#e8483a'), rgb('#c42a22')

    def surf(p, d):
        # (x²+9/4y²+z²−1)³ − x²z³ − 9/80y²z³ = 0 の面を、中心からの向きごとに探す
        q, w = d.x * d.x + 2.25 * d.y * d.y + d.z * d.z, (d.x * d.x + 0.1125 * d.y * d.y) * d.z ** 3
        lo, hi = 0.2, 1.7
        for _ in range(26):
            r = (lo + hi) / 2
            if (r * r * q - 1) ** 3 - r ** 5 * w > 0:
                hi = r
            else:
                lo = r
        return (d.x * lo, d.y * lo, d.z * lo)
    ob = blob('heart', (0, 0, 0), (1, 1, 1), m, detail=7, shape=surf, paint=lambda p, d: mix(b, a, clamp(0.55 + 0.5 * d.z)))
    group([ob], (0, 0, 1.05), (-4, 0, -14))


@food('sun', elev=6)
def sun():
    m = material('sun', '#f6b52e', rough=0.25, sss=0.15, sss_color=(1.0, 0.7, 0.2), coat=0.7, coat_rough=0.07)
    ray = material('ray', '#f08a2c', rough=0.28, coat=0.6, coat_rough=0.09)
    obs = [blob('disc', (0, 0, 0), (0.72, 0.40, 0.72), m)]
    for k in range(10):
        a = k / 10 * TAU + 0.16
        c, s = math.cos(a), math.sin(a)
        obs.append(tube('ray', [(0.95 * c, 0, 0.95 * s), (1.10 * c, 0, 1.10 * s), (1.30 * c, 0, 1.30 * s)], lambda t: 0.115 * (math.sin(math.pi * clamp(0.10 + 0.82 * t)) ** 0.5), ray, seg=24, rows=30))
    group(obs, (0, 0, 1.4), (0, 0, -10))


@food('moon', elev=6)
def moon():
    m = material('moon', '#f7d56a', rough=0.25, sss=0.15, sss_color=(1.0, 0.85, 0.4), coat=0.7, coat_rough=0.07)
    pts = []
    for i in range(40):
        a = math.radians(lerp(62, 298, i / 39))
        pts.append((0.80 * math.cos(a), 0, 0.80 * math.sin(a)))
    obs = [tube('moon', pts, lambda t: 0.40 * math.sin(math.pi * clamp(0.02 + 0.96 * t)) ** 0.85 + 0.01, m, seg=64, rows=150)]
    star = material('star', '#fbe7a4', rough=0.25, coat=0.6)

    def one(x, z, r):
        pt = []
        for k in range(10):
            a = k / 10 * TAU + math.pi / 2
            q = r if k % 2 == 0 else r * 0.50
            pt.append((q * math.cos(a), q * math.sin(a)))
        return place(plate2d('star', [pt], r * 0.62, star, r * 0.16), (x, 0, z), (90, 0, 0))
    obs += [one(0.40, 0.36, 0.30), one(0.60, -0.42, 0.20)]
    group(obs, (0, 0, 1.3), (0, -14, -10))
