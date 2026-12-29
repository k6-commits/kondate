"""朝・昼・間食の絵（食べたものを、絵で選ぶときに使う）：おにぎり、サンドイッチ、ラーメン、丼、カレー、ハンバーガー、サラダ、おやつ、飲みもの。"""
import math
import random

from foods import calyx, cucumber_slice, food, strip_leaf, tomato_body
from meat import bowl, noodles, plate
from pantry import rice_grains
from studio import (TAU, beads, blob, box, clamp, disc, fbm, group, lathe, lerp, material, mesh, mix, n3, place, plate2d, rgb,
                    sheet, smooth, tube)


def tri_outline(r, n=120, k=0.17):
    """角の丸い三角（上がとがる）。角度 → 半径。"""
    def f(a):
        return r * (1 + k * math.cos(3 * (a - math.pi / 2)) + 0.03 * math.cos(6 * (a - math.pi / 2)))
    return f


@food('onigiri', elev=16, light=0.92)
def onigiri():
    m = material('gohan', None, rough=0.24, sss=0.42, sss_color=(1.0, 0.95, 0.88), sss_scale=0.07, coat=0.4, coat_rough=0.14)
    out, T = tri_outline(1.05), 0.40
    rnd = random.Random(3)
    white, cream = rgb('#fffdf7'), rgb('#f1eadb')

    def surf(a, q, s):
        r = out(a) * q
        y = s * T * (1 - q ** 5) ** 0.5
        return (r * math.cos(a), y, r * math.sin(a))
    its = []
    for s in (-1, 1):
        for k in range(760):
            q = math.sqrt((k + 0.5) / 760) * 0.995
            x, y, z = surf(k * 2.39996, q, s)
            its.append(((x, y, z), (0.088, 0.044, 0.042), (rnd.uniform(-50, 50), rnd.uniform(-90, 90), rnd.uniform(0, 180)), mix(white, cream, rnd.random())))
    verts, faces, nu, nv = [], [], 40, 120
    for i in range(nu):
        w = i / (nu - 1) * 2 - 1
        q = math.sin((w + 1) / 2 * math.pi) ** 0.36 if 0 < i < nu - 1 else 0.02
        for j in range(nv):
            a = j / nv * TAU
            r = out(a) * q * 0.985
            verts.append((r * math.cos(a), w * T * 0.98, r * math.sin(a)))
    for i in range(nu - 1):
        for j in range(nv):
            faces.append((i * nv + j, i * nv + (j + 1) % nv, (i + 1) * nv + (j + 1) % nv, (i + 1) * nv + j))
    base = mesh('base', verts, faces, m, [cream] * len(verts))
    nm = material('nori', None, rough=0.42, spec=0.4, bump=(30, 0.5))
    W, top, bot = 0.50, 0.12, -1.02
    # のり：前 → 底 → 後ろへ巻く帯
    path = [(-T - 0.09, top), (-T - 0.095, -0.45), (-T * 0.96, -0.88), (0.0, bot), (T * 0.96, -0.88), (T + 0.095, -0.45), (T + 0.09, top)]
    from studio import spline
    line = spline(path, 60)
    nori = sheet('nori', lambda u, v: (lerp(-W, W, v), line[min(int(round(u * 59)), 59)][0], line[min(int(round(u * 59)), 59)][1]), nm, 60, 20, 0.022,
                 paint=lambda p, u, v: mix(rgb('#1d2a1c'), rgb('#2f4027'), clamp(0.4 + 0.6 * n3(p, 6, 2))))
    group([beads('grains', its, m, detail=2), base, nori], (0, 0, 1.0), (-7, 0, 20))


@food('sandwich', elev=24)
def sandwich():
    crumb = material('crumb', None, rough=0.7, sss=0.2, bump=(60, 0.25))
    lett = material('lett', '#7fb443', rough=0.4, sss=0.12, coat=0.2)
    egg = material('eggf', '#f7cf52', rough=0.5, sss=0.2, bump=(24, 0.6))
    ham = material('ham', '#ef9a94', rough=0.35, sss=0.2, coat=0.3)
    white = lambda co: rgb('#fdf3dc')

    def tri(s, r=0.10):
        pts = []
        for (cx, cy), a0 in (((-s, -s * 0.5), 180), ((s, -s * 0.5), 300), ((0, s * 0.55), 60)):
            for k in range(8):
                a = math.radians(a0 + 120 * k / 7)
                pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        return pts

    def one(loc, rot, sc=1.0):
        obs, z = [], 0.0
        for thick, mat, grow, paint in ((0.24, crumb, 1.0, white), (0.075, lett, 1.06, None), (0.15, egg, 0.99, None), (0.07, ham, 1.03, None), (0.075, lett, 1.05, None), (0.24, crumb, 1.0, white)):
            obs.append(place(plate2d('t', [tri(0.98 * grow)], thick, mat, min(0.05, thick * 0.35), paint), (0, 0, z + thick / 2)))
            z += thick * 0.97
        return group(obs, loc, rot, sc)
    one((-0.36, 0.52, 0.62), (78, 0, 26), 0.98)
    one((0.42, -0.40, 0.62), (78, 0, 14), 0.98)


def half_egg(loc, rot, sc=0.36):
    w = material('ew', None, rough=0.25, sss=0.35, coat=0.5)
    yolk, white = rgb('#f5a623'), rgb('#fffaf0')
    top = disc('eh', 1.0, 0.10, w, lambda x, y, q, z: mix(yolk, white, smooth(0.50, 0.56, math.hypot(x + 0.10, y))), rings=60, seg=120, bevel=0.4)
    back = blob('eb', (0, 0, 0), (1.0, 1.0, 0.85), w, shape=lambda p, d: (p.x, p.y, min(p.z, 0.0)), paint=lambda p, d: white)
    return group([top, back], loc, rot, (sc * 1.12, sc * 0.86, sc))


@food('ramen', elev=42)
def ramen():
    bowl(1.35, 0.92, '#b8322a', '#f8f4ea', band='#f8f4ea', deep=0.9)
    soup = material('soup', None, rough=0.08, coat=1.0, coat_rough=0.03)
    rnd = random.Random(6)
    drops = [(rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(0.03, 0.08)) for _ in range(46)]
    place(disc('soup', 1.20, 0.05, soup, lambda x, y, q, z: mix(rgb('#a8632a'), rgb('#e0a04a'), 0.75 if any((x - a) ** 2 + (y - b) ** 2 < r * r for a, b, r in drops) else 0.12), rings=90, seg=200), (0, 0, 0.72))
    group([noodles('#f7dd96', '#e6bf66', r=0.045, n=70, seed=4, height=0.34)], (0, 0.05, 0.60), (0, 0, 0), 0.92)
    pork = material('cha', None, rough=0.35, sss=0.2, coat=0.35)
    for x, y, a in ((-0.50, 0.42, 12), (-0.10, 0.62, -8)):
        place(disc('cha', 0.36, 0.09, pork, lambda px, py, q, z: rgb('#8a4526') if q > 0.90 else mix(rgb('#e9b79c'), rgb('#f7e2cf'), clamp(0.5 + 0.9 * math.sin(math.hypot(px - 0.05, py + 0.03) * 26 + math.atan2(py, px))))), (x, y, 0.92), (14, a, 0))
    half_egg((0.50, 0.40, 0.93), (18, 6, 30), 0.34)
    nm = material('nori', '#22301f', rough=0.45, bump=(30, 0.4))
    place(box('nori', (0.62, 0.035, 0.80), nm, 0.01), (0.62, 0.78, 1.10), (-14, 0, -28))
    neg = material('negi', None, rough=0.4, sss=0.1)
    its = []
    for _ in range(46):
        q, a = math.sqrt(rnd.random()) * 0.36, rnd.random() * TAU
        its.append(((0.08 + q * math.cos(a), -0.52 + q * math.sin(a) * 0.8, 0.90 + 0.10 * (1 - q / 0.36) + rnd.uniform(0, 0.03)), (0.065, 0.065, 0.045), (rnd.uniform(-50, 50), rnd.uniform(-50, 50), 0), mix(rgb('#5f9a35'), rgb('#cfe39a'), rnd.random())))
    beads('neg', its, neg, detail=2)


@food('donburi', elev=36)
def donburi():
    """牛丼のような丼。"""
    bowl(1.25, 0.98, '#35528a', '#f8f4ea', band='#f8f4ea', deep=0.9)
    rice_grains(1.12, 0.84, 0.26, n=700)
    m = material('gyu', None, rough=0.35, coat=0.35)
    rnd = random.Random(11)
    a, b, fat = rgb('#9a5a36'), rgb('#6f3a22'), rgb('#e2b48c')
    for k in range(34):
        q, t = math.sqrt((k + 0.5) / 34) * 0.86, k * 2.39996
        x, y = q * math.cos(t), q * math.sin(t)
        z = 0.98 + 0.30 * (1 - q * q) + rnd.uniform(-0.02, 0.04)
        s1, w1, ph = rnd.uniform(0.42, 0.62), rnd.uniform(0.15, 0.22), rnd.uniform(0, 6)
        sl = sheet('gyu', lambda u, v, s1=s1, w1=w1, ph=ph: (s1 * (u - 0.5), w1 * (v - 0.5) * (1 - 0.3 * abs(u - 0.5)), 0.07 * math.sin(u * 9 + ph) + 0.03 * math.sin(v * 5 + ph)), m, 22, 8, 0.03,
                   paint=lambda p, u, v, ph=ph: mix(mix(b, a, clamp(0.5 + n3((p.x * 4, p.y * 4, ph), 1.4, 2))), fat, smooth(0.80, 0.95, v)))
        place(sl, (x, y, z), (rnd.uniform(-20, 20), rnd.uniform(-20, 20), rnd.uniform(0, 360)))
    on = material('oni', None, rough=0.3, sss=0.3, coat=0.4)
    for k in range(9):
        t = rnd.uniform(0, TAU)
        q = rnd.uniform(0.1, 0.72)
        place(sheet('oni', lambda u, v: (0.30 * math.cos(math.pi * u), 0.30 * math.sin(math.pi * u) * 0.7, 0.07 * v), on, 20, 4, 0.025, paint=lambda p, u, v: rgb('#ecd9ae')), (q * math.cos(t), q * math.sin(t), 1.22 - 0.2 * q), (rnd.uniform(-30, 30), rnd.uniform(-20, 20), rnd.uniform(0, 360)))
    blob('yolk', (0.0, -0.06, 1.38), (0.30, 0.30, 0.21), material('yolk', '#f7a51e', rough=0.12, sss=0.3, sss_color=(1.0, 0.6, 0.1), coat=1.0, coat_rough=0.03))


@food('curry', elev=40)
def curry():
    plate(1.45, h=0.20)
    group(rice_grains(0.78, 0.10, 0.52, n=620, seed=5), (-0.42, 0.14, 0.08), (0, 0, 0), (1, 1.12, 1))
    m = material('curry', None, rough=0.16, sss=0.1, coat=0.75, coat_rough=0.06)
    blob('curry', (0.36, -0.10, 0.18), (0.86, 0.98, 0.17), m, bumps=0.07, scale=2.0, seed=3, paint=lambda p, d: mix(rgb('#7c4413'), rgb('#a8641f'), clamp(0.5 + 0.6 * n3(p, 3, 2))))
    car = material('car', '#ee7d26', rough=0.25, sss=0.15, coat=0.6)
    pot = material('pot', '#efc862', rough=0.35, sss=0.2, coat=0.4)
    mt = material('mt', '#6d3a1e', rough=0.4, coat=0.4)
    rnd = random.Random(2)
    for (x, y), mm, s in (((0.55, 0.42), car, 0.24), ((0.86, -0.02), pot, 0.32), ((0.30, -0.46), pot, 0.30), ((0.62, -0.58), car, 0.23), ((0.34, 0.10), mt, 0.30), ((0.78, -0.36), mt, 0.25), ((0.16, 0.58), mt, 0.25)):
        place(box('cube', (s, s * 0.9, s * 0.8), mm, s * 0.22), (x, y, 0.33), (rnd.uniform(-18, 18), rnd.uniform(-18, 18), rnd.uniform(0, 90)))


@food('burger', elev=14)
def burger():
    bun = material('bun', None, rough=0.32, sss=0.12, coat=0.4, coat_rough=0.12)
    a, b, w = rgb('#e09a45'), rgb('#b8691f'), rgb('#f7e2b4')
    lathe('low', [(0, 0.34), (0.92, 0.34), (1.0, 0.27), (1.02, 0.15), (0.94, 0.04), (0.80, 0.0), (0, 0)], bun, seg=110, rows=50, paint=lambda p, th, t: mix(a, w, smooth(0.28, 0.34, p.z)))
    lathe('patty', [(0, 0.30), (0.95, 0.30), (1.05, 0.22), (1.05, 0.08), (0.95, 0.0), (0, 0)], material('patty', None, rough=0.6, bump=(16, 0.8)), seg=120, rows=40, paint=lambda p, th, t: mix(rgb('#5f3118'), rgb('#85502b'), clamp(0.5 + 0.7 * n3(p, 6, 3)))).location = (0, 0, 0.34)
    ch = material('ch', '#f7b52c', rough=0.28, sss=0.15, coat=0.4)
    sheet('cheese', lambda u, v: (2.02 * (u - 0.5), 2.02 * (v - 0.5), 0.70 - 0.30 * smooth(0.90, 1.35, math.hypot(2.02 * (u - 0.5), 2.02 * (v - 0.5)))), ch, 34, 34, 0.05).rotation_euler = (0, 0, 0.55)
    tm = material('tom', '#d9402a', rough=0.2, coat=0.7)
    for x, y in ((-0.42, -0.42), (0.44, -0.36), (0.02, 0.46)):
        place(lathe('tom', [(0, 0.10), (0.50, 0.10), (0.55, 0.05), (0.50, 0.0), (0, 0)], tm, seg=60, rows=20), (x, y, 0.74))
    le = material('le', None, rough=0.38, sss=0.15, coat=0.25)

    def ruf(u, v):
        th, r = u * TAU, lerp(0.2, 1.20, v)
        wv = smooth(0.55, 1.0, v)
        return (r * math.cos(th), r * math.sin(th), 0.90 + wv * (0.09 * math.sin(th * 13) + 0.05 * math.sin(th * 7 + 1)) - 0.08 * wv)
    sheet('lett', ruf, le, 220, 14, 0.03, paint=lambda p, u, v: mix(rgb('#cfe493'), rgb('#6fae35'), smooth(0.4, 1.0, v)))
    top = lathe('top', [(0, 0.80), (0.30, 0.78), (0.62, 0.67), (0.88, 0.46), (1.02, 0.22), (1.02, 0.08), (0.92, 0.0), (0, 0.0)], bun, seg=120, rows=80, paint=lambda p, th, t: mix(b, a, clamp(0.4 + 0.7 * (1 - p.z / 0.8) + 0.2 * n3(p, 3, 1))))
    top.location = (0, 0, 0.98)
    rnd = random.Random(9)
    its = []
    for k in range(52):
        q, t = math.sqrt((k + 0.5) / 52) * 0.80, k * 2.39996
        z = 0.80 * math.sqrt(max(0.0, 1 - (q / 1.06) ** 2)) * 1.0
        its.append(((q * math.cos(t), q * math.sin(t), 0.985 + z), (0.052, 0.032, 0.022), (rnd.uniform(-20, 20), rnd.uniform(-20, 20), rnd.uniform(0, 180)), rgb('#fbeccb')))
    beads('ses', its, material('ses', None, rough=0.4, sss=0.2), detail=2)


@food('salad', elev=38)
def salad():
    bowl(1.25, 0.72, '#f8f4ea', '#f8f4ea', rim='#4e7a3a', deep=0.9)
    rnd = random.Random(12)
    lm = material('le', None, rough=0.38, sss=0.15, coat=0.25)
    for k in range(17):
        t, q = k * 2.39996, math.sqrt((k + 0.5) / 17) * 0.92
        wd, ln, ph = rnd.uniform(0.42, 0.58), rnd.uniform(0.6, 0.8), rnd.uniform(0, 6)
        lf = sheet('le', lambda u, v, wd=wd, ln=ln, ph=ph: (ln * (u - 0.5), wd * (v - 0.5) * 2 * math.sin(math.pi * clamp(0.12 + 0.86 * u)) ** 0.6, 0.12 * math.sin(v * 9 + ph) * smooth(0.0, 0.7, abs(v - 0.5) * 2) + 0.22 * (u - 0.4) ** 2 + 0.05 * math.sin(u * 14 + ph)), lm, 34, 18, 0.022,
                   paint=lambda p, u, v: mix(rgb('#d9eaa3'), rgb('#62a336'), smooth(0.05, 0.42, abs(v - 0.5)) * 0.6 + 0.4 * u))
        place(lf, (q * math.cos(t), q * math.sin(t), 0.62 + 0.34 * (1 - q * q) + rnd.uniform(-0.04, 0.06)), (rnd.uniform(-35, 35), rnd.uniform(-35, 10), math.degrees(t) + rnd.uniform(-40, 40)))
    for x, y, z in ((-0.46, -0.44, 1.02), (0.52, 0.08, 1.06), (-0.10, 0.54, 1.04)):
        group([tomato_body(1.0, seed=x)], (x, y, z), (20, 10, 30), 0.27)
    place(cucumber_slice(0.34, 0.10, 1), (0.14, -0.52, 1.05), (34, 8, 0))
    place(cucumber_slice(0.34, 0.10, 2), (-0.52, 0.16, 1.08), (10, -26, 0))
    half_egg((0.06, 0.02, 1.16), (26, 8, 12), 0.27)


@food('cake', elev=26)
def cake():
    """いちごのショートケーキ。"""
    sp = material('sponge', None, rough=0.75, sss=0.2, bump=(40, 0.35))
    cr = material('cream', '#fffaf0', rough=0.35, sss=0.35, sss_color=(1.0, 0.95, 0.88), coat=0.2)
    be = material('berry', None, rough=0.2, sss=0.2, sss_color=(1.0, 0.2, 0.1), coat=0.7)
    ang, R = 44, 2.1

    def wedge(r=0.07, grow=0.0):
        pts = [(0.0 - grow, 0.0)]
        for k in range(25):
            a = math.radians(-ang / 2 + ang * k / 24)
            pts.append(((R + grow) * math.cos(a), (R + grow) * math.sin(a)))
        return pts
    obs, z = [], 0.0
    for th, m, g in ((0.36, sp, 0), (0.16, cr, 0.015), (0.36, sp, 0), (0.17, cr, 0.03)):
        obs.append(place(plate2d('l', [wedge(grow=g)], th, m, 0.035, (lambda co: mix(rgb('#f6d58a'), rgb('#eec06a'), clamp(0.5 + 0.6 * n3(co, 5, 1)))) if m is sp else None), (0, 0, z + th / 2)))
        z += th * 0.985
    # 外側のクリーム
    obs.append(sheet('side', lambda u, v: ((R + 0.05) * math.cos(math.radians(lerp(-ang / 2, ang / 2, u))), (R + 0.05) * math.sin(math.radians(lerp(-ang / 2, ang / 2, u))), v * z), cr, 40, 12, 0.10))
    # 断面のいちご
    for x in (0.75, 1.25, 1.72):
        half = math.tan(math.radians(ang / 2)) * x
        obs.append(place(blob('cut', (0, 0, 0), (0.15, 0.03, 0.10), be, paint=lambda p, d: mix(rgb('#e23a2c'), rgb('#f7b3a4'), smooth(0.8, 0.1, math.hypot(d.x, d.z)))), (x, -half - 0.015, 0.44), (0, 0, -ang / 2)))
    seeds = lambda p, d: rgb('#f7d77a') if (math.sin(math.atan2(d.y, d.x) * 7) * math.sin(d.z * 11 + 0.6 * round(math.atan2(d.y, d.x) * 7 / math.pi)) > 0.90) else mix(rgb('#c91f1c'), rgb('#e8402f'), clamp(0.5 + 0.5 * d.z))
    obs.append(blob('sb', (1.38, 0.0, z + 0.32), (0.33, 0.33, 0.40), be, detail=6, shape=lambda p, d: (p.x * (1 - 0.22 * max(d.z, 0)), p.y * (1 - 0.22 * max(d.z, 0)), p.z), paint=seeds))
    for k in range(3):
        obs.append(blob('puff', (1.86, (k - 1) * 0.42, z + 0.10), (0.18, 0.18, 0.16), cr, bumps=0.05, scale=3, seed=k))
    group(obs, (0, 0, 0), (0, 0, 122))


@food('chocolate', elev=38)
def chocolate():
    m = material('choco', None, rough=0.25, sss=0.05, coat=0.5, coat_rough=0.12)
    a, b = rgb('#6b3a1e'), rgb('#4c2612')
    obs = [box('slab', (2.5, 1.66, 0.20), m, 0.05, paint=lambda co: b, center=(0, 0, 0.10))]
    for i in range(4):
        for j in range(3):
            if (i, j) == (3, 2):
                continue
            obs.append(box('sq', (0.54, 0.46, 0.20), m, 0.07, paint=lambda co: a, center=(-0.90 + i * 0.60, -0.54 + j * 0.54, 0.26)))
    foil = material('foil', '#d9d2c4', rough=0.25, metal=0.7)
    wrap = material('wrap', '#b8322a', rough=0.3, coat=0.5)
    obs += [box('wrap', (1.36, 1.84, 0.46), wrap, 0.08, center=(-0.72, 0, 0.18)), box('foil', (0.20, 1.80, 0.44), foil, 0.05, center=(0.02, 0, 0.18))]
    group(obs, (0, 0, 0), (0, 0, 28))


@food('coffee', elev=36)
def coffee():
    """カフェラテ。"""
    c = material('cup', None, rough=0.18, coat=0.8, coat_rough=0.05)
    o, i = rgb('#dc6b2f'), rgb('#f8f4ea')
    cup = lathe('cup', [(0, 0.12), (0.52, 0.13), (0.72, 0.36), (0.84, 0.86), (0.86, 0.98), (0.90, 1.0), (0.94, 0.97), (0.92, 0.80), (0.80, 0.30), (0.56, 0.04), (0.50, 0.0), (0, 0.02)], c, seg=120, rows=120, paint=lambda p, th, t: i if t < 0.50 else o)
    h = tube('handle', [(0.86, 0, 0.80), (1.18, 0, 0.86), (1.32, 0, 0.58), (1.14, 0, 0.30), (0.76, 0, 0.28)], 0.085, c, seg=26, rows=60, paint=lambda p, a, t, r: o)
    la = material('latte', None, rough=0.25, coat=0.6)

    def art(x, y, q, z):
        # ミルクの葉の模様
        d = 1.0
        for k, (cy, w) in enumerate(((0.20, 0.44), (-0.02, 0.34), (-0.20, 0.22))):
            e = abs(math.hypot(x / w, (y - cy) / 0.15) - 1)
            d = min(d, e)
        base = mix(rgb('#a9662c'), rgb('#c88a4a'), smooth(0.7, 1.0, q))
        return mix(rgb('#fdf1dc'), base, smooth(0.16, 0.42, d))
    top = place(disc('latte', 0.82, 0.05, la, art, rings=80, seg=200), (0, 0, 0.84), (0, 0, 20))
    pl = lathe('saucer', [(0, 0.06), (0.70, 0.06), (1.20, 0.17), (1.32, 0.20), (1.34, 0.16), (1.18, 0.09), (0.74, 0.0), (0, 0.0)], c, seg=120, rows=60, paint=lambda p, th, t: i)
    group([pl, group([cup, h, top], (0, 0, 0.06), (0, 0, -34))], (0, 0, 0), (0, 0, 0))


@food('beer', elev=14)
def beer():
    glass = material('glass', '#f6e3b4', rough=0.06, sss=0.2, coat=1.0, coat_rough=0.02)
    liq = material('liq', None, rough=0.08, sss=0.25, sss_color=(1.0, 0.7, 0.2), sss_scale=0.4, coat=0.9, coat_rough=0.03)
    foam = material('foam', None, rough=0.55, sss=0.4, sss_color=(1.0, 0.95, 0.85))
    rnd = random.Random(1)
    obs = [lathe('liq', [(0, 1.62), (0.66, 1.62), (0.70, 1.55), (0.70, 0.16), (0.62, 0.08), (0, 0.08)], liq, seg=100, rows=80, paint=lambda p, th, t: mix(rgb('#f3a81c'), rgb('#f9c64a'), clamp(p.z / 1.7)))]
    fo = [((0, 0, 1.72), (0.74, 0.74, 0.20), None, rgb('#fffaf0'))]
    for k in range(20):
        t, q = k * 2.39996, math.sqrt((k + 0.5) / 20) * 0.60
        s = rnd.uniform(0.20, 0.30)
        fo.append(((q * math.cos(t), q * math.sin(t), 1.84 + rnd.uniform(-0.03, 0.05)), (s, s, s * 0.8), None, mix(rgb('#fffdf8'), rgb('#f8edd8'), rnd.random())))
    fo.append(((-0.42, -0.64, 1.50), (0.17, 0.10, 0.26), None, rgb('#fffaf0')))
    obs.append(beads('foam', fo, foam, detail=4))
    obs.append(lathe('foot', [(0, 0.16), (0.72, 0.16), (0.76, 0.11), (0.76, 0.04), (0.71, 0.0), (0, 0.0)], glass, seg=100, rows=40))
    obs.append(tube('rim', [(0.735 * math.cos(q), 0.735 * math.sin(q), 1.60) for q in [i / 60 * TAU for i in range(61)]], 0.035, glass, seg=14, rows=200, cap=False))
    gm = material('hd', '#f4e6c4', rough=0.08, sss=0.2, coat=1.0, coat_rough=0.02)
    obs.append(tube('handle', [(0.78, 0, 1.56), (1.16, 0, 1.52), (1.30, 0, 1.00), (1.16, 0, 0.46), (0.76, 0, 0.42)], 0.115, gm, seg=28, rows=70))
    group(obs, (0, 0, 0), (0, 0, -24))


@food('icecream', elev=10)
def icecream():
    cone = material('cone', None, rough=0.55, coat=0.15)
    a, b = rgb('#e2a65a'), rgb('#b97732')
    obs = [lathe('cone', [(0.60, 1.62), (0.62, 1.55), (0.50, 1.10), (0.25, 0.42), (0.06, 0.02), (0.0, 0.0)], cone, seg=130, rows=140,
                 paint=lambda p, th, t: mix(a, b, 0.85 if (abs(math.sin(th * 5 + p.z * 5.2)) < 0.16 or abs(math.sin(th * 5 - p.z * 5.2)) < 0.16) else 0.1))]
    ice = material('ice', None, rough=0.45, sss=0.35, sss_color=(1.0, 0.85, 0.7), bump=(16, 0.5))
    obs += [blob('i1', (0, 0, 1.86), (0.70, 0.70, 0.58), ice, bumps=0.05, scale=3.0, seed=2, paint=lambda p, d: rgb('#fdf0cf')),
            blob('i2', (0.02, 0, 2.52), (0.56, 0.56, 0.50), ice, bumps=0.05, scale=3.0, seed=5, paint=lambda p, d: rgb('#f3a7a4')),
            blob('lip', (0, 0, 1.62), (0.72, 0.72, 0.13), ice, bumps=0.12, scale=5.0, seed=6, paint=lambda p, d: rgb('#fdf0cf'))]
    group(obs, (0, 0, 0), (0, 14, 0))


@food('cookie', elev=40)
def cookie():
    m = material('cookie', None, rough=0.65, bump=(14, 0.6))
    ch = material('chip', '#4c2612', rough=0.28, coat=0.45)
    a, b = rgb('#e3ab62'), rgb('#b9772f')

    def one(loc, rot, seed):
        rnd = random.Random(seed)
        obs = [blob('ck', (0, 0, 0), (0.86, 0.86, 0.19), m, bumps=0.05, scale=3, seed=seed, detail=6, paint=lambda p, d: mix(a, b, clamp(smooth(0.72, 1.0, math.hypot(d.x, d.y)) * 0.8 + 0.35 * n3(p, 4, seed))))]
        for k in range(9):
            q, t = math.sqrt((k + 0.6) / 9) * 0.62, k * 2.39996 + seed
            obs.append(blob('chip', (q * math.cos(t), q * math.sin(t), 0.18), (0.105, 0.105, 0.075), ch))
        return group(obs, loc, rot)
    one((-0.52, 0.46, 0.20), (0, 0, 0), 1)
    one((0.62, 0.20, 0.26), (0, -8, 40), 2)
    one((-0.02, -0.52, 0.52), (30, 4, 80), 4)
