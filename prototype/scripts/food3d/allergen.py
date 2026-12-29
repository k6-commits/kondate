"""アレルギーの食べもの（献立には出さないが、選ぶ画面で絵で見せるもの）：かに、木の実、果物など。"""
import math
import random

from foods import food, green_mat, strip_leaf
from meat import bowl
from studio import (TAU, beads, blob, clamp, disc, fbm, group, lathe, lerp, material, mix, n3, place, rgb, smooth, tube)


@food('crab', elev=40)
def crab():
    m = material('crab', None, rough=0.3, coat=0.55, coat_rough=0.12, sss=0.08)
    a, b, tipc = rgb('#e2532f'), rgb('#b9331b'), rgb('#4a211a')
    obs = [blob('shell', (0, 0, 0.42), (0.98, 0.74, 0.40), m, bumps=0.03, scale=5.0, seed=2, paint=lambda p, d: mix(b, a, clamp(0.45 + 0.6 * d.z + 0.25 * n3(p, 6, 3))),
                shape=lambda p, d: (p.x * (1 + 0.10 * d.y), p.y, p.z))]
    legs = []
    for s in (-1, 1):
        for k, (y0, spread, back) in enumerate(((0.36, 1.10, 0.62), (0.12, 1.22, 0.22), (-0.12, 1.20, -0.20), (-0.34, 1.02, -0.58))):
            legs.append(([(s * 0.78, y0 * 0.9, 0.38), (s * (0.78 + 0.42 * spread), y0 + back * 0.45, 0.66), (s * (0.78 + 0.80 * spread), y0 + back * 0.85, 0.34), (s * (0.78 + 1.00 * spread), y0 + back * 1.05, 0.03)],
                         lambda t: lerp(0.125, 0.035, t), lambda t: mix(a, tipc, smooth(0.86, 0.97, t))))
        legs.append(([(s * 0.62, -0.52, 0.42), (s * 1.12, -0.86, 0.56), (s * 0.98, -1.18, 0.52)], lambda t: lerp(0.15, 0.17, t), a))
    from studio import tubes
    obs.append(tubes('legs', legs, m, seg=18, rows=40))
    for s in (-1, 1):
        obs += [place(blob('claw', (0, 0, 0), (0.24, 0.40, 0.20), m, paint=lambda p, d: a), (s * 0.90, -1.32, 0.50), (0, 0, s * 20)),
                tube('p1', [(s * 0.98, -1.52, 0.52), (s * 0.96, -1.78, 0.54), (s * 0.80, -1.94, 0.54)], lambda t: lerp(0.12, 0.03, t), m, seg=18, rows=24, paint=lambda p, q, t, r: mix(a, tipc, smooth(0.55, 0.9, t))),
                tube('p2', [(s * 0.76, -1.50, 0.50), (s * 0.66, -1.70, 0.52), (s * 0.70, -1.88, 0.52)], lambda t: lerp(0.10, 0.03, t), m, seg=18, rows=24, paint=lambda p, q, t, r: mix(a, tipc, smooth(0.55, 0.9, t))),
                tube('stalk', [(s * 0.24, -0.62, 0.52), (s * 0.27, -0.72, 0.68)], 0.045, m, seg=14, rows=8, paint=lambda p, q, t, r: a),
                blob('eye', (s * 0.275, -0.74, 0.72), (0.085, 0.085, 0.085), material('eye', '#1f1a17', rough=0.12, coat=0.9))]
    group(obs, (0, 0, 0), (0, 0, 12))


def walnut_kernel(loc, rot, sc=1.0):
    m = material('wk', None, rough=0.45, sss=0.12, coat=0.15)
    a, b = rgb('#e3bb82'), rgb('#a8733c')

    def shape(p, d):
        w = abs(math.sin(d.x * 7.5 + 2.2 * n3(d, 2.4, 4))) * 0.13 + 0.10 * fbm(d, 3.4, 9)
        cleft = math.exp(-((d.x) / 0.10) ** 2) * 0.26
        k = 1 + w - cleft
        return (p.x * k, p.y * k, p.z * (0.9 + w - cleft))
    return place(blob('wk', (0, 0, 0), (0.56, 0.62, 0.36), m, shape=shape, paint=lambda p, d: mix(b, a, clamp(0.35 + 2.2 * (abs(math.sin(d.x * 7.5 + 2.2 * n3(d, 2.4, 4))) * 0.5 - 0.1)))), loc, rot, sc)


@food('walnut', elev=30)
def walnut():
    m = material('ws', None, rough=0.55, spec=0.3, coat=0.1)
    a, b = rgb('#d3a468'), rgb('#8d5f30')

    def ridge(d):
        return 1 - abs(fbm((d.x, d.y, d.z * 0.55), 3.2, 5, 4)) * 2.0

    def shape(p, d):
        seam = math.exp(-((d.x) / 0.07) ** 2) * 0.085
        k = 0.95 + 0.085 * ridge(d) + seam
        return (p.x * k, p.y * k, p.z * k * (1.0 + 0.10 * max(d.z, 0) ** 6))
    place(blob('ws', (0, 0, 0), (0.80, 0.84, 0.92), m, detail=6, shape=shape, paint=lambda p, d: mix(b, a, clamp(0.1 + 0.95 * ridge(d) + 0.5 * math.exp(-((d.x) / 0.07) ** 2)))), (-0.38, 0.42, 0.86), (6, 10, 34))
    walnut_kernel((0.78, -0.52, 0.34), (0, 8, 24), 0.98)


def crescent_nut(loc, rot, sc, a, b):
    m = material('cash', None, rough=0.35, sss=0.22, sss_color=(1.0, 0.75, 0.45), coat=0.3)
    pts = [(0.62 * math.cos(math.radians(q)), 0.62 * math.sin(math.radians(q)), 0) for q in range(-8, 189, 14)]
    return place(tube('cash', pts, lambda t: 0.30 * math.sin(math.pi * clamp(0.06 + 0.88 * t)) ** 0.5 * (1.10 - 0.25 * t), m, seg=60, rows=110,
                      paint=lambda p, q, t, r: mix(b, a, clamp(0.55 + 0.5 * n3((p.x, p.y, p.z), 2.2, 3) + 0.35 * math.cos(q)))), loc, rot, sc)


@food('cashew', elev=40)
def cashew():
    a, b = rgb('#f7e3b8'), rgb('#dfbd82')
    crescent_nut((-0.72, 0.36, 0.30), (0, 0, 24), 1.0, a, b)
    crescent_nut((0.86, 0.30, 0.30), (0, 0, -58), 0.98, a, b)
    crescent_nut((0.05, -0.98, 0.30), (0, 0, -10), 1.0, a, b)


@food('almond', elev=38)
def almond():
    m = material('alm', None, rough=0.55, spec=0.3, coat=0.08)
    a, b = rgb('#b9743a'), rgb('#7e4620')

    def one(loc, yaw, sc=1.0):
        def shape(p, d):
            k = 1 - 0.42 * max(d.x, 0) ** 2.2
            return (p.x * 1.06, p.y * k, p.z * k)
        return place(blob('alm', (0, 0, 0), (0.78, 0.47, 0.28), m, detail=6, shape=shape,
                          paint=lambda p, d: mix(b, a, clamp(0.55 + 0.45 * math.sin(math.atan2(d.y, d.z + 0.2) * 16 + 2 * n3(d, 2.0, 2)) + 0.25 * n3(p, 5, 7)))), loc, (0, 0, yaw), sc)
    one((-0.52, 0.42, 0.28), 38)
    one((0.52, 0.18, 0.28), 100, 0.98)
    one((-0.08, -0.62, 0.30), -8, 1.02)


def cut_face(r, thick, paint, name='cut'):
    m = material(name, None, rough=0.22, sss=0.25, sss_color=(0.8, 0.9, 0.3), sss_scale=0.08, coat=0.6, coat_rough=0.10)
    return disc(name, r, thick, m, paint, rings=110, seg=260, bevel=0.2)


@food('kiwi', elev=34)
def kiwi():
    skin = material('kskin', None, rough=0.85, sheen=0.7, spec=0.15, bump=(40, 0.5))
    a, b = rgb('#9a7442'), rgb('#6d4d28')
    core, flesh, edge, seed, rind = rgb('#f3f1cf'), rgb('#8fc03c'), rgb('#a9d052'), rgb('#26241a'), rgb('#7c5a30')
    rnd = random.Random(4)
    seeds = [((k + 0.5) / 34 * TAU + rnd.uniform(-0.05, 0.05), rnd.uniform(0.38, 0.56)) for k in range(34)]

    def paint(x, y, q, z):
        if q > 0.955:
            return rind
        th = math.atan2(y, x)
        for sa, sq in seeds:
            da = (th - sa + math.pi) % TAU - math.pi
            if ((q - sq) / 0.052) ** 2 + (da * q / 0.026) ** 2 < 1:
                return seed
        ray = 0.5 + 0.5 * math.cos(34 * th)
        c = mix(core, flesh, smooth(0.20, 0.36, q))
        c = mix(c, edge, 0.55 * ray * smooth(0.25, 0.5, q) * smooth(1.0, 0.7, q))
        return mix(c, rgb('#6da32c'), smooth(0.80, 0.95, q) * 0.7)
    whole = place(blob('kw', (0, 0, 0), (0.98, 0.74, 0.74), skin, bumps=0.02, paint=lambda p, d: mix(b, a, clamp(0.5 + 0.5 * n3(p, 7, 2)))), (-0.42, 0.62, 0.74), (0, 0, 28))
    back = blob('kh', (0, 0, 0), (0.72, 0.72, 0.72), skin, paint=lambda p, d: mix(b, a, clamp(0.5 + 0.5 * n3(p, 7, 5))), shape=lambda p, d: (p.x, p.y, min(p.z, 0.0)))
    face = place(cut_face(0.72, 0.05, paint, 'kf'), (0, 0, 0.0))
    group([back, face], (0.56, -0.46, 0.56), (52, 0, 20))
    return whole


def citrus_half(r, rindc, fleshc, lightc, loc, rot):
    rind = material('orind', rindc, rough=0.4, coat=0.35, bump=(26, 0.35))
    pith, fl, li, rc = rgb('#fbeecb'), rgb(fleshc), rgb(lightc), rgb(rindc)

    def paint(x, y, q, z):
        if q > 0.955:
            return rc
        if q > 0.88 or q < 0.07:
            return pith
        th = (math.atan2(y, x) / TAU * 10) % 1.0
        e = min(th, 1 - th) / 10 * TAU * q
        if e < 0.022:
            return pith
        return mix(fl, li, clamp(0.35 + 0.5 * n3((x * 5, y * 5, math.atan2(y, x) * 2), 2.4, 3)))
    back = blob('oh', (0, 0, 0), (r, r, r), rind, shape=lambda p, d: (p.x, p.y, min(p.z, 0.0)))
    return group([back, cut_face(r, 0.05, paint, 'of')], loc, rot)


@food('orange', elev=30)
def orange():
    rind = material('rind', '#f08c1e', rough=0.38, sss=0.12, sss_color=(1.0, 0.5, 0.1), coat=0.4, bump=(26, 0.35))
    dent = lambda p, d: (p.x, p.y, p.z - 0.10 * math.exp(-((d.x ** 2 + d.y ** 2) / 0.02)) * (1 if d.z > 0 else 0))
    body = blob('or', (0, 0, 0), (0.92, 0.92, 0.86), rind, detail=6, shape=dent)
    navel = blob('stem', (0, 0, 0.78), (0.075, 0.075, 0.045), green_mat('st', '#6d8f3a'))
    group([body, navel], (-0.42, 0.50, 0.86), (10, 14, 0))
    citrus_half(0.80, '#f08c1e', '#f59a24', '#fbbf52', (0.66, -0.56, 0.62), (52, 0, 22))


@food('apple', elev=20)
def apple():
    m = material('apple', None, rough=0.2, sss=0.14, sss_color=(1.0, 0.25, 0.12), coat=0.75, coat_rough=0.06)
    a, b, y = rgb('#d8322a'), rgb('#a81c1c'), rgb('#eec05a')
    prof = [(0.0, 0.52), (0.07, 0.55), (0.18, 0.68), (0.36, 0.80), (0.58, 0.79), (0.80, 0.62), (0.93, 0.34), (0.95, 0.02), (0.86, -0.32), (0.68, -0.62), (0.48, -0.80), (0.30, -0.84), (0.14, -0.77), (0.0, -0.72)]

    def paint(p, th, t):
        c = mix(a, b, clamp(0.40 + 0.30 * math.sin(th * 23 + 5 * n3(p, 2.4, 2)) + 0.45 * n3(p, 1.8, 5)) * 0.45)
        return mix(c, y, smooth(0.20, 0.06, t) * 0.85 + 0.30 * smooth(0.8, 1.0, t))
    body = lathe('apple', prof, m, seg=140, rows=120, paint=paint, shape=lambda p, th, t: (p.x * (1 + 0.035 * math.cos(5 * th) * smooth(0.5, 1.0, t)), p.y * (1 + 0.035 * math.cos(5 * th) * smooth(0.5, 1.0, t)), p.z))
    stem = tube('stem', [(0, 0, 0.50), (0.03, 0, 0.78), (0.12, 0.02, 1.02)], lambda t: lerp(0.042, 0.062, t), material('stem', '#6b4526', rough=0.6), seg=18, rows=20)
    leaf = strip_leaf('leaf', [(0.05, 0.0, 0.80), (0.28, 0.02, 0.98), (0.56, 0.02, 1.02), (0.84, 0.0, 0.90)], lambda u: 0.20 * math.sin(math.pi * clamp(0.04 + 0.95 * u)) ** 0.8, green_mat('leaf', '#5d9632'), (0, 1, 0.15), fold=0.25)
    group([body, stem, leaf], (0, 0, 0.84), (8, 6, 0))


@food('peach', elev=22)
def peach():
    m = material('peach', None, rough=0.6, sss=0.25, sss_color=(1.0, 0.5, 0.4), sss_scale=0.12, sheen=0.6)
    a, b = rgb('#f6a7a0'), rgb('#fbe2b4')

    def shape(p, d):
        # 正面の縦の割れ目
        ang = math.atan2(d.x, -d.y)
        cl = math.exp(-(ang / 0.13) ** 2) * (1 - max(-d.z, 0) ** 3) * 0.11
        k = 1 - cl
        tip = 0.14 * max(-d.z, 0) ** 5
        dent = 0.20 * math.exp(-((d.x ** 2 + d.y ** 2) / 0.05)) * (1 if d.z > 0 else 0)
        return (p.x * k, p.y * k, p.z * (1 + tip) - dent)
    body = blob('peach', (0, 0, 0), (0.95, 0.92, 0.88), m, detail=6, shape=shape, paint=lambda p, d: mix(b, a, clamp(0.45 + 0.55 * d.z + 0.45 * n3(d, 1.6, 6) + 0.25 * d.x)))
    leaves = [strip_leaf('leaf', [(0.0, 0.05, 0.70), (s * 0.35, 0.10, 0.96), (s * 0.80, 0.10, 0.94), (s * 1.18, 0.05, 0.72)], lambda u: 0.21 * math.sin(math.pi * clamp(0.05 + 0.94 * u)) ** 0.75, green_mat('leaf', '#5d9632'), (0, 1, 0.2), fold=0.25) for s in (1,)]
    group([body] + leaves, (0, 0, 1.0), (6, 0, 14))


@food('abalone', elev=40)
def abalone():
    m = material('aba', None, rough=0.55, coat=0.25)
    a, b, hole = rgb('#8c7a63'), rgb('#56604c'), rgb('#2a2620')

    def shape(p, d):
        r = math.hypot(d.x + 0.35, d.y - 0.15)
        k = 1 + 0.03 * math.sin(r * 34 + 1.5 * n3(d, 2, 1))
        return (p.x * k, p.y * k, max(p.z, -0.05) * k)

    def paint(p, d):
        r = math.hypot(d.x + 0.35, d.y - 0.15)
        for i in range(6):
            ha = math.radians(200 + i * 22)
            hx, hy = 0.78 * math.cos(ha) * (0.98 - 0.03 * i), 0.66 * math.sin(ha) * (0.98 - 0.02 * i)
            if (p.x - hx * 1.12) ** 2 + (p.y - hy * 1.0) ** 2 < 0.0042:
                return hole
        return mix(b, a, clamp(0.5 + 0.5 * math.sin(r * 34 + 1.5 * n3(d, 2, 1)) + 0.3 * n3(p, 4, 2)))
    shell = blob('aba', (0, 0, 0), (1.10, 0.86, 0.46), m, detail=6, shape=shape, paint=paint)
    foot = material('foot', None, rough=0.4, sss=0.25, coat=0.4)
    meat = blob('foot', (0, 0, -0.03), (1.13, 0.90, 0.14), foot, bumps=0.06, scale=5, paint=lambda p, d: mix(rgb('#3f3a2c'), rgb('#d9c48f'), smooth(0.98, 0.86, math.hypot(d.x, d.y))))
    group([shell, meat], (0, 0, 0.18), (12, 0, 20))


@food('salmon_roe', elev=38)
def salmon_roe():
    bowl(0.95, 0.66, '#35528a', '#f8f4ea', deep=0.9)
    m = material('roe', None, rough=0.10, sss=0.35, sss_color=(1.0, 0.35, 0.1), sss_scale=0.12, coat=1.0, coat_rough=0.03)
    rnd = random.Random(5)
    items = []
    for _ in range(330):
        q, a = math.sqrt(rnd.random()) * 0.80, rnd.random() * TAU
        z = 0.50 + 0.36 * (1 - (q / 0.86) ** 2) + rnd.uniform(-0.05, 0.03)
        items.append(((q * math.cos(a), q * math.sin(a), z), (0.105, 0.105, 0.105), None, mix(rgb('#f0702a'), rgb('#f79a3e'), rnd.random())))
    beads('roe', items, m, detail=3)


@food('pistachio', elev=36)
def pistachio():
    sh = material('psh', None, rough=0.45, sss=0.15, coat=0.15)
    nut = material('pnut', None, rough=0.5, sss=0.15)
    a, b = rgb('#ecd9b0'), rgb('#cfae78')

    def one(loc, yaw, sc=1.0, opened=0.62):
        obs = []
        for s in (-1, 1):
            half = blob('sh', (0, 0, 0), (0.66, 0.40, 0.42), sh, paint=lambda p, d: mix(b, a, clamp(0.6 + 0.4 * math.sin(d.x * 9 + 2 * n3(d, 3, 1)))),
                        shape=lambda p, d, s=s: (p.x, s * abs(p.y) if s * p.y > 0 else 0.0, p.z))
            obs.append(place(half, (0, s * 0.02, 0), (s * 0, 0, s * opened * 57.3 * 0.55)))
        obs.append(blob('nut', (0.05, 0, 0.02), (0.54, 0.26, 0.36), nut, bumps=0.05, scale=4, paint=lambda p, d: mix(rgb('#8bab3c'), rgb('#8a4f5a'), clamp(0.15 + 0.7 * n3(d, 3.2, 4)))))
        return group(obs, loc, (90, 0, yaw), sc)
    one((-0.42, 0.42, 0.40), 26)
    one((0.52, 0.10, 0.40), 118, 0.95)
    one((-0.06, -0.66, 0.40), -14, 1.0)


@food('macadamia', elev=32)
def macadamia():
    shell = material('mshell', None, rough=0.4, coat=0.35)
    a, b = rgb('#8a5a30'), rgb('#5e3a1c')
    nut = material('mnut', None, rough=0.35, sss=0.25, coat=0.25)
    c, d2 = rgb('#f8ecd0'), rgb('#e8cfa0')
    place(blob('sh', (0, 0, 0), (0.70, 0.70, 0.68), shell, bumps=0.015, scale=4, paint=lambda p, d: mix(b, a, clamp(0.5 + 0.5 * n3(p, 5, 1)))), (-0.44, 0.46, 0.68))
    for x, y, s in ((0.66, 0.02, 0.52), (-0.02, -0.74, 0.50)):
        place(blob('nut', (0, 0, 0), (0.98, 0.98, 0.92), nut, bumps=0.02, scale=3, paint=lambda p, d: mix(d2, c, clamp(0.6 + 0.5 * n3(p, 2, 3)))), (x, y, s * 0.92), (0, 0, 0), s)


@food('soybeans', elev=36)
def soybeans():
    bowl(1.0, 0.62, '#a8482a', '#f8f4ea', deep=0.9)
    m = material('soy', None, rough=0.32, sss=0.25, sss_color=(1.0, 0.8, 0.45), coat=0.35)
    rnd = random.Random(8)
    items = []
    for _ in range(150):
        q, a = math.sqrt(rnd.random()) * 0.82, rnd.random() * TAU
        z = 0.44 + 0.34 * (1 - (q / 0.9) ** 2) + rnd.uniform(-0.05, 0.03)
        items.append(((q * math.cos(a), q * math.sin(a), z), (0.155, 0.125, 0.125), (rnd.uniform(-25, 25), rnd.uniform(-25, 25), rnd.uniform(0, 180)), mix(rgb('#f1d99b'), rgb('#e2bf76'), rnd.random())))
    beads('soy', items, m, detail=4)


@food('gelatin', elev=22)
def gelatin():
    """ゼリー（ゼラチン）。"""
    m = material('jelly', '#f2653a', rough=0.06, sss=0.35, sss_color=(1.0, 0.35, 0.12), sss_scale=0.4, trans=0.35, coat=1.0, coat_rough=0.03)
    obs = [lathe('jelly', [(0, 0.98), (0.44, 0.98), (0.58, 0.92), (0.66, 0.76), (0.76, 0.40), (0.84, 0.10), (0.84, 0.02), (0, 0.0)], m, seg=160, rows=90, shape=lambda p, th, t: (p.x * (1 + 0.045 * math.cos(10 * th)), p.y * (1 + 0.045 * math.cos(10 * th)), p.z)),
           blob('cream', (0, 0, 1.06), (0.26, 0.26, 0.16), material('cream', '#fffaf0', rough=0.4, sss=0.3), bumps=0.05, scale=3)]
    from meat import plate
    plate(1.22)
    group(obs, (0, 0, 0.10))
