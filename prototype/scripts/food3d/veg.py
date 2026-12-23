"""野菜・果物・きのこ。"""
import math
import random

from mathutils import Vector

from foods import calyx, food, green_mat, strip_leaf, tomato_body
from studio import (TAU, beads, blob, circle, clamp, disc, fbm, group, lathe, lerp, material, merge_blobs, mesh, mix, n3,
                    place, plate2d, rgb, round_ends, sheet, smooth, spline, tube, tubes)


# ---------------------------------------------------------------- 葉

def leaf(name, length, width, mat, ribs=5, curl=0.25, ruffle=0.05, tip=1.0, stalk=0.0, bend=0.35, seed=0.0, edge=None, body=None, rib=None, nu=44, nv=25,
         thick=0.02, serrate=0.0, blunt=0.55, freq=9.0):
    """
    x 方向にのびる1枚の葉（根もとが原点）。body・edge・rib は色。curl：左右の反り。ruffle：ふちの波。bend：先のたれ。
    """
    body, edge, rib = body or rgb('#4c8f35'), edge or rgb('#6aa845'), rib or rgb('#b9d98a')

    def wid(u):
        w = math.sin(math.pi * clamp(u) ** blunt) ** 0.75 if 0 < u < 1 else 0.0
        if serrate:
            w *= 1 - serrate * (0.5 + 0.5 * math.cos(u * TAU * 11))
        return max(w, 0.02) * width

    def fn(u, v):
        s = (v - 0.5) * 2
        w = wid(u)
        x = u * length
        y = s * w
        z = -bend * length * u * u + curl * w * s * s + ruffle * abs(s) ** 2.2 * math.sin(u * freq * 2 + seed + (1.6 if s > 0 else 0)) * (0.4 + 0.6 * u)
        z += 0.012 * length * math.cos((u * ribs * 2 - abs(s) * 1.2) * TAU / 2) * (1 - abs(s)) * 0.5
        return (x, y, z)

    def paint(p, u, v):
        s = abs(v - 0.5) * 2
        c = mix(body, edge, smooth(0.55, 1.0, s) * 0.7 + 0.18 * n3((u * 6, s * 3, seed), 1.0, seed))
        side = abs(((u * ribs - s * 0.55) % 1.0) - 0.5) * 2
        c = mix(c, rib, 0.45 * smooth(0.86, 1.0, side) * (1 - s * 0.7))
        return mix(c, rib, smooth(0.13, 0.03, s) * (1 - 0.45 * u))
    return sheet(name, fn, mat, nu, nv, thick, paint)


def leaf_mat(name='leaf', rough=0.42, sss=0.12):
    return material(name, None, rough=rough, sss=sss, sss_color=(0.35, 0.8, 0.15), sss_scale=0.04, coat=0.2, coat_rough=0.25)


def tops(n, length, width, base=(0, 0, 0), spread=38, seed=1, color='#4f9433', edge='#74b04a', stalk='#a9cc6f', stem_len=0.35, fringe=True):
    """根もとの葉（にんじん・大根・かぶ）。z 方向に立つ。"""
    rnd = random.Random(seed)
    m = leaf_mat('tops')
    out = []
    for k in range(n):
        a = k / n * TAU + rnd.uniform(-0.25, 0.25)
        t = math.radians(spread * rnd.uniform(0.45, 1.0))
        d = Vector((math.cos(a) * math.sin(t), math.sin(a) * math.sin(t), math.cos(t)))
        side = Vector((-math.sin(a), math.cos(a), 0))
        ln = length * rnd.uniform(0.82, 1.1)
        b = Vector(base)
        line = [b + d * (ln * q) + Vector((math.cos(a), math.sin(a), 0)) * (0.10 * ln * q * q) + Vector((0, 0, -0.10 * ln * q ** 3)) for q in (0, 0.25, 0.5, 0.75, 1.0)]
        cs, cb, ce = rgb(stalk), rgb(color), rgb(edge)

        def wid(u, w=width):
            if u < stem_len:
                return 0.05
            q = (u - stem_len) / (1 - stem_len)
            f = math.sin(math.pi * clamp(q * 0.93 + 0.05)) ** 0.7
            if fringe:
                f *= 0.62 + 0.38 * abs(math.sin(q * math.pi * 5.0))
            return max(0.03, w * f)

        def paint(p, u, v, cs=cs, cb=cb, ce=ce):
            s = abs(v - 0.5) * 2
            c = mix(cb, ce, s * 0.8)
            c = mix(c, cs, smooth(0.22, 0.05, s))
            return mix(cs, c, smooth(stem_len - 0.04, stem_len + 0.08, u))
        out.append(strip_leaf('top', line, wid, m, side, fold=0.22, thick=0.035, nu=52, nv=9, paint=paint, wave=0.12, seed=k * 1.7))
    return out


# ---------------------------------------------------------------- 根菜

@food('carrot', elev=48)
def carrot():
    mat = material('carrot', None, rough=0.34, sss=0.2, sss_color=(1.0, 0.4, 0.1), sss_scale=0.1, coat=0.35, coat_rough=0.18)
    prof = [(0.0, 1.30), (0.16, 1.30), (0.36, 1.24), (0.47, 1.08), (0.48, 0.8), (0.43, 0.3), (0.35, -0.3), (0.24, -0.9), (0.12, -1.4), (0.045, -1.72), (0.0, -1.82)]
    rnd = random.Random(4)
    rings = [(rnd.uniform(-1.4, 1.1), rnd.uniform(0, TAU), rnd.uniform(0.5, 1.5)) for _ in range(24)]
    a, b, d = rgb('#f58220'), rgb('#ff9a3c'), rgb('#cf5c10')

    def crease(p, th):
        q = 0.0
        for z, c, w in rings:
            dz = (p.z - z) / 0.026
            if abs(dz) < 3:
                da = abs((th - c + math.pi) % TAU - math.pi)
                q = max(q, math.exp(-dz * dz) * smooth(w, w * 0.6, da))
        return q

    def shape(p, th, t):
        k = 1 - 0.045 * crease(p, th) + 0.025 * n3((math.cos(th), math.sin(th), p.z * 1.4), 1.2, 3)
        return (p.x * k, p.y * k, p.z)

    def paint(p, th, t):
        c = mix(a, b, 0.5 + 0.5 * n3((math.cos(th), math.sin(th), p.z), 1.5, 9))
        c = mix(c, rgb('#a9732a'), smooth(1.26, 1.31, p.z) * 0.6)
        return mix(c, d, crease(p, th) * 0.75)
    body = lathe('carrot', prof, mat, seg=112, rows=240, paint=paint, shape=shape)
    greens = tops(8, 1.25, 0.20, base=(0, 0, 1.24), spread=34, seed=5, stem_len=0.30)
    group([body] + greens, rot=(0, 90, 38))


@food('daikon', elev=48, light=0.72)
def daikon():
    mat = material('daikon', None, rough=0.36, sss=0.35, sss_color=(0.9, 0.85, 0.6), sss_scale=0.14, coat=0.3, coat_rough=0.2)
    prof = [(0.0, 1.38), (0.2, 1.37), (0.46, 1.28), (0.58, 1.05), (0.60, 0.6), (0.60, 0.0), (0.57, -0.7), (0.46, -1.25), (0.24, -1.65), (0.08, -1.86), (0.02, -2.05)]
    w, g = rgb('#faf8ee'), rgb('#c5dd8f')

    def shape(p, th, t):
        k = 1 + 0.02 * n3((math.cos(th), math.sin(th), p.z * 1.2), 1.0, 3)
        return (p.x * k, p.y * k, p.z)

    def paint(p, th, t):
        c = mix(w, g, smooth(0.35, 1.3, p.z) * (0.62 + 0.2 * n3((math.cos(th) * 2, math.sin(th) * 2, 0), 1.0, 1)))
        z = (p.z * 5.2 + 0.4 * n3((th, 0, 0), 1, 4)) % 1.0
        return mix(c, rgb('#dcd6bd'), 0.35 * smooth(0.94, 1.0, z))
    body = lathe('daikon', prof, mat, seg=112, rows=200, paint=paint, shape=shape)
    greens = tops(8, 1.35, 0.27, base=(0, 0, 1.3), spread=36, seed=2, color='#3f8a34', edge='#6fae4c', stalk='#c8e0a0', stem_len=0.24)
    group([body] + greens, rot=(0, 90, 40))


@food('turnip', elev=22, light=0.76)
def turnip():
    mat = material('turnip', None, rough=0.3, sss=0.35, sss_color=(0.9, 0.85, 0.7), sss_scale=0.14, coat=0.45)
    prof = [(0.0, 0.70), (0.2, 0.69), (0.62, 0.56), (0.93, 0.25), (1.0, -0.06), (0.86, -0.42), (0.5, -0.72), (0.16, -0.88), (0.05, -1.05), (0.02, -1.2)]
    w, g = rgb('#fdfbf4'), rgb('#dfeaba')
    body = lathe('turnip', prof, mat, paint=lambda p, th, t: mix(w, g, smooth(0.42, 0.72, p.z) * 0.8))
    group([body] + tops(9, 1.5, 0.26, base=(0, 0, 0.62), spread=36, seed=3, color='#3f8a34', edge='#6fae4c', stalk='#cfe4ac', stem_len=0.4), rot=(4, 8, 0))


@food('potato', elev=30)
def potato():
    mat = material('potato', None, rough=0.55, sss=0.12, sss_color=(1.0, 0.7, 0.35), sss_scale=0.08, spec=0.35, bump=(14, 0.22))
    rnd = random.Random(8)

    def one(center, radii, seed, rot):
        eyes = [Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1))).normalized() for _ in range(9)]
        a, b, e = rgb('#dcb478'), rgb('#c99a5a'), rgb('#9c6f3c')

        def near(d):
            return max(math.exp(-((d - y).length / 0.085) ** 2) for y in eyes)

        def shape(p, d):
            return p * (1 - 0.06 * near(d))

        def paint(p, d):
            return mix(mix(a, b, 0.5 + 0.8 * fbm(d, 2.6, seed)), e, near(d) * 0.75)
        return place(blob('potato', (0, 0, 0), radii, mat, bumps=0.075, scale=1.3, seed=seed, paint=paint, shape=shape, detail=6), center, rot)
    one((-0.28, 0.35, 0.78), (1.18, 0.86, 0.80), 3, (0, -10, 18))
    one((0.72, -0.62, 0.52), (0.80, 0.60, 0.54), 11, (0, 8, -24))


@food('taro', elev=28, light=0.88)
def taro():
    mat = material('taro', None, rough=0.7, sss=0.05, spec=0.25, bump=(20, 0.5))
    a, b = rgb('#8f6a48'), rgb('#6d4d33')

    def one(loc, r, seed, rot):
        def paint(p, d):
            ring = abs((d.z * 5.5 + 0.25 * n3(d, 2, seed)) % 1.0 - 0.5) * 2
            return mix(a, b, 0.75 * smooth(0.7, 1.0, ring) + 0.3 * fbm(d, 3, seed))

        def shape(p, d):
            return (p.x * (1 - 0.16 * d.z), p.y * (1 - 0.16 * d.z), p.z)
        return place(blob('taro', (0, 0, 0), (r * 0.86, r * 0.86, r), mat, bumps=0.05, scale=1.5, seed=seed, paint=paint, shape=shape, detail=6), loc, rot)
    one((-0.42, 0.3, 0.88), 1.0, 2, (6, -12, 0))
    white = material('tarow', None, rough=0.35, sss=0.3, sss_color=(0.9, 0.8, 0.7), sss_scale=0.1, coat=0.3)
    cut = lathe('tarocut', [(0.0, 0.42), (0.42, 0.42), (0.66, 0.38), (0.73, 0.2), (0.72, -0.1), (0.55, -0.45), (0.25, -0.62), (0.0, -0.66)], white,
                paint=lambda p, th, t: mix(rgb('#f7f0e6'), rgb('#7a573a'), smooth(0.40, 0.33, p.z)), rows=140)
    place(cut, (0.72, -0.55, 0.60), (38, 12, 0))


@food('sweet_potato', elev=42)
def sweet_potato():
    mat = material('satsuma', None, rough=0.45, sss=0.1, sss_color=(1.0, 0.3, 0.3), sss_scale=0.06, coat=0.15, coat_rough=0.3)
    a, b = rgb('#a1305a'), rgb('#7f2146')
    rad = lambda t: 0.62 * math.sin(math.pi * clamp(t * 0.80 + 0.03)) ** 0.62 * (1 - 0.1 * t)
    body = tube('satsuma', [(-1.7, 0, -0.05), (-0.8, 0, 0.12), (0.2, 0, 0.10), (1.15, 0, 0.0)], rad, mat, seg=96, rows=200,
                shape=lambda q, t: 1 + 0.045 * n3((math.cos(q), math.sin(q), t * 5), 1.3, 3),
                paint=lambda p, q, t, r: mix(a, b, 0.4 + 0.9 * fbm((math.cos(q), math.sin(q), t * 9), 1.8, 5)))
    fm = material('satsumacut', None, rough=0.42, sss=0.25, sss_color=(1, 0.8, 0.3), sss_scale=0.08, coat=0.2)

    def paint(x, y, q, z):
        c = mix(rgb('#f7d774'), rgb('#fbe59a'), 0.5 + 0.5 * n3((x * 3, y * 3, 0), 2, 1))
        return rgb('#96294f') if q > 0.95 else mix(c, rgb('#e9b94a'), smooth(0.80, 0.93, q) * 0.5)
    face = place(disc('satsumaface', rad(1.0) * 1.02, 0.05, fm, paint), (1.16, 0, 0.0), (0, 90, 0))
    group([body, face], loc=(-0.1, 0.35, 0.62), rot=(0, 0, -38))
    place(disc('slice', 0.52, 0.2, fm, paint), (0.05, -0.95, 0.1), (0, 0, 20))


@food('burdock', elev=44)
def burdock():
    mat = material('gobo', None, rough=0.68, spec=0.25, bump=(26, 0.4))
    a, b, w = rgb('#9b7753'), rgb('#76553a'), rgb('#efe2c8')

    def stick(y, z, ln, r0, r1, seed, rot, x=0.0):
        rnd = random.Random(seed)
        rings = [rnd.uniform(0.03, 0.97) for _ in range(26)]

        def paint(p, q, t, r):
            if t < 0.004 or t > 0.996:
                return w
            k = max(math.exp(-((t - c) / 0.006) ** 2) for c in rings)
            return mix(mix(a, b, 0.5 + 0.6 * n3((math.cos(q), math.sin(q), t * 14), 1.5, seed)), b, k)
        ob = tube('gobo', [(-ln / 2, 0, 0), (-ln / 6, 0.03, 0.03), (ln / 6, -0.02, 0.02), (ln / 2, 0, 0)], lambda t: lerp(r0, r1, t), mat, seg=40, rows=260, paint=paint)
        return place(ob, (x, y, z), rot)
    stick(0.30, 0.22, 3.5, 0.20, 0.13, 1, (0, 0, 40))
    stick(-0.14, 0.20, 3.3, 0.19, 0.12, 2, (0, 0, 44), 0.12)
    stick(0.10, 0.52, 3.0, 0.18, 0.12, 3, (0, 0, 33), 0.1)
    cut = material('gobocut', None, rough=0.5, sss=0.15)
    for i, (x, y, rot) in enumerate([(0.95, -0.95, (0, 0, 0)), (1.32, -0.62, (10, 16, 0))]):
        place(disc('gc', 0.24, 0.10, cut, lambda x_, y_, q, z: b if q > 0.92 else mix(rgb('#f3e8d0'), rgb('#cdb48c'), smooth(0.3, 0.75, q) * (0.5 + 0.5 * math.cos(math.atan2(y_, x_) * 12)))), (x, y, 0.06 + i * 0.05), rot)


@food('lotus_root', elev=46, light=0.84)
def lotus_root():
    mat = material('renkon', None, rough=0.34, sss=0.3, sss_color=(0.9, 0.75, 0.5), sss_scale=0.1, coat=0.35)
    skin, face = rgb('#cfae7c'), rgb('#f8efdc')

    def slice_(thick, seed):
        rnd = random.Random(seed)
        loops = [[(x * (1 + 0.03 * math.cos(9 * math.atan2(y, x))), y * (1 + 0.03 * math.cos(9 * math.atan2(y, x)))) for x, y in circle(1.0, n=140)]]
        for k in range(9):
            a = k / 9 * TAU + 0.1
            loops.append(circle(0.165, 0.63 * math.cos(a), 0.63 * math.sin(a), 36, 1.12 * rnd.uniform(0.9, 1.08), 0.84, a))
        for k in range(2):
            loops.append(circle(0.075, 0.13 * (1 if k else -1), 0.02, 24))
        return plate2d('renkon', loops, thick, mat, 0.028,
                       paint=lambda p: skin if math.hypot(p.x, p.y) > 0.985 and abs(p.z) < thick / 2 - 0.012 else mix(face, rgb('#ecd9b6'), smooth(0.75, 1.0, math.hypot(p.x, p.y)) * 0.6))
    place(slice_(0.34, 1), (-0.32, 0.20, 0.17), (0, 0, 8))
    place(slice_(0.34, 2), (0.62, -0.62, 0.55), (30, 28, 30), 0.92)


@food('ginger', elev=36)
def ginger():
    mat = material('ginger', '#ddb877', rough=0.5, sss=0.15, sss_color=(1, 0.7, 0.3), sss_scale=0.08, spec=0.35, bump=(9, 0.35))
    parts = [((-0.7, 0, 0.42), (0.62, 0.42, 0.40), (0, 0, 10)), ((0.15, 0.08, 0.45), (0.72, 0.46, 0.44), (0, 0, -6)), ((0.95, 0.30, 0.40), (0.52, 0.36, 0.36), (0, 0, 28)),
             ((0.42, -0.50, 0.40), (0.34, 0.50, 0.33), (0, 0, -14)), ((-0.45, 0.62, 0.42), (0.34, 0.50, 0.33), (0, 0, 16)), ((-0.62, -0.46, 0.36), (0.30, 0.42, 0.28), (0, 0, 20)),
             ((1.18, 0.78, 0.40), (0.26, 0.34, 0.26), (0, 0, -20)), ((0.05, 0.10, 0.84), (0.27, 0.27, 0.32), (12, 10, 0))]
    body = merge_blobs('ginger', parts, mat, 0.04, 6)
    ringm = material('gring', '#b98f52', rough=0.6)
    fm = material('gcut', None, rough=0.4, sss=0.25, sss_color=(1, 0.8, 0.3), sss_scale=0.06, coat=0.2)
    paint = lambda x, y, q, z: rgb('#c39a5c') if q > 0.93 else mix(rgb('#f9e48c'), rgb('#f0cf62'), smooth(0.62, 0.70, q) * smooth(0.82, 0.72, q) + 0.25 * n3((x * 6, y * 6, 0), 2, 3))
    rings = []
    for x, y, z, r, rot in ((-1.06, -0.06, 0.42, 0.335, (0, 82, 10)), (-0.36, 0.02, 0.44, 0.425, (0, 86, 4)), (0.62, 0.14, 0.44, 0.41, (0, 88, 6))):
        pts = [(r * 1.0 * math.cos(q / 40 * TAU), r * 0.98 * math.sin(q / 40 * TAU), 0) for q in range(41)]
        rings.append(place(tube('gr', pts, 0.014, ringm, seg=8, rows=80, cap=False), (x, y, z), rot))
    cut = place(disc('gc', 0.27, 0.05, fm, paint), (0.44, -0.985, 0.40), (90, 0, -14))
    group([body, cut] + rings, rot=(0, 0, 14))


# ---------------------------------------------------------------- 玉ねぎ・ねぎの仲間

@food('onion', elev=22)
def onion():
    mat = material('onion', None, rough=0.3, sss=0.16, sss_color=(1.0, 0.55, 0.2), sss_scale=0.08, coat=0.4, coat_rough=0.16)
    prof = [(0.035, 1.30), (0.075, 1.18), (0.09, 1.02), (0.15, 0.86), (0.36, 0.70), (0.72, 0.50), (0.97, 0.18), (1.03, -0.12), (0.92, -0.45), (0.62, -0.72), (0.26, -0.84), (0.0, -0.86)]
    a, b, c, dry = rgb('#e09a45'), rgb('#c97a2b'), rgb('#f3c07a'), rgb('#e8cc98')

    def shape(p, th, t):
        k = 1 + 0.014 * math.cos(9 * th + 1.0) * smooth(0.12, 0.4, t)
        tw = 0.05 * smooth(0.85, 1.3, p.z)
        return (p.x * k + tw * math.sin(p.z * 6), p.y * k, p.z)

    def paint(p, th, t):
        ln = abs((th / TAU * 34 + 0.35 * n3((math.cos(th), math.sin(th), p.z * 0.7), 1.0, 2)) % 1.0 - 0.5) * 2
        q = mix(a, c, 0.45 * smooth(-0.2, 0.7, p.z) + 0.18 * n3((math.cos(th), math.sin(th), p.z), 1.3, 8))
        q = mix(q, b, 0.75 * smooth(0.80, 1.0, ln))
        return mix(q, dry, smooth(0.72, 1.0, p.z) * 0.8)
    body = lathe('onion', prof, mat, seg=240, rows=140, paint=paint, shape=shape)
    rnd = random.Random(3)
    roots = tubes('roots', [([(0.09 * math.cos(q), 0.09 * math.sin(q), -0.84), (0.16 * math.cos(q), 0.16 * math.sin(q), -0.93), (0.27 * math.cos(q + 0.3), 0.27 * math.sin(q + 0.3), -0.95 + rnd.uniform(-0.03, 0.04))],
                              0.014, rgb('#d9c396')) for q in [k / 14 * TAU for k in range(14)]], material('root', None, rough=0.7), rows=8, seg=6)
    group([body, roots], rot=(6, 10, 0))


@food('garlic', elev=24, light=0.74)
def garlic():
    mat = material('garlic', None, rough=0.42, sss=0.3, sss_color=(0.95, 0.8, 0.7), sss_scale=0.12, coat=0.2, coat_rough=0.25)
    prof = [(0.05, 1.28), (0.09, 1.10), (0.10, 0.90), (0.16, 0.74), (0.40, 0.58), (0.76, 0.34), (0.98, 0.02), (0.96, -0.30), (0.74, -0.56), (0.36, -0.66), (0.0, -0.64)]
    w, pu, dry = rgb('#fbf6ec'), rgb('#d9b3bf'), rgb('#e6d6b8')
    n = 9

    def shape(p, th, t):
        q = abs(math.sin(n / 2 * th + 0.4))
        k = 1 - 0.13 * (1 - q ** 0.55) * smooth(0.18, 0.5, t) * (1 - 0.3 * smooth(0.85, 1.0, t))
        a = 0.35 * smooth(0.6, 1.3, p.z)
        x, y = p.x * k, p.y * k
        return (x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a), p.z)

    def paint(p, th, t):
        ln = abs((th / TAU * 54 + 0.4 * n3((math.cos(th), math.sin(th), p.z), 1.0, 2)) % 1.0 - 0.5) * 2
        c = mix(w, pu, 0.42 * smooth(0.72, 1.0, ln) * smooth(0.75, -0.2, p.z) + 0.1 * smooth(0.1, -0.5, p.z))
        return mix(c, dry, smooth(0.75, 1.15, p.z) * 0.8)
    place(lathe('garlic', prof, mat, seg=216, rows=130, paint=paint, shape=shape), (-0.22, 0.25, 0.66), (0, 6, 0))

    def clove(p, th, t):
        k = 1 + 0.12 * math.cos(2 * th)
        return (p.x * k + 0.10 * (p.z + 0.5) ** 2, p.y * (0.92), p.z)
    c = lathe('clove', [(0.02, 0.62), (0.07, 0.48), (0.20, 0.24), (0.33, -0.08), (0.34, -0.30), (0.22, -0.46), (0.0, -0.50)], mat, seg=80, rows=80, shape=clove,
              paint=lambda p, th, t: mix(mix(w, pu, 0.30 + 0.25 * n3((math.cos(th) * 3, math.sin(th) * 3, p.z), 1, 1)), rgb('#cbb48a'), smooth(-0.40, -0.48, p.z)))
    place(c, (0.92, -0.68, 0.30), (88, 0, -58))


def negi_stalk(ln=3.5, r=0.17, seed=1, split=True, white=0.55):
    mat = material('negi', None, rough=0.32, sss=0.3, sss_color=(0.7, 0.9, 0.4), sss_scale=0.08, coat=0.35, coat_rough=0.18)
    w, y, g, dg = rgb('#fdfcf3'), rgb('#dcebb0'), rgb('#6fae45'), rgb('#3e8436')
    x0 = -ln / 2
    j = ln * 0.68

    def paint(p, a, t, r_):
        q = (p.x - x0) / ln
        c = mix(w, y, smooth(white - 0.18, white, q))
        c = mix(c, g, smooth(white - 0.02, white + 0.14, q))
        c = mix(c, dg, smooth(white + 0.14, white + 0.4, q))
        return mix(c, rgb('#ffffff'), 0.10 * (0.5 + 0.5 * math.cos(a * 11)))
    rnd = random.Random(seed)
    out = [tube('negi', [(x0, 0, 0), (x0 + 0.1, 0, 0), (x0 + j * 0.5, 0, 0.01), (x0 + j, 0, 0)], lambda t: r * (1.16 if t < 0.02 else lerp(1.1, 1.0, smooth(0.0, 0.12, t))), mat, seg=48, rows=140, paint=paint)]
    for k, (dy, dz) in enumerate(((0.30, 0.05), (-0.26, 0.12), (0.02, 0.30))):
        a = rnd.uniform(0.85, 1.05)
        line = [(x0 + j - 0.25, dy * 0.12, dz * 0.12), (x0 + j + 0.12, dy * 0.35, dz * 0.4), (x0 + j + 0.55 * a, dy * 0.8, dz * 0.8), (x0 + ln * 0.98 * a, dy * 1.25, dz * 0.9)]
        out.append(tube('nl', line, lambda t: r * 0.80 * (1 - 0.30 * t) * (1.0 if t < 0.94 else 1.0), mat, seg=30, rows=60, paint=paint, shape=lambda a_, t: 1 - 0.28 * abs(math.sin(a_))))
    rm = material('nr', None, rough=0.7)
    out.append(tubes('nroot', [([(x0 + 0.02, 0.1 * math.cos(q), 0.1 * math.sin(q)), (x0 - 0.08, 0.15 * math.cos(q), 0.15 * math.sin(q)), (x0 - rnd.uniform(0.14, 0.24), 0.2 * math.cos(q + 0.4), 0.2 * math.sin(q + 0.4))], 0.012, rgb('#e9dcb9'))
                               for q in [i / 13 * TAU for i in range(13)]], rm, seg=6, rows=8))
    return out


@food('green_onion', elev=50, light=0.86)
def green_onion():
    group(negi_stalk(3.6, 0.20, 1), loc=(-0.18, 0.20, 0.20), rot=(0, 0, 45))
    group(negi_stalk(3.5, 0.19, 2), loc=(0.20, -0.18, 0.20), rot=(30, 0, 41))


@food('scallion', elev=50)
def scallion():
    rnd = random.Random(5)
    mat = material('konegi', None, rough=0.35, sss=0.2, sss_color=(0.5, 0.9, 0.3), sss_scale=0.05, coat=0.3)
    w, y, g, dg = rgb('#fbfaf0'), rgb('#cfe39a'), rgb('#5da23c'), rgb('#3b8232')

    def col(t):
        c = mix(w, y, smooth(0.08, 0.2, t))
        c = mix(c, g, smooth(0.16, 0.34, t))
        return mix(c, dg, smooth(0.4, 0.95, t))
    items = []
    for k in range(17):
        a = k * 2.4
        q = 0.27 * math.sqrt((k + 0.5) / 17)
        y0, z0 = q * math.cos(a), q * math.sin(a)
        sp = rnd.uniform(1.7, 2.9)
        items.append(([(-1.8 + rnd.uniform(-0.05, 0.05), y0 * 1.1, z0), (-0.9, y0, z0), (0.1, y0 * 1.2, z0 * 1.1), (1.0, y0 * sp, z0 * 1.5), (1.8 + rnd.uniform(-0.25, 0.15), y0 * sp * 1.45 + rnd.uniform(-0.08, 0.08), z0 * 1.5 - 0.05)],
                      (lambda t: 0.072 * (1.12 if t < 0.05 else 1.0) * (1 - 0.62 * smooth(0.6, 1.0, t))), col))
    b = tubes('konegi', items, mat, seg=14, rows=48)
    band = tube('band', [(-0.75, 0.33 * math.cos(q / 24 * TAU), 0.33 * math.sin(q / 24 * TAU)) for q in range(25)], 0.045, material('tape', '#e2574c', rough=0.4), seg=10, rows=72, cap=False)
    group([b, band], loc=(0, 0, 0.34), rot=(0, 0, 44))


@food('chives', elev=50)
def chives():
    rnd = random.Random(6)
    m = leaf_mat('nira', 0.35)
    g, dg, w = rgb('#3f8f35'), rgb('#2c7230'), rgb('#d9ebb4')
    obs = []
    for k in range(20):
        a = k * 2.4
        q = 0.26 * math.sqrt((k + 0.5) / 20)
        y0, z0 = q * math.cos(a) * 1.25, q * math.sin(a)
        sp = rnd.uniform(1.3, 2.3)
        line = [(-1.75, y0, z0), (-0.8, y0, z0), (0.2, y0 * 1.1, z0), (1.1, y0 * sp, z0 * 1.4), (1.85 + rnd.uniform(-0.3, 0.1), y0 * sp * 1.4 + rnd.uniform(-0.1, 0.1), z0 * 1.3 - 0.06)]
        obs.append(strip_leaf('nira', line, lambda u: 0.085 * (1 - 0.75 * smooth(0.75, 1.0, u)), m, (0, math.cos(a), math.sin(a)), fold=0.3, thick=0.02, nu=30, nv=5,
                              paint=lambda p, u, v: mix(w, mix(g, dg, 0.5 + 0.5 * math.sin(k * 3.1)), smooth(0.02, 0.16, u))))
    band = tube('band', [(-0.62, 0.36 * math.cos(q / 24 * TAU), 0.29 * math.sin(q / 24 * TAU)) for q in range(25)], 0.045, material('tape', '#f0b23c', rough=0.4), seg=10, rows=72, cap=False)
    group(obs + [band], loc=(0, 0, 0.32), rot=(0, 0, 44))


# ---------------------------------------------------------------- 葉もの

def head_leaf(az, half, r, top, mat, cols, ruffle=0.03, curl=0.12, seed=0.0, zs=1.0, open_=0.0, ribw=0.16, bottom=-0.80):
    """玉になる葉（キャベツ・レタス）の1枚。球の面に沿って巻き、上のふちだけ外に開く。"""
    body, edge, rib = cols

    def fn(u, v):
        s = (v - 0.5) * 2
        lat = lerp(bottom, top, u)  # -1（下）〜1（上）
        w = half * (0.35 + 0.65 * math.sin(math.pi * clamp(0.16 + 0.70 * u)) ** 0.8)
        a = az + s * w
        z = math.sin(lat * math.pi / 2)
        c = math.cos(lat * math.pi / 2)
        e = max(smooth(0.70, 1.0, abs(s)), smooth(0.74, 1.0, u))
        rr = r * (1 + 0.035 * abs(s)) + curl * e * e + open_ * u * u
        rr += ruffle * e * math.sin(a * 13 + u * 11 + seed) + 0.012 * math.sin((u * 9 - abs(s) * 2.4) * TAU / 2)
        rr += 0.05 * r * math.exp(-(s / ribw) ** 2) * (1 - u)
        return (rr * c * math.cos(a), rr * c * math.sin(a), rr * z * zs + 0.10 * e * ruffle * 6)

    def paint(p, u, v):
        s = abs(v - 0.5) * 2
        c = mix(body, edge, smooth(0.35, 1.0, max(s, u)) * 0.9 + 0.15 * n3((u * 5, s * 4, seed), 1, seed))
        side = abs(((u * 4.2 - s * 0.95) % 1.0) - 0.5) * 2
        c = mix(c, rib, 0.60 * smooth(0.80, 1.0, side) * (1 - 0.6 * s))
        return mix(c, rib, smooth(ribw * 1.1, ribw * 0.35, s) * (1 - 0.72 * u))
    return sheet('headleaf', fn, mat, 58, 46, 0.03, paint)


@food('cabbage', elev=22)
def cabbage():
    m = leaf_mat('cabbage', 0.38, 0.2)
    cols = (rgb('#b5d873'), rgb('#7fb84a'), rgb('#eef6cf'))
    inner = (rgb('#cfe795'), rgb('#aed46c'), rgb('#f3f9dc'))
    obs = [blob('core', (0, 0, 0.02), (0.93, 0.93, 0.86), m, 0.02, 2.0, 1, paint=lambda p, d: rgb('#cde58f'))]
    front = -math.pi / 2
    obs.append(head_leaf(front + 0.30, 1.18, 0.965, 0.92, m, inner, 0.015, 0.02, 1, 0.92))
    obs.append(head_leaf(front - 1.25, 1.10, 0.99, 0.74, m, cols, 0.022, 0.09, 4, 0.92))
    obs.append(head_leaf(front + 1.55, 1.12, 1.01, 0.70, m, cols, 0.025, 0.12, 7, 0.92))
    obs.append(head_leaf(front - 0.10, 0.92, 1.03, 0.36, m, cols, 0.03, 0.18, 2, 0.92))
    obs.append(head_leaf(front - 2.2, 1.05, 1.03, 0.52, m, cols, 0.03, 0.2, 9, 0.92))
    obs.append(head_leaf(front + 2.7, 1.05, 1.03, 0.55, m, cols, 0.03, 0.2, 3, 0.92))
    group(obs, rot=(10, -10, 0))


@food('lettuce', elev=24)
def lettuce():
    m = leaf_mat('lettuce', 0.35, 0.25)
    cols = (rgb('#a9d85a'), rgb('#6fb93a'), rgb('#eaf6c4'))
    inner = (rgb('#cdea88'), rgb('#9bd050'), rgb('#f2f9d6'))
    obs = [blob('core', (0, 0, 0), (0.80, 0.80, 0.74), m, 0.05, 2.4, 1, paint=lambda p, d: rgb('#c5e67c'))]
    front = -math.pi / 2
    for k, (az, half, r, top, c, ru, cu) in enumerate([
        (0.5, 1.0, 0.86, 0.95, inner, 0.05, 0.06), (-1.0, 1.0, 0.88, 0.88, inner, 0.055, 0.10), (2.3, 1.0, 0.9, 0.9, inner, 0.05, 0.12),
        (-0.35, 0.85, 0.95, 0.52, cols, 0.075, 0.24), (1.35, 0.95, 0.96, 0.66, cols, 0.075, 0.24), (-1.75, 0.95, 0.97, 0.60, cols, 0.075, 0.26),
        (2.9, 0.95, 0.98, 0.66, cols, 0.075, 0.26), (0.45, 0.80, 1.02, 0.20, cols, 0.085, 0.30), (-1.15, 0.75, 1.02, 0.14, cols, 0.085, 0.30)]):
        obs.append(head_leaf(front + az, half, r, top, m, c, ru, cu, k * 2.1, 0.88, ribw=0.12))
    group(obs, rot=(12, -8, 0))


@food('chinese_cabbage', elev=20, light=0.92)
def chinese_cabbage():
    m = leaf_mat('hakusai', 0.36, 0.25)
    white, pale, green = rgb('#fbfaf0'), rgb('#dcec9f'), rgb('#86bd4b')

    def one(az, half, r, h, seed, flare):
        def fn(u, v):
            s = (v - 0.5) * 2
            a = az + s * half * (0.72 + 0.28 * math.sin(math.pi * clamp(u * 0.9 + 0.1)))
            rr = r * (0.55 + 0.45 * math.sin(math.pi * clamp(0.16 + 0.62 * u)) ** 0.8)
            e = max(smooth(0.72, 1.0, abs(s)) * smooth(0.25, 0.6, u), smooth(0.82, 1.0, u))
            rr += flare * e + 0.045 * e * math.sin(a * 15 + u * 16 + seed) + 0.05 * math.exp(-(s / 0.45) ** 2) * (1 - u)
            return (rr * math.cos(a), rr * math.sin(a), h * u + 0.05 * e * math.sin(a * 11 + seed))

        def paint(p, u, v):
            s = abs(v - 0.5) * 2
            c = mix(pale, green, smooth(0.35, 1.0, u * 0.75 + s * 0.35) + 0.15 * n3((u * 5, s * 4, seed), 1, seed))
            side = abs(((u * 5 - s * 0.9) % 1.0) - 0.5) * 2
            c = mix(c, white, 0.55 * smooth(0.78, 1.0, side))
            return mix(white, c, smooth(0.42 - 0.34 * u, 0.70 - 0.42 * u, s) if u < 0.92 else 1.0)
        return sheet('hk', fn, m, 64, 44, 0.035, paint)
    obs = [blob('core', (0, 0, 1.25), (0.62, 0.62, 1.25), m, 0.03, 2, 1, paint=lambda p, d: mix(rgb('#f3f6d2'), rgb('#cfe48c'), smooth(-0.2, 1.1, p.z)))]
    front = -math.pi / 2
    for k, (az, half, r, h, fl) in enumerate([(0.9, 0.95, 0.72, 2.62, 0.05), (-0.9, 0.95, 0.74, 2.60, 0.06), (2.6, 1.0, 0.76, 2.62, 0.08), (0.05, 0.86, 0.82, 2.42, 0.09),
                                               (1.55, 0.86, 0.84, 2.36, 0.12), (-1.55, 0.86, 0.85, 2.40, 0.12), (-2.9, 0.95, 0.84, 2.4, 0.12)]):
        obs.append(one(front + az, half, r, h, k * 1.9, fl))
    group(obs, rot=(6, 12, 0))


def greens_bunch(n, length, width, seed, body, edge, rib, stalk, root=None, spread=26, stem=0.45, blunt=0.6, serrate=0.0, thick_stalk=0.075, elev=0, ruffle=0.05):
    """根もとをまとめた葉もの（ほうれん草・小松菜など）。茎と葉。"""
    rnd = random.Random(seed)
    lm = leaf_mat('greens', 0.4)
    sm = material('gstalk', None, rough=0.35, sss=0.25, sss_color=(0.5, 0.9, 0.3), sss_scale=0.05, coat=0.3)
    obs, items = [], []
    for k in range(n):
        a = (k / (n - 1) - 0.5) * 2
        yaw = a * spread * rnd.uniform(0.9, 1.05)
        up = 5 + 15 * (1 - abs(a)) + 9 * (k % 2)
        ln = length * rnd.uniform(0.88, 1.08) * (1 - 0.10 * abs(a))
        s = stem * ln
        lf = leaf('lf', ln - s, width * rnd.uniform(0.85, 1.1), lm, ribs=5, curl=0.22, ruffle=ruffle, bend=0.28, seed=k * 1.3, body=mix(body, edge, 0.12 * rnd.random()), edge=edge, rib=rib, blunt=blunt, serrate=serrate)
        d = Vector((math.cos(math.radians(up)) * math.cos(math.radians(yaw)), math.cos(math.radians(up)) * math.sin(math.radians(yaw)), math.sin(math.radians(up))))
        b = Vector((0, a * 0.16, 0.12 + 0.06 * (k % 2)))
        e = b + d * s
        obs.append(place(lf, e - d * 0.06, (a * -26 + rnd.uniform(-8, 8), -up * 0.9, yaw * 1.15)))
        items.append(([b - d * 0.10, b + d * s * 0.5 + Vector((0, 0, 0.03)), e + d * 0.05], lambda t: thick_stalk * (1.25 - 0.5 * t), lambda t: mix(stalk, rib, t * 0.6)))
    obs.append(tubes('stalks', items, sm, seg=14, rows=22))
    if root:
        obs.append(blob('root', (-0.10, 0, 0.13), (0.17, 0.24, 0.14), sm, 0.08, 3, 2, paint=lambda p, d: mix(rgb(root), rgb('#f2d9c9'), smooth(-0.2, 1.0, d.x))))
    return obs


@food('spinach', elev=52)
def spinach():
    group(greens_bunch(9, 3.0, 0.40, 4, rgb('#2f7a2f'), rgb('#4c9a3a'), rgb('#a8d07c'), rgb('#a6d06f'), root='#d8697f', spread=25, stem=0.40, blunt=0.5), rot=(0, 0, 52))


@food('komatsuna', elev=52)
def komatsuna():
    group(greens_bunch(8, 3.0, 0.45, 9, rgb('#3f9038'), rgb('#5fae47'), rgb('#c0e096'), rgb('#cfe8a6'), root='#e9f2d0', spread=24, stem=0.46, blunt=0.7, thick_stalk=0.10), rot=(0, 0, 52))


@food('bok_choy', elev=46)
def bok_choy():
    m = leaf_mat('bokchoy', 0.32, 0.25)
    white, green, dark = rgb('#e2f0bc'), rgb('#4d9c3f'), rgb('#3a8536')
    rnd = random.Random(3)
    obs = []

    def one(az, r0, h, seed, out):
        def fn(u, v):
            s = (v - 0.5) * 2
            half = lerp(1.0, 0.62, smooth(0, 0.45, u)) if u < 0.5 else lerp(0.62, 0.95, smooth(0.5, 0.75, u)) * (1 - smooth(0.86, 1.02, u) * 0.75)
            a = az + s * half * 0.85
            rr = r0 * (0.62 + 0.5 * math.sin(math.pi * clamp(0.1 + 0.75 * (1 - u))) ** 1.2 * (1 - 0.35 * u)) + out * u * u
            rr += 0.03 * smooth(0.6, 1, u) * math.sin(s * 9 + seed)
            return (rr * math.cos(a), rr * math.sin(a), h * u)

        def paint(p, u, v):
            s = abs(v - 0.5) * 2
            c = mix(green, dark, 0.5 + 0.5 * n3((u * 6, s * 4, seed), 1, 2))
            side = abs(((u * 6 - s * 0.8) % 1.0) - 0.5) * 2
            c = mix(c, white, 0.35 * smooth(0.85, 1.0, side))
            c = mix(c, white, smooth(0.16, 0.05, s))
            return mix(white, c, smooth(0.42, 0.56, u + 0.10 * s))
        return sheet('bc', fn, m, 56, 30, 0.05, paint)
    for k in range(9):
        obs.append(one(k / 9 * TAU * 1.0 + rnd.uniform(-0.1, 0.1), 0.44 if k % 2 else 0.52, 2.3 + rnd.uniform(-0.15, 0.1), k * 1.7, 0.28 if k % 2 else 0.42))
    obs.append(blob('root', (0, 0, 0.16), (0.44, 0.44, 0.24), m, 0.03, 3, 2, paint=lambda p, d: mix(rgb('#f1f5d4'), rgb('#cdbf8e'), smooth(0.55, 0.05, math.hypot(d.x, d.y)) * smooth(0, -0.6, d.z))))
    group(obs, rot=(0, 90, 48))


@food('basil', elev=56)
def basil():
    m = leaf_mat('basil', 0.28)
    b, e, r = rgb('#3f9a3a'), rgb('#5cb548'), rgb('#9ed47c')
    obs = []
    for k, (rot, z, w, ln) in enumerate([(200, 0.02, 0.62, 1.35), (330, 0.04, 0.62, 1.35), (75, 0.05, 0.60, 1.3), (140, 0.16, 0.44, 0.92), (265, 0.18, 0.44, 0.92), (20, 0.20, 0.42, 0.9), (85, 0.30, 0.24, 0.48), (225, 0.31, 0.24, 0.48)]):
        obs.append(place(leaf('b', ln, w, m, ribs=4, curl=-0.30, ruffle=0.02, bend=0.18, seed=k, body=b, edge=e, rib=r, blunt=0.62, thick=0.03), (0.06 * math.cos(math.radians(rot)), 0.06 * math.sin(math.radians(rot)), z + 0.25), (0, -16, rot)))
    group(obs)


@food('cilantro', elev=56)
def cilantro():
    m = leaf_mat('cilantro', 0.38)
    b, e, r = rgb('#46a03b'), rgb('#69bb4c'), rgb('#abd987')
    sm = material('cst', None, rough=0.4, sss=0.2)
    obs, items = [], []
    root = Vector((-1.25, -0.85, 0.1))
    for k, (x, y, rot, sc) in enumerate([(0.55, 0.62, 40, 1.0), (-0.25, 0.72, 92, 0.9), (0.85, -0.25, -8, 0.9), (0.05, -0.02, 38, 0.72)]):
        c = Vector((x, y, 0.32 + 0.05 * k))
        items.append(([root, root.lerp(c, 0.5) + Vector((0.05, -0.05, 0.1)), c], 0.035, rgb('#8cc866')))
        for j, dr in enumerate((-58, 0, 58)):
            def edge_leaf(length=0.86 * sc, width=0.36 * sc, seed=k * 3 + j):
                def wid(u):
                    base = math.sin(math.pi * clamp(u) ** 0.95) ** 0.8 if 0 < u < 1 else 0.0
                    return max(0.02, base * (0.62 + 0.38 * abs(math.cos(u * math.pi * 3.0)))) * width

                def fn(u, v):
                    s = (v - 0.5) * 2
                    return (u * length, s * wid(u) * 1.15, -0.16 * u * u + 0.05 * s * s)
                return sheet('cl', fn, m, 48, 13, 0.025, lambda p, u, v: mix(mix(b, e, abs(v - 0.5) * 2), r, smooth(0.16, 0.04, abs(v - 0.5) * 2)))
            obs.append(place(edge_leaf(), c + Vector((0.06 * math.cos(math.radians(rot + dr)), 0.06 * math.sin(math.radians(rot + dr)), 0.02 * j)), (0, -10, rot + dr)))
    obs.append(tubes('cst', items, sm, seg=10, rows=20))
    group(obs)


@food('shiso', elev=58)
def shiso():
    m = leaf_mat('shiso', 0.45)
    b, e, r = rgb('#3b8f3a'), rgb('#58aa48'), rgb('#a4d084')
    obs = []
    for k, (rot, loc) in enumerate([(118, (0.35, -0.75, 0.10)), (62, (-0.42, -0.85, 0.30))]):
        obs.append(place(leaf('sh', 2.0, 0.78, m, ribs=6, curl=0.10, ruffle=0.05, bend=0.10, seed=k * 2, body=b, edge=e, rib=r, blunt=0.62, serrate=0.13, nu=150, nv=25, thick=0.03), loc, (0, -8, rot)))
        d = Vector((math.cos(math.radians(rot)), math.sin(math.radians(rot)), 0))
        obs.append(tube('st', [Vector(loc) + d * 0.05, Vector(loc) - d * 0.2, Vector(loc) - d * 0.42], 0.035, green_mat('s', '#8fc26a'), seg=12, rows=12))
    group(obs)


# ---------------------------------------------------------------- 実もの

@food('eggplant', elev=44)
def eggplant():
    mat = material('nasu', None, rough=0.16, sss=0.04, sss_color=(0.6, 0.1, 0.8), sss_scale=0.04, coat=0.9, coat_rough=0.05, spec=0.6)
    prof = [(0.0, 1.32), (0.18, 1.30), (0.30, 1.18), (0.34, 0.95), (0.40, 0.55), (0.52, 0.05), (0.62, -0.45), (0.60, -0.90), (0.42, -1.25), (0.16, -1.42), (0.0, -1.45)]
    a, b = rgb('#3d2063'), rgb('#6d3f94')
    bend = lambda z: 0.22 * (z / 1.4) ** 2
    body = lathe('nasu', prof, mat, seg=112, rows=140, shape=lambda p, th, t: (p.x + bend(p.z), p.y, p.z),
                 paint=lambda p, th, t: mix(a, b, 0.75 * smooth(0.75, 1.15, p.z)))
    cm = green_mat('nasucap', '#5a7a3a', 0.4)
    cap = lathe('cap', [(0.0, 1.42), (0.10, 1.41), (0.24, 1.36), (0.345, 1.20), (0.365, 1.02)], cm, shape=lambda p, th, t: (p.x * (1 + 0.02) + bend(p.z), p.y * 1.02, p.z), rows=40)
    leaves = []
    for k in range(6):
        q = k / 6 * TAU + 0.3
        d, s = Vector((math.cos(q), math.sin(q), 0)), Vector((-math.sin(q), math.cos(q), 0))
        line = [d * r + Vector((bend(z), 0, z)) for r, z in ((0.30, 1.28), (0.375, 1.08), (0.395, 0.86), (0.445, 0.60))]
        leaves.append(strip_leaf('nl', line, lambda u: 0.20 * (1 - u) ** 0.8 + 0.01, cm, s, fold=-0.12, thick=0.035))
    stem = tube('ns', [(bend(1.4), 0, 1.38), (bend(1.4) + 0.02, 0, 1.6), (bend(1.4) + 0.14, 0, 1.82)], lambda t: lerp(0.11, 0.085, t), cm, seg=22, rows=20)
    group([body, cap, stem] + leaves, rot=(0, 90, 42))


def pepper(color, color2, r=1.0, h=1.0, lobes=4, seed=0.0, blocky=0.5, stem='#4f8f34'):
    mat = material('pepper', None, rough=0.18, sss=0.12, sss_color=(0.6, 0.6, 0.2), sss_scale=0.06, coat=0.75, coat_rough=0.06)
    prof = [(0.0, 0.66), (0.12, 0.66), (0.30, 0.78), (0.52, 0.80), (0.68, 0.64), (0.72, 0.36), (0.68, -0.05), (0.58, -0.50), (0.44, -0.86), (0.22, -1.02), (0.0, -0.98)]
    prof = [(a, lerp(b, b * 0.9, blocky)) for a, b in prof]
    a, b = rgb(color), rgb(color2)

    def shape(p, th, t):
        q = abs(math.cos(lobes / 2 * th + seed))
        k = 1 + 0.16 * (q ** 0.7 - 0.55) * smooth(0.03, 0.25, t)
        zz = p.z - 0.10 * (1 - q) * smooth(0.75, 1.0, t) * -1
        return (p.x * k * r, p.y * k * r, zz * h)

    def paint(p, th, t):
        q = abs(math.cos(lobes / 2 * th + seed))
        return mix(a, b, 0.55 * smooth(0.5, 0.0, q) + 0.2 * n3((math.cos(th), math.sin(th), p.z), 1.4, 3))
    g = green_mat('ps', stem, 0.4)
    body = lathe('pepper', prof, mat, seg=128, rows=130, shape=shape, paint=paint)
    z = 0.66 * lerp(1, 0.9, blocky) * h
    st = tube('pst', [(0, 0, z - 0.02), (0.01, 0, z + 0.16), (0.07, 0, z + 0.34), (0.17, 0, z + 0.46)], lambda t: 0.10 * (1.1 - 0.35 * math.sin(math.pi * t)) * (1.15 if t > 0.93 else 1), g, seg=24, rows=28)
    disc_ = lathe('pcap', [(0.0, 0.05), (0.12, 0.05), (0.22, 0.02), (0.26, -0.03)], g, rows=16, seg=48, shape=lambda p, th, t: (p.x * (1 + 0.12 * math.cos(6 * th)), p.y * (1 + 0.12 * math.cos(6 * th)), p.z))
    place(disc_, (0, 0, z + 0.03))
    return [body, st, disc_]


@food('green_pepper', elev=20)
def green_pepper():
    group(pepper('#2f8f2c', '#1f6e22', 0.86, 1.28, 4, 0.3, 0.2), loc=(-0.45, 0.25, 1.2), rot=(8, -12, 0))
    group(pepper('#3a9a34', '#257a28', 0.74, 1.10, 4, 1.0, 0.2), loc=(0.72, -0.55, 0.62), rot=(74, 6, -36))


@food('paprika', elev=20)
def paprika():
    group(pepper('#e2261c', '#b81712', 1.08, 1.02, 4, 0.5, 0.8), loc=(-0.52, 0.2, 0.95), rot=(8, -10, 0))
    group(pepper('#ffc21f', '#eda10c', 0.98, 0.94, 4, 1.2, 0.8), loc=(0.78, -0.50, 0.84), rot=(14, 14, 30))


@food('pumpkin', elev=26)
def pumpkin():
    skin = material('pskin', None, rough=0.42, sss=0.08, sss_color=(0.5, 0.7, 0.2), sss_scale=0.05, coat=0.35, coat_rough=0.2, bump=(18, 0.12))
    meat = material('pmeat', None, rough=0.48, sss=0.3, sss_color=(1.0, 0.6, 0.15), sss_scale=0.1, coat=0.15)
    prof = spline([(0.0, 0.56), (0.12, 0.57), (0.34, 0.68), (0.66, 0.68), (0.95, 0.46), (1.10, 0.08), (1.04, -0.30), (0.78, -0.60), (0.40, -0.72), (0.0, -0.70)], 80)
    a0, a1 = math.radians(-52), math.radians(242)  # 手前を切り欠いて、中を見せる
    n = 200
    dark, light, pale = rgb('#2f5d33'), rgb('#4b7f42'), rgb('#9dbb7a')

    def rib(th):
        return 1 + 0.055 * (abs(math.cos(5 * th)) ** 0.6 - 0.6)
    verts, cols = [], []
    for r, z in prof:
        for j in range(n):
            th = lerp(a0, a1, j / (n - 1))
            k = rib(th) if r > 0 else 1
            verts.append((r * k * math.cos(th), r * k * math.sin(th), z))
            q = abs(math.cos(5 * th))
            c = mix(light, dark, smooth(0.15, 0.7, q) + 0.25 * fbm((math.cos(th) * 2, math.sin(th) * 2, z * 2), 1.8, 3))
            cols.append(mix(c, pale, 0.5 * smooth(0.18, 0.02, q)))
    from studio import grid_faces
    obs = [mesh('pumpkin', verts, grid_faces(len(prof), n, close_v=False), skin, cols)]
    rnd = random.Random(2)
    o1, o2, o3 = rgb('#f79a1e'), rgb('#ffb73a'), rgb('#e27c12')
    # 種のまわりのわた。切り口のあいだから、皮の裏が見えないようにふさぐ
    obs.append(blob('wata', (0.02, 0.16, -0.14), (0.46, 0.34, 0.60), meat, 0.10, 3.0, 4, paint=lambda p, d: mix(o3, o1, 0.5 + 0.6 * n3((p.x * 5, p.y * 5, p.z * 5), 1, 2))))
    for th in (a0, a1):
        d = Vector((math.cos(th), math.sin(th), 0))
        k = rib(th)
        rows, m = 40, len(prof)
        vv, cc = [], []
        cen = (0.30, -0.04)
        for i in range(m):
            for j in range(rows):
                t = j / (rows - 1)
                r, z = lerp(cen[0], prof[i][0] * k, t), lerp(cen[1], prof[i][1], t)
                hollow = smooth(0.42, 0.22, t)
                nrm = Vector((-math.sin(th), math.cos(th), 0)) * (1 if th == a0 else -1)
                p = d * r + Vector((0, 0, z)) + nrm * (0.16 * hollow)
                vv.append(p)
                c = mix(o2, o1, smooth(0.35, 0.9, t))
                c = mix(c, o3, hollow * (0.7 + 0.5 * n3((r * 9, z * 9, 0), 1, 3)))
                c = mix(c, rgb('#dfe08a'), smooth(0.90, 0.95, t))
                cc.append(mix(c, dark, smooth(0.955, 0.975, t)))
        obs.append(mesh('pface', vv, grid_faces(m, rows, close_v=False), meat, cc))
        seeds = []
        for _ in range(9):
            r, z = rnd.uniform(0.12, 0.52), rnd.uniform(-0.26, 0.20)
            nrm = Vector((-math.sin(th), math.cos(th), 0)) * (1 if th == a0 else -1)
            seeds.append((d * r + Vector((0, 0, z)) + nrm * 0.10, (0.075, 0.03, 0.048), (rnd.uniform(-40, 40), rnd.uniform(-60, 60), math.degrees(th)), mix(rgb('#fbeec6'), rgb('#f3dc9e'), rnd.random())))
        obs.append(beads('seed', seeds, material('seed', None, rough=0.4, sss=0.2, coat=0.3), detail=3))
    st = tube('pst', [(0, 0, 0.54), (0.02, 0, 0.78), (0.10, 0.02, 0.98)], lambda t: lerp(0.17, 0.12, t) * (1.1 if t > 0.92 else 1), material('pstem', '#a9a468', rough=0.6), seg=30, rows=24, shape=lambda a, t: 1 + 0.10 * math.cos(5 * a))
    group(obs + [st], rot=(4, 0, 8))


@food('zucchini', elev=36)
def zucchini():
    mat = material('zuc', None, rough=0.28, sss=0.08, sss_color=(0.3, 0.8, 0.2), sss_scale=0.05, coat=0.5, coat_rough=0.12)
    d, l, p_ = rgb('#2f6b2a'), rgb('#4c8a38'), rgb('#a8c878')
    rad = round_ends(0.46, 0.09, 0.5)

    def paint(p, a, t, r):
        c = mix(d, l, 0.5 + 0.5 * math.cos(9 * a) * 0.8)
        return mix(c, p_, 0.55 * smooth(0.35, 0.9, n3((a * 2.2, t * 40, 0), 1.6, 3)))
    body = tube('zuc', [(-1.55, 0, 0), (-0.5, 0, 0.05), (0.5, 0, 0.05), (1.55, 0, 0)], lambda t: rad(t) * lerp(0.88, 1.05, t), mat, seg=96, rows=220, paint=paint)
    st = tube('zst', [(-1.42, 0, 0), (-1.65, 0, 0.0), (-1.86, 0, 0.03)], lambda t: lerp(0.26, 0.17, smooth(0, 0.6, t)), green_mat('zs', '#7da24e'), seg=26, rows=24, shape=lambda a, t: 1 + 0.12 * math.cos(5 * a))
    group([body, st], loc=(-0.05, 0.62, 0.46), rot=(0, 0, 33))
    sm = material('zsl', None, rough=0.3, sss=0.3, sss_color=(0.8, 0.9, 0.4), sss_scale=0.08, coat=0.35)

    def face(x, y, q, z):
        if q > 0.94:
            return d
        c = mix(rgb('#f3f2c6'), rgb('#dcE79a'.lower()), smooth(0.6, 0.93, q))
        th = math.atan2(y, x)
        for k in range(8):
            a = k / 8 * TAU
            e = ((q - 0.46) / 0.13) ** 2 + (((th - a + math.pi) % TAU - math.pi) / 0.16) ** 2
            if e < 1:
                return mix(rgb('#f8f5da'), rgb('#cfd68d'), smooth(0.4, 1, e))
        return c
    place(disc('zs1', 0.52, 0.17, sm, face), (0.10, -0.62, 0.085))
    place(disc('zs2', 0.52, 0.17, sm, face), (0.72, -0.36, 0.20), (12, 17, 40))


@food('bitter_melon', elev=46)
def bitter_melon():
    mat = material('goya', None, rough=0.3, sss=0.15, sss_color=(0.4, 0.9, 0.2), sss_scale=0.06, coat=0.5, coat_rough=0.12)
    d, l = rgb('#3a8a2c'), rgb('#7cc04a')
    rnd = random.Random(4)
    warts = []
    for i in range(34):
        for j in range(9):
            warts.append(((j + 0.5 * (i % 2)) / 9 * TAU + rnd.uniform(-0.12, 0.12), 0.05 + 0.90 * i / 33 + rnd.uniform(-0.008, 0.008), rnd.uniform(0.7, 1.25)))
    prof = lambda t: 0.52 * math.sin(math.pi * clamp(0.04 + 0.92 * t)) ** 0.62

    def bump(a, t):
        k = 0.0
        for wa, wt, w in warts:
            dt = (t - wt) * 7.4
            if abs(dt) > 0.32:
                continue
            da = (a - wa + math.pi) % TAU - math.pi
            k = max(k, w * math.exp(-(da * da / 0.055 + dt * dt / 0.010)))
        return k
    body = tube('goya', [(-1.85, 0, -0.05), (-0.7, 0, 0.12), (0.6, 0, 0.12), (1.9, 0, -0.08)], prof, mat, seg=110, rows=280, shape=lambda a, t: 1 + 0.20 * bump(a, t),
                paint=lambda p, a, t, r: mix(d, l, clamp(0.9 * bump(a, t))))
    st = tube('gst', [(-1.84, 0, -0.05), (-2.02, 0, -0.02), (-2.2, 0, 0.06)], 0.05, green_mat('gs', '#6a9a42'), seg=14, rows=14)
    group([body, st], rot=(0, 0, 42))


@food('okra', elev=46)
def okra():
    mat = material('okra', None, rough=0.45, sss=0.15, sss_color=(0.4, 0.9, 0.2), sss_scale=0.05, coat=0.15, sheen=0.3)
    d, l = rgb('#4c9a34'), rgb('#86c455')
    cap = green_mat('ocap', '#a3b765')

    def pod(ln, r):
        b = tube('okra', [(-ln / 2, 0, 0), (0, 0, 0.05), (ln / 2, 0, 0.0)], lambda t: r * (1 - t) ** 0.55 * (0.90 + 0.25 * math.sin(math.pi * clamp(t * 1.6))) + 0.012, mat, seg=80, rows=90,
                 shape=lambda a, t: 1 + 0.10 * abs(math.cos(2.5 * a)) ** 0.8, paint=lambda p, a, t, q: mix(d, l, 0.85 * abs(math.cos(2.5 * a)) ** 3))
        c = tube('ocap', [(-ln / 2 + 0.03, 0, 0), (-ln / 2 - 0.10, 0, 0), (-ln / 2 - 0.22, 0, 0), (-ln / 2 - 0.42, 0, 0.02)], lambda t: r * (1.12 - 0.72 * smooth(0.12, 0.6, t)), cap, seg=40, rows=30)
        return [b, c]
    group(pod(2.3, 0.34), loc=(-0.35, 0.45, 0.33), rot=(0, 0, 38))
    group(pod(2.2, 0.32), loc=(0.02, -0.10, 0.33), rot=(0, 0, 46))
    sm = material('osl', None, rough=0.35, sss=0.3, coat=0.4)

    def face(x, y, q, z):
        th = math.atan2(y, x)
        if q > 0.86:
            return mix(d, l, 0.4)
        k = abs(((th / TAU * 5 + 0.25) % 1.0) - 0.5) * 2
        if q < 0.70 and q > 0.16 and k < 0.72:
            e = ((q - 0.45) / 0.15) ** 2 + (k / 0.36) ** 2
            return rgb('#f7f6de') if e < 1 else rgb('#a9cf77')
        return rgb('#dff0b8')
    for i, (x, y, rot) in enumerate([(0.55, -1.02, (0, 0, 10)), (1.10, -0.62, (14, 10, 40))]):
        place(disc('os', 0.36, 0.16, sm, face, shape=lambda th: 1 + 0.07 * math.cos(5 * th)), (x, y, 0.08 + 0.07 * i), rot)


@food('asparagus', elev=50)
def asparagus():
    mat = material('aspara', None, rough=0.36, sss=0.2, sss_color=(0.5, 0.9, 0.3), sss_scale=0.06, coat=0.3)
    w, g, d, pu = rgb('#e9f2c8'), rgb('#79b84a'), rgb('#4f9a3c'), rgb('#6d7a58')
    obs = []
    rnd = random.Random(2)
    for k, (y, z, ln) in enumerate([(-0.34, 0.16, 3.4), (0.0, 0.17, 3.6), (0.34, 0.16, 3.4), (-0.16, 0.45, 3.4), (0.18, 0.46, 3.5)]):
        r = 0.155
        col = lambda t: mix(mix(w, g, smooth(0.0, 0.28, t)), d, smooth(0.45, 0.95, t))
        obs.append(place(tubes('as', [([(-ln / 2, 0, 0), (-ln / 4, 0, 0.01), (ln / 4, 0, 0), (ln / 2, 0, 0)], lambda t: r * (1.0 - 0.18 * t) * (1 if t < 0.93 else max(0.05, (1 - t) / 0.07) ** 0.6), col)], mat, seg=28, rows=90), (0, y, z)))
        sc = []
        for i in range(34):
            tip = i >= 10
            t = lerp(0.80, 0.985, ((i - 10) / 23)) if tip else 0.16 + 0.075 * i
            a = i * 2.4
            rr = r * (1 - 0.18 * t) * (1.0 if t < 0.9 else 1 - 0.55 * (t - 0.9) / 0.1)
            s = 0.085 if tip else 0.075
            sc.append(((lerp(-ln / 2, ln / 2, t), rr * math.cos(a) * 0.98, rr * math.sin(a) * 0.98), (0.15 if tip else 0.14, s * abs(math.sin(a)) + 0.03, s * abs(math.cos(a)) + 0.03), None, mix(d, pu, 0.35 + 0.35 * rnd.random())))
        obs.append(place(beads('sc', sc, mat, detail=2), (0, y, z)))
    group(obs, rot=(0, 0, 45))


@food('corn', elev=42)
def corn():
    km = material('corn', None, rough=0.22, sss=0.3, sss_color=(1.0, 0.7, 0.15), sss_scale=0.06, coat=0.6, coat_rough=0.08)
    rnd = random.Random(5)
    items = []
    n, m = 15, 34
    for i in range(m):
        t = i / (m - 1)
        r = 0.52 * (math.sin(math.pi * clamp(0.30 + 0.66 * t)) ** 0.75)
        for j in range(n):
            a = j / n * TAU + 0.02 * i
            x = lerp(-1.25, 1.45, t)
            items.append(((x, r * math.cos(a), r * math.sin(a)), (0.052, 0.112 * (r / 0.52) + 0.012, 0.112 * (r / 0.52) + 0.012), (math.degrees(a), 0, 0), mix(rgb('#ffd23c'), rgb('#f7b81e'), rnd.random())))
    cob = beads('corn', items, km, detail=2)
    core = tube('core', [(-1.3, 0, 0), (0, 0, 0), (1.48, 0, 0)], lambda t: 0.50 * math.sin(math.pi * clamp(0.30 + 0.66 * t)) ** 0.75, material('cc', '#f3c545', rough=0.5), seg=40, rows=40)
    m_ = leaf_mat('husk', 0.45)
    g1, g2 = rgb('#7dbb4c'), rgb('#b4da80')
    husk = []
    for k, (a, out, ln) in enumerate([(196, 0.50, 0.75), (232, 0.62, 1.0), (285, 0.60, 1.05), (338, 0.55, 1.0), (15, 0.50, 0.8)]):
        q = math.radians(a)
        d, s = Vector((0, math.cos(q), math.sin(q))), Vector((0, -math.sin(q), math.cos(q)))
        line = [Vector((-1.78, 0, 0)) + d * 0.10, Vector((-1.40, 0, 0)) + d * 0.44, Vector((-1.40 + 0.75 * ln, 0, 0)) + d * (0.56 + out * 0.30), Vector((-1.40 + 1.45 * ln, 0, 0)) + d * (0.62 + out * 0.85), Vector((-1.40 + 1.95 * ln, 0, 0)) + d * (0.60 + out * 1.35)]
        husk.append(strip_leaf('husk', line, lambda u: 0.46 * math.sin(math.pi * clamp(0.22 + 0.76 * u)) ** 0.8 + 0.01, m_, s, fold=-0.30, thick=0.025, nu=40, nv=13,
                               paint=lambda p, u, v: mix(g1, g2, 0.5 + 0.5 * math.cos(v * 40) * 0.7)))
    st = tube('cs', [(-1.65, 0, 0), (-1.95, 0, 0), (-2.1, 0, 0)], 0.15, green_mat('cst', '#a9cf7c'), seg=24, rows=12)
    group([cob, core, st] + husk, rot=(20, 0, 42))


@food('cherry_tomato', elev=26)
def cherry_tomato():
    for k, (x, y, r, rot) in enumerate([(-0.62, 0.30, 0.74, (10, -10, 10)), (0.72, 0.42, 0.72, (14, 14, 50)), (0.12, -0.72, 0.76, (34, 6, 100))]):
        body = tomato_body(1.0, '#f0502e', '#dc2a1b', seed=k * 2.0, lobes=0.012)
        group([body] + calyx(1.0, 5, seed=k + 3, spread=0.98, z=0.725), loc=(x, y, r * 0.95), rot=rot, scale=r)
        for o in [body]:
            o.scale = (0.97, 0.97, 1.16)


@food('avocado', elev=40)
def avocado():
    sk = material('avsk', None, rough=0.55, spec=0.4, bump=(16, 0.8), coat=0.1)
    fl = material('avfl', None, rough=0.35, sss=0.25, sss_color=(0.8, 0.9, 0.3), sss_scale=0.08, coat=0.3)
    prof = lambda th: 1.0 + 0.30 * smooth(0.2, 1.0, math.cos(th - math.pi / 2)) - 0.10 * abs(math.cos(th)) ** 2
    dk = [rgb('#2f3b24'), rgb('#465832')]

    def whole(loc, rot):
        def shape(p, d):
            up = smooth(-0.3, 1.0, d.z)
            return (p.x * (1 - 0.34 * up), p.y * (1 - 0.34 * up), p.z * (1 + 0.18 * up))
        return place(blob('av', (0, 0, 0), (0.88, 0.88, 1.02), sk, 0.012, 5, 2, shape=shape, paint=lambda p, d: mix(dk[0], dk[1], 0.5 + 0.9 * fbm(d, 6, 1)), detail=6), loc, rot)
    whole((-0.55, 0.62, 0.86), (0, -66, 24))

    def face(x, y, q, z):
        if q > 0.955:
            return dk[0]
        c = mix(rgb('#f4eb9c'), rgb('#cfe07a'), smooth(0.45, 0.78, q))
        return mix(c, rgb('#8fbf4f'), smooth(0.76, 0.95, q))
    cut = disc('avc', 0.92, 0.5, fl, face, bevel=0.10, shape=prof, rings=60, seg=160)
    # 裏は丸い皮
    for v in cut.data.vertices:
        if v.co.z < 0.2:
            r = math.hypot(v.co.x, v.co.y)
            v.co.z = 0.2 - 0.62 * math.sqrt(max(0.0, 1 - (r / 1.32) ** 2)) * smooth(1.25, 0.6, r) if r < 1.25 else v.co.z
    pit = material('pit', None, rough=0.28, coat=0.5, coat_rough=0.1)
    seed = blob('pit', (0, -0.16, 0.24), (0.40, 0.42, 0.34), pit, 0.02, 2, 3, paint=lambda p, d: mix(rgb('#8a5229'), rgb('#6b3b1b'), 0.5 + 0.8 * fbm(d, 3, 4)))
    group([cut, seed], loc=(0.48, -0.62, 0.62), rot=(24, 6, -30))


@food('banana', elev=34)
def banana():
    mat = material('banana', None, rough=0.4, sss=0.2, sss_color=(1.0, 0.8, 0.2), sss_scale=0.08, coat=0.25, coat_rough=0.22)
    y, g, br = rgb('#ffd43a'), rgb('#c9c84a'), rgb('#6b4a22')
    obs = []
    for k, yaw in enumerate((-20, 2, 24)):
        def paint(p, a, t, r):
            c = mix(y, rgb('#f5bd22'), 0.35 * smooth(0.5, 1.0, abs(math.cos(2.5 * a))) + 0.12 * n3((a, t * 6, k), 1, 1))
            c = mix(c, g, smooth(0.20, 0.06, t))
            return mix(c, br, smooth(0.955, 0.985, t))
        rad = lambda t: 0.33 * (0.42 + 0.58 * smooth(0.04, 0.26, t)) * (1 - 0.62 * smooth(0.80, 0.985, t))
        ob = tube('banana', [(-1.55, 0, 1.02), (-1.32, 0, 0.62), (-0.75, 0, 0.12), (0.15, 0, -0.10), (1.0, 0, 0.14), (1.5, 0, 0.60)], rad, mat, seg=60, rows=150, paint=paint,
                  shape=lambda a, t: 1 + 0.05 * math.cos(5 * a))
        ob.data.transform(__import__('mathutils').Matrix.Translation((1.5, 0, 0)))
        obs.append(place(ob, (0, 0, 0), (yaw * 0.9, 0, yaw)))
    crown = blob('crown', (0.0, 0, 1.02), (0.17, 0.26, 0.16), mat, 0.12, 2, 1, paint=lambda p, d: mix(rgb('#8a6a2c'), rgb('#c0b048'), smooth(0.3, -0.8, d.z)))
    group(obs + [crown], loc=(0, 0, 0.45), rot=(0, 0, -14))


@food('lemon', elev=30)
def lemon():
    mat = material('lemon', None, rough=0.34, sss=0.2, sss_color=(1.0, 0.85, 0.2), sss_scale=0.08, coat=0.4, coat_rough=0.14, bump=(34, 0.25))
    y, o = rgb('#ffd91f'), rgb('#f5bf12')
    prof = [(0.0, 1.30), (0.10, 1.26), (0.17, 1.12), (0.42, 0.90), (0.72, 0.52), (0.84, 0.05), (0.76, -0.42), (0.48, -0.82), (0.20, -1.02), (0.11, -1.14), (0.0, -1.18)]
    place(lathe('lemon', prof, mat, paint=lambda p, th, t: mix(y, o, 0.4 + 0.6 * n3((math.cos(th), math.sin(th), p.z), 1.3, 2))), (-0.35, 0.50, 0.82), (0, 78, 24))
    sm = material('lslice', None, rough=0.2, sss=0.4, sss_color=(1.0, 0.9, 0.3), sss_scale=0.08, coat=0.7, coat_rough=0.08)

    def face(x, y_, q, z):
        if q > 0.93:
            return y
        if q > 0.82:
            return rgb('#fdf6d2')
        k = abs(((math.atan2(y_, x) / TAU * 9) % 1.0) - 0.5) * 2
        gap = 0.075 / max(q, 0.09)
        if q < 0.10 or k > 1 - gap:
            return rgb('#fdf4c0')
        return mix(rgb('#ffe75a'), rgb('#fbd42c'), 0.5 + 0.5 * n3((x * 9, y_ * 9, 0), 1.0, 3))
    place(disc('ls', 0.80, 0.20, sm, face, rings=80, seg=200), (0.62, -0.62, 0.48), (40, 14, 0))


# ---------------------------------------------------------------- 豆・もやし・ブロッコリー

@food('broccoli', elev=22)
def broccoli():
    fm = material('broc', None, rough=0.6, sss=0.12, sss_color=(0.4, 0.8, 0.2), sss_scale=0.05, spec=0.3)
    sm = material('brocst', None, rough=0.4, sss=0.25, sss_color=(0.6, 0.9, 0.3), sss_scale=0.08, coat=0.15)
    rnd = random.Random(9)
    d, l = rgb('#2f7430'), rgb('#5da341')
    items, stems = [], []
    heads = [((0, 0, 1.32), 0.66)]
    for k in range(6):
        a = k / 6 * TAU + 0.3
        heads.append(((0.72 * math.cos(a), 0.72 * math.sin(a), 0.98 + 0.06 * (k % 2)), 0.50 + 0.04 * (k % 3)))
    for k in range(5):
        a = k / 5 * TAU + 0.05
        heads.append(((0.98 * math.cos(a), 0.98 * math.sin(a), 0.66), 0.33))
    for (cx, cy, cz), r in heads:
        n = int(620 * (r / 0.6) ** 2)
        for i in range(n):
            z = 1 - 1.45 * (i + 0.5) / n
            a = i * 2.399963
            q = math.sqrt(max(0, 1 - z * z))
            v = Vector((q * math.cos(a), q * math.sin(a), z))
            k = 1 + 0.13 * n3(v, 2.6, cx * 3) + rnd.uniform(-0.015, 0.02)
            s = rnd.uniform(0.040, 0.058) * (0.85 + 0.3 * r)
            items.append((Vector((cx, cy, cz)) + v * (r * k), (s, s, s), None, mix(d, l, clamp(0.35 + 0.45 * z + rnd.uniform(-0.22, 0.28)))))
        stems.append(([(0.08 * cx, 0.08 * cy, 0.10), (0.35 * cx, 0.35 * cy, 0.42), (cx * 0.92, cy * 0.92, cz)], lambda t, r=r: lerp(0.24, 0.30 * r / 0.6, t), rgb('#b7d88a')))
    trunk = tube('trunk', [(0, 0, -0.72), (0, 0, -0.2), (0, 0, 0.35)], lambda t: lerp(0.34, 0.42, t), sm, seg=48, rows=40, shape=lambda a, t: 1 + 0.05 * math.cos(6 * a),
                 paint=lambda p, a, t, r: mix(rgb('#dcecb4'), rgb('#a9cf78'), smooth(0.03, 0.10, t) * 0.8 + 0.2 * t))
    group([beads('florets', items, fm, detail=1), tubes('bst', stems, sm, seg=20, rows=14), trunk], rot=(8, 8, 0))


def pod(points, r, bulges, mat, col, col2, seg=40, rows=110, flat=0.62, amp=0.35):
    def rad(t):
        return r * (1 + amp * sum(math.exp(-((t - b) / 0.075) ** 2) for b in bulges)) * (math.sin(math.pi * clamp(0.03 + 0.94 * t)) ** 0.35)
    return tube('pod', points, rad, mat, seg=seg, rows=rows, shape=lambda a, t: 1 / math.sqrt((math.cos(a) / flat) ** 2 + math.sin(a) ** 2) if flat < 1 else 1,
                paint=lambda p, a, t, q: mix(col, col2, 0.4 + 0.5 * n3((math.cos(a), math.sin(a), t * 5), 1.4, 3)))


@food('green_beans', elev=50)
def green_beans():
    m = material('ingen', None, rough=0.34, sss=0.15, sss_color=(0.4, 0.9, 0.2), sss_scale=0.05, coat=0.35)
    rnd = random.Random(3)
    for k, (y, z, yaw) in enumerate([(-0.52, 0.13, 40), (-0.24, 0.13, 46), (0.04, 0.13, 42), (0.34, 0.13, 48), (-0.36, 0.36, 50), (-0.06, 0.37, 38), (0.24, 0.36, 44), (-0.10, 0.58, 47)]):
        c = rnd.uniform(-0.18, 0.18)
        ln = rnd.uniform(1.55, 1.8)
        b = pod([(-ln, 0, 0), (-ln * 0.4, c * 0.7, 0), (ln * 0.4, c, 0), (ln * 0.96, c * 0.3, 0)], 0.115, [0.2, 0.33, 0.46, 0.59, 0.72, 0.84], m, rgb('#4b9b35'), rgb('#6cb748'), flat=0.95, amp=0.10)
        s = tube('is', [(-ln + 0.03, 0, 0), (-ln - 0.12, 0, 0.01), (-ln - 0.22, 0.02, 0.03)], 0.04, green_mat('ist', '#8cc060'), seg=10, rows=10)
        q = math.radians(yaw)
        group([b, s], loc=(-y * math.sin(q), y * math.cos(q), z), rot=(0, 0, yaw))


@food('edamame', elev=44)
def edamame():
    m = material('eda', None, rough=0.55, sss=0.15, sss_color=(0.4, 0.9, 0.2), sss_scale=0.05, sheen=0.5)
    for k, (x, y, z, rot) in enumerate([(-0.45, 0.55, 0.26, (8, 0, 24)), (0.55, 0.35, 0.30, (0, 0, -32)), (-0.25, -0.42, 0.34, (0, 4, 8)), (0.35, -0.95, 0.24, (0, 0, 34))]):
        p = pod([(-1.12, 0, 0.0), (-0.4, 0.10, 0.02), (0.4, 0.10, 0.02), (1.15, -0.05, 0)], 0.255, [0.24, 0.50, 0.75], m, rgb('#5ea33c'), rgb('#83bf55'), flat=0.66, amp=0.42)
        s = tube('es', [(-1.10, 0, 0), (-1.28, 0.02, 0.02), (-1.42, 0.08, 0.05)], 0.045, green_mat('est', '#8a9a52'), seg=10, rows=10)
        group([p, s], loc=(x, y, z), rot=rot)
    bm_ = material('mame', '#a6d468', rough=0.25, sss=0.3, sss_color=(0.6, 0.9, 0.3), sss_scale=0.06, coat=0.5)
    for x, y, r in ((1.15, -0.55, 20), (1.32, -0.98, 70)):
        place(blob('mame', (0, 0, 0), (0.24, 0.17, 0.17), bm_), (x, y, 0.16), (0, 0, r))


@food('bean_sprouts', elev=40, light=0.80)
def bean_sprouts():
    rnd = random.Random(8)
    m = material('moyashi', None, rough=0.25, sss=0.4, sss_color=(0.95, 0.9, 0.7), sss_scale=0.08, coat=0.5, coat_rough=0.12)
    items, heads = [], []
    w, y = rgb('#fbf9ec'), rgb('#f2e3a4')
    for k in range(62):
        a = rnd.uniform(0, TAU)
        q = 1.05 * math.sqrt(rnd.random())
        lay = (1 - q / 1.1)
        c = Vector((q * math.cos(a) * 1.15, q * math.sin(a) * 0.85, 0.08 + rnd.random() * 0.80 * lay))
        yaw = rnd.uniform(0, TAU)
        d = Vector((math.cos(yaw), math.sin(yaw), rnd.uniform(-0.18, 0.18)))
        s = Vector((-math.sin(yaw), math.cos(yaw), 0)) * rnd.uniform(-0.32, 0.32)
        ln = rnd.uniform(0.45, 0.62)
        p0, p3 = c - d * ln, c + d * ln
        items.append(([p0 - d * 0.16, p0, c + s, p3], lambda t: 0.062 * (0.32 + 0.68 * smooth(0.05, 0.25, t)), lambda t: mix(rgb('#e8d9ae'), w, smooth(0.05, 0.22, t))))
        heads.append((p3 + d * 0.03, (0.105, 0.078, 0.078), (0, 0, math.degrees(yaw)), mix(y, rgb('#e6cf72'), rnd.random())))
    tubes('moyashi', items, m, seg=12, rows=20)
    beads('mameh', heads, m, detail=2)


@food('bamboo_shoot', elev=34)
def bamboo_shoot():
    m = material('takenoko', None, rough=0.42, sss=0.3, sss_color=(1.0, 0.85, 0.5), sss_scale=0.1, coat=0.2)
    a, b = rgb('#f6e6ae'), rgb('#dfc27a')
    prof = lambda z: 0.72 * (1 - smooth(-1.0, 1.55, z) * 0.93) ** 0.8

    def whole(loc, rot, sc=1.0):
        rows = [(prof(z) * (1 + 0.05 * (((z + 1.2) * 4.2) % 1.0)), z) for z in [lerp(1.52, -1.0, i / 199) for i in range(200)]]
        ob = lathe('tk', [(0, 1.56)] + rows + [(0, -1.0)], m, seg=90, smoothen=False,
                   paint=lambda p, th, t: mix(a, b, 0.75 * smooth(0.72, 1.0, ((p.z + 1.2) * 4.2) % 1.0) + 0.15 * math.cos(th * 22)))
        return place(ob, loc, rot, sc)
    whole((-0.45, 0.45, 0.66), (0, 72, 28))
    # 縦に切った面：くしの形の空洞
    n, mm = 150, 40
    vv, cc = [], []
    for i in range(n):
        z = lerp(1.54, -1.0, i / (n - 1))
        r = prof(z)
        for j in range(mm):
            s = (j / (mm - 1) - 0.5) * 2
            comb = smooth(0.78, 0.66, abs(s)) * smooth(-0.95, -0.75, z) * smooth(1.32, 1.05, z)
            tooth = smooth(0.30, 0.42, abs((((z + 1) * 4.6) % 1.0) - 0.5) * 2)
            deep = comb * tooth
            vv.append((s * r, 0.10 * deep, z))
            cc.append(mix(mix(a, rgb('#fbf0c8'), 0.6), rgb('#cfae62'), deep * 0.9))
    from studio import grid_faces
    face = mesh('tkf', vv, grid_faces(n, mm, close_v=False), m, cc)
    back = sheet('tkb', lambda u, v: (prof(lerp(1.54, -1.0, u)) * math.cos(math.pi * v), prof(lerp(1.54, -1.0, u)) * math.sin(math.pi * v), lerp(1.54, -1.0, u)), m, 80, 40, 0.0, lambda p, u, v: a)
    bot = disc('tkd', 0.70, 0.04, m, lambda x, y, q, z: b)
    group([face, back, place(bot, (0, 0.0, -1.0))], loc=(0.42, -0.62, 0.50), rot=(-62, 0, -52), scale=0.92)


@food('nagaimo', elev=44, light=0.9)
def nagaimo():
    m = material('nagaimo', None, rough=0.55, sss=0.2, sss_color=(0.95, 0.8, 0.55), sss_scale=0.08, spec=0.3, bump=(20, 0.25))
    a, b = rgb('#e8d3a6'), rgb('#b3925f')
    rnd = random.Random(1)
    dots = [(rnd.uniform(0, TAU), rnd.random()) for _ in range(150)]

    def paint(p, q, t, r):
        k = 0.0
        for da, dt in dots:
            if abs(t - dt) < 0.012:
                e = (((q - da + math.pi) % TAU - math.pi) / 0.09) ** 2 + ((t - dt) / 0.0055) ** 2
                k = max(k, math.exp(-e))
        return mix(mix(a, rgb('#d9bd88'), 0.5 + 0.5 * n3((math.cos(q), math.sin(q), t * 7), 1.5, 2)), b, k * 0.85)
    body = tube('ng', [(-1.75, 0, 0), (-0.6, 0, 0.06), (0.6, 0, -0.02), (1.55, 0, 0)], lambda t: 0.44 * (0.55 + 0.45 * smooth(0.0, 0.14, t)), m, seg=72, rows=260, paint=paint, shape=lambda q, t: 1 + 0.05 * n3((math.cos(q), math.sin(q), t * 6), 1.2, 4))
    fm = material('ngf', None, rough=0.3, sss=0.4, sss_color=(0.95, 0.92, 0.85), sss_scale=0.1, coat=0.5)
    f = lambda x, y, q, z: a if q > 0.95 else mix(rgb('#fdfcf6'), rgb('#eee9da'), smooth(0.6, 0.95, q))
    face = place(disc('ngface', 0.445, 0.05, fm, f), (1.56, 0, 0), (0, 90, 0))
    group([body, face], loc=(-0.1, 0.35, 0.44), rot=(0, 0, -40))
    place(disc('ngs', 0.44, 0.16, fm, f), (-0.15, -1.0, 0.08))
    place(disc('ngs', 0.44, 0.16, fm, f), (-0.66, -0.72, 0.18), (12, -14, 0))


# ---------------------------------------------------------------- きのこ

def mushroom(cap_r, cap_h, stem_r, stem_h, cap, cap2, stem_c, mat, seed=0.0, star=False, bend=0.0, flat=0.0):
    """かさが上のきのこ。かさの下のひだと軸つき。"""
    prof = [(0.0, cap_h), (cap_r * 0.42, cap_h * (0.94 - flat * 0.1)), (cap_r * 0.78, cap_h * 0.66), (cap_r * 0.97, cap_h * 0.22), (cap_r * 1.0, 0.0), (cap_r * 0.93, -cap_h * 0.13), (cap_r * 0.80, -cap_h * 0.08),
            (cap_r * 0.4, cap_h * 0.05), (0.0, cap_h * 0.08)]
    c1, c2, sc = rgb(cap), rgb(cap2), rgb(stem_c)

    def starmask(x, y):
        k = 0.0
        for i in range(3):
            a = i / 3 * math.pi + 0.25
            u, v = x * math.cos(a) + y * math.sin(a), -x * math.sin(a) + y * math.cos(a)
            w = 0.085 * cap_r * (1 - (abs(u) / (cap_r * 0.74)) ** 2) if abs(u) < cap_r * 0.74 else 0
            k = max(k, smooth(w, w * 0.55, abs(v)) if w > 0 else 0)
        return k

    def shape(p, th, t):
        z = p.z
        if star and t < 0.5:
            z -= 0.09 * cap_r * starmask(p.x, p.y)
        k = 1 + 0.03 * n3((math.cos(th), math.sin(th), seed), 1.6, seed)
        return (p.x * k, p.y * k, z)

    def paint(p, th, t):
        if t > 0.60:
            return mix(rgb('#efe3cc'), rgb('#cdb693'), 0.5 + 0.5 * math.cos(th * 46))
        c = mix(c1, c2, smooth(0.10, 0.55, t) * 0.8 + 0.4 * fbm((p.x * 2 / cap_r, p.y * 2 / cap_r, 0), 1.5, seed))
        return mix(c, rgb('#fbf3e0'), starmask(p.x, p.y)) if star and t < 0.5 else c
    capo = lathe('cap', prof, mat, seg=140, rows=130, shape=shape, paint=paint)
    st = tube('stem', [(0, 0, cap_h * 0.12), (bend * 0.3, 0, -stem_h * 0.5), (bend, 0, -stem_h)], lambda t: stem_r * (1 + 0.18 * t ** 3), mat, seg=32, rows=30,
              paint=lambda p, a, t, r: mix(sc, rgb('#c9b48f'), 0.35 * t + 0.15 * n3((a, t * 4, 0), 2, 1)))
    return [capo, st]


@food('shiitake', elev=36)
def shiitake():
    m = material('shiitake', None, rough=0.5, sss=0.12, sss_color=(0.9, 0.6, 0.4), sss_scale=0.06, spec=0.35, coat=0.1)
    group(mushroom(1.02, 0.62, 0.22, 0.62, '#8f5f3c', '#6f4527', '#f1e6cf', m, 2, star=True), loc=(-0.40, 0.42, 0.72), rot=(16, -10, 10))
    group(mushroom(0.78, 0.50, 0.19, 0.72, '#9b6a45', '#754a2b', '#f1e6cf', m, 5), loc=(0.86, -0.52, 0.52), rot=(-104, 0, 38))


@food('shimeji', elev=22)
def shimeji():
    m = material('shimeji', None, rough=0.45, sss=0.25, sss_color=(0.9, 0.75, 0.6), sss_scale=0.08, spec=0.4, coat=0.15)
    rnd = random.Random(12)
    spots = [(0, -0.1, 1.55), (-0.52, 0.05, 1.42), (0.52, 0.02, 1.45), (0.22, 0.48, 1.62), (-0.30, 0.50, 1.55), (-0.86, -0.12, 1.12), (0.88, -0.10, 1.15), (-0.22, -0.52, 1.18), (0.30, -0.55, 1.20), (-0.62, -0.50, 0.92),
             (0.70, -0.52, 0.95), (0.02, -0.78, 0.86), (0.80, 0.40, 1.30), (-0.80, 0.42, 1.25)]
    for k, (x, y, z) in enumerate(spots):
        r = rnd.uniform(0.27, 0.36)
        prof = [(0.0, 0.62 * r), (0.45 * r, 0.56 * r), (0.85 * r, 0.30 * r), (1.0 * r, 0.0), (0.92 * r, -0.14 * r), (0.4 * r, -0.05 * r), (0.0, -0.05 * r)]
        a, b = rgb('#a98866'), rgb('#7f6147')
        c = lathe('sc', prof, m, seg=48, rows=36, paint=lambda p, th, t, r=r, k=k: rgb('#f3ead8') if t > 0.72 else mix(mix(b, a, smooth(0.0, 0.5, t)), rgb('#d6bf9f'), 0.55 * smooth(0.35, 0.8, n3((p.x / r * 2.2, p.y / r * 2.2, k * 3.0), 1.6, k))))
        place(c, (x, y, z), (-y * 22, x * 22, 0))
        tube('ss', [(x, y, z), (x * 0.72, y * 0.72, z * 0.55), (x * 0.45, y * 0.45, 0.15)], lambda t, r=r: r * lerp(0.42, 0.66, t), m, seg=26, rows=24, paint=lambda p, q, t, rr: mix(rgb('#fbf6ea'), rgb('#e8dcc4'), t * 0.7))
    blob('base', (0, -0.05, 0.16), (0.68, 0.60, 0.30), m, 0.10, 2.5, 3, paint=lambda p, d: mix(rgb('#f1e8d5'), rgb('#cdb894'), smooth(0.2, -0.8, d.z)))


@food('enoki', elev=22, light=0.84)
def enoki():
    m = material('enoki', None, rough=0.4, sss=0.4, sss_color=(0.95, 0.9, 0.75), sss_scale=0.08, coat=0.2)
    rnd = random.Random(2)
    items, caps = [], []
    for k in range(80):
        a = k * 2.39996
        q = math.sqrt((k + 0.5) / 80)
        x0, y0 = 0.42 * q * math.cos(a), 0.36 * q * math.sin(a)
        x1, y1 = 0.92 * q * math.cos(a) + rnd.uniform(-0.05, 0.05), 0.78 * q * math.sin(a) + rnd.uniform(-0.05, 0.05)
        z1 = 2.15 - 0.55 * q * q + rnd.uniform(-0.12, 0.10)
        items.append(([(x0, y0, 0.25), (x0 * 1.1, y0 * 1.1, 0.8), (lerp(x0, x1, 0.7), lerp(y0, y1, 0.7), 1.4), (x1, y1, z1)], 0.042, lambda t: mix(rgb('#ead9ae'), rgb('#fdfaf0'), smooth(0.0, 0.35, t))))
        r = rnd.uniform(0.078, 0.115)
        caps.append(((x1, y1, z1), (r, r, r * 0.78), (y1 * -20, x1 * 20, 0), mix(rgb('#fdf9ec'), rgb('#f2e4c2'), rnd.random())))
    tubes('en', items, m, seg=10, rows=18)
    beads('enc', caps, m, detail=2)
    blob('enb', (0, 0, 0.22), (0.50, 0.44, 0.34), m, 0.06, 4, 1, paint=lambda p, d: mix(rgb('#f3e6c4'), rgb('#c9ac75'), smooth(0.2, -0.7, d.z)))


@food('eringi', elev=30, light=0.86)
def eringi():
    m = material('eringi', None, rough=0.45, sss=0.35, sss_color=(0.95, 0.85, 0.7), sss_scale=0.1, coat=0.12)
    a, b = rgb('#fbf5e8'), rgb('#b08c66')

    def one(loc, rot, s=1.0):
        prof = [(0.0, 1.30), (0.30, 1.29), (0.62, 1.20), (0.74, 1.05), (0.66, 0.93), (0.44, 0.78), (0.36, 0.45), (0.38, 0.0), (0.44, -0.55), (0.42, -0.95), (0.26, -1.18), (0.0, -1.22)]
        return place(lathe('eringi', prof, m, seg=90, rows=130, shape=lambda p, th, t: (p.x * (1 + 0.03 * math.cos(3 * th)) + 0.05 * p.z ** 2, p.y, p.z),
                           paint=lambda p, th, t: mix(mix(b, rgb('#c9a981'), 0.5 + 0.9 * fbm((p.x * 2, p.y * 2, 0), 2, 3)), a, smooth(1.06, 0.96, p.z) if t > 0.1 else 0.0)), loc, rot, s)
    one((-0.35, 0.40, 0.52), (0, 76, 40))
    one((0.42, -0.42, 0.46), (0, 80, 24), 0.86)


@food('maitake', elev=28)
def maitake():
    m = material('maitake', None, rough=0.6, sss=0.12, sss_color=(0.9, 0.7, 0.5), sss_scale=0.05, spec=0.3)
    a, b, w = rgb('#8d7259'), rgb('#64503d'), rgb('#efe4d0')
    rnd = random.Random(6)
    for k in range(34):
        t = k / 34
        az = k * 2.4
        el = lerp(8, 78, t)
        ln = lerp(1.18, 0.72, t) * rnd.uniform(0.92, 1.08)
        seed = k * 1.3

        def fn(u, v, ln=ln, seed=seed):
            s = (v - 0.5) * 2
            w_ = 0.10 + 0.56 * u ** 1.3
            z = 0.20 * u * u + 0.085 * u * math.sin(s * 5.5 + seed) - 0.12 * smooth(0.8, 1.0, u)
            return (u * ln * (1 - 0.10 * s * s), s * w_ * ln * 0.62, z)
        ob = sheet('mt', fn, m, 26, 27, 0.05, lambda p, u, v, seed=seed: mix(w, mix(mix(a, b, 0.5 + 0.8 * n3((u * 7, v * 4, seed), 1, 2)), rgb('#c9b294'), smooth(0.93, 1.0, u)), smooth(0.25, 0.6, u)))
        place(ob, (0, 0, 0.35), (0, -el, math.degrees(az)))
    blob('mtb', (0, 0, 0.22), (0.45, 0.42, 0.30), m, 0.1, 3, 1, paint=lambda p, d: w)


@food('myoga', elev=40)
def myoga():
    m = leaf_mat('myoga', 0.3, 0.25)
    a, b, w = rgb('#c64f72'), rgb('#e79aa6'), rgb('#f6ead0')

    def bud(loc, rot, sc=1.0):
        obs = [blob('mc', (0, 0, 0), (0.40, 0.40, 1.0), m, 0, 1, 0, shape=lambda p, d: (p.x * (1 - 0.45 * smooth(0, 1, d.z)), p.y * (1 - 0.45 * smooth(0, 1, d.z)), p.z), paint=lambda p, d: mix(w, b, smooth(-0.9, 0.2, d.z)))]
        for k in range(7):
            az, h = k * 2.4, 1.25 - 0.20 * (k // 2)

            def fn(u, v, az=az, h=h, k=k):
                s = (v - 0.5) * 2
                r = 0.46 * math.sin(math.pi * clamp(0.18 + 0.62 * u)) ** 0.7 + 0.02 * (7 - k) * 0.4
                q = az + s * 1.25 * (1 - 0.80 * smooth(0.35, 1.0, u))
                return (r * math.cos(q), r * math.sin(q), -0.98 + (h + 0.75) * u)
            obs.append(sheet('ml', fn, m, 36, 21, 0.03, lambda p, u, v: mix(mix(w, b, smooth(0.0, 0.35, u)), a, smooth(0.3, 0.95, u) * (0.65 + 0.35 * abs(math.cos(v * 14))))))
        return group(obs, loc, rot, sc)
    bud((-0.35, 0.42, 0.45), (0, 74, 36))
    bud((0.42, -0.48, 0.42), (0, 80, 14), 0.9)
