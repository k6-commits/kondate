"""食べものの形。1つの関数が1つの絵。名前は、画面の src/ui/art/<名前>.webp と同じ。"""
import math
import random

from mathutils import Vector

from studio import (TAU, clamp, disc, fbm, group, lathe, lerp, material, mix, n3, place, rgb, round_ends, sheet, smooth,
                    tube)

FOODS = {}


def food(name, **opts):
    """撮り方（elev: カメラの高さの角度、azim: 横の角度、fill: 画面に占める割合 など）を添えて登録する。"""
    def deco(fn):
        FOODS[name] = (fn, opts)
        return fn
    return deco


# ---------------------------------------------------------------- 共通の部品

def strip_leaf(name, line, width, mat, side, fold=0.15, thick=0.018, nu=28, nv=9, paint=None, wave=0.0, seed=0.0):
    """中心の線（3次元の点）に沿った、細い葉。side：葉の横の向き。fold：まんなかの折れ。"""
    from studio import spline
    pts = [Vector(p) for p in spline(line, nu)]
    side = Vector(side).normalized()

    def fn(u, v):
        i = min(int(round(u * (nu - 1))), nu - 1)
        s = (v - 0.5) * 2
        w = width(u)
        up = side.cross((pts[min(i + 1, nu - 1)] - pts[max(i - 1, 0)]).normalized())
        return pts[i] + side * (s * w) + up * (abs(s) * w * fold + wave * w * math.sin(u * 17 + seed) * s)
    return sheet(name, fn, mat, nu, nv, thick, paint)


def green_mat(name='green', color='#5d8f2f', rough=0.45):
    return material(name, color, rough=rough, sss=0.12, sss_color=(0.3, 0.8, 0.15), sss_scale=0.05, coat=0.15)


def tomato_body(r=1.0, top='#e0452a', base='#d2261a', seed=0.0, lobes=0.04):
    mat = material('tomato', None, rough=0.2, sss=0.22, sss_color=(1.0, 0.18, 0.08), sss_scale=0.12, coat=0.7, coat_rough=0.06)
    prof = [(0.0, 0.60), (0.12, 0.62), (0.30, 0.71), (0.52, 0.74), (0.74, 0.63), (0.91, 0.41), (0.99, 0.12), (0.985, -0.14), (0.90, -0.42), (0.72, -0.65),
            (0.48, -0.79), (0.22, -0.845), (0.0, -0.85)]
    a, b = rgb(top), rgb(base)

    def shape(p, th, t):
        w = smooth(0.02, 0.22, t) * (1 - 0.65 * smooth(0.45, 1.0, t))
        k = 1 + lobes * w * math.cos(5 * th + 0.5 + seed) + 0.5 * lobes * w * math.cos(3 * th + 1.7 + seed)
        return (p.x * k, p.y * k, p.z + 0.02 * math.cos(2 * th + seed) * w)

    def paint(p, th, t):
        k = smooth(0.42, 0.06, t) * 0.75 + 0.12 * fbm(p, 1.7, 3 + seed)
        return mix(b, a, k)
    ob = lathe('tomato', [(x * r, z * r) for x, z in prof], mat, seg=128, rows=110, paint=paint, shape=shape)
    return ob


def calyx(r=1.0, n=6, seed=1, spread=1.0, z=0.60):
    """トマトのへた。"""
    rnd = random.Random(seed)
    g = green_mat('calyx', '#4f8a2c')
    out = []
    for k in range(n):
        a = k / n * TAU + rnd.uniform(-0.12, 0.12)
        d, s = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
        ln = rnd.uniform(0.9, 1.08) * spread
        tip = rnd.uniform(0.0, 0.10)
        # 実の肩に沿って寝て、先だけ少し起きる
        line = [d * (q * ln * r) + Vector((0, 0, zz * r)) for q, zz in
                ((0.02, z + 0.045), (0.16, z + 0.075), (0.34, z + 0.155), (0.52, z + 0.165), (0.68, z + 0.10 + tip))]
        line = [p + s * (0.05 * r * math.sin(i * 0.8) * (1 if k % 2 else -1)) for i, p in enumerate(line)]
        out.append(strip_leaf('calyx', line, lambda u: r * 0.105 * (math.sin(math.pi * clamp(u * 0.86 + 0.14)) ** 0.8) * (1 - 0.35 * u), g, s,
                              fold=0.35, thick=0.028 * r))
    stem = tube('stem', [Vector((0, 0, (z + 0.0) * r)), Vector((0.02, 0.0, (z + 0.17) * r)), Vector((0.06 * r, 0.03 * r, (z + 0.28) * r)), Vector((0.15 * r, 0.05 * r, (z + 0.36) * r))],
                lambda t: r * lerp(0.062, 0.046, t) * (1.0 if t < 0.9 else 1.2), green_mat('stem', '#5c8a34'), seg=20, rows=24)
    return out + [stem]


@food('tomato', elev=24)
def tomato():
    obs = [tomato_body()] + calyx()
    group(obs, rot=(9, -8, 20))


# ---------------------------------------------------------------- きゅうり

def cucumber_body(length=3.4, r=0.40, bend=0.35, seed=3, bumps=120):
    rnd = random.Random(seed)
    mat = material('cucumber', None, rough=0.3, sss=0.1, sss_color=(0.25, 0.9, 0.15), sss_scale=0.05, coat=0.45, coat_rough=0.14)
    spots = [(rnd.uniform(0, TAU), rnd.uniform(0.07, 0.95), rnd.uniform(0.7, 1.2)) for _ in range(bumps)]
    dark, mid, light = rgb('#1f5a22'), rgb('#2f7a2b'), rgb('#8fbf4d')
    base = round_ends(r, 0.15, 0.55)

    def shape(a, t):
        k = 1 + 0.018 * math.cos(8 * a)
        for sa, st, sz in spots:
            dt = (t - st) * length / r
            if abs(dt) > 0.35:
                continue
            da = (a - sa + math.pi) % TAU - math.pi
            q = (da * da + dt * dt) / (0.0095 * sz)
            if q < 9:
                k += 0.048 * sz * math.exp(-q)
        return k

    def paint(p, a, t, rr):
        stripes = 0.5 + 0.5 * math.cos(8 * a + 0.8 * n3((a, t * 4, 0), 1.0, 2))
        tip = smooth(0.62, 1.0, t)
        c = mix(dark, mid, 0.35 + 0.35 * n3((math.cos(a), math.sin(a), t * 6), 1.4, 5))
        c = mix(c, light, clamp(stripes ** 3 * (0.18 + 0.55 * tip) + 0.25 * smooth(0.93, 1.0, t)))
        return c
    line = [(-length / 2, 0, 0), (-length / 6, 0, bend * 0.8), (length / 6, 0, bend * 0.85), (length / 2, 0, 0.05)]
    body = tube('cucumber', line, lambda t: base(t) * (1 - 0.10 * abs(t - 0.5)), mat, seg=112, rows=300, paint=paint, shape=shape)
    stem = tube('cstem', [(-length / 2 + 0.03, 0, 0.0), (-length / 2 - 0.10, 0, -0.03), (-length / 2 - 0.2, 0, -0.02)], lambda t: lerp(0.085, 0.06, t), green_mat('cs', '#6d9a45'), seg=18, rows=14)
    return [body, stem]


def cucumber_slice(r=0.42, thick=0.13, seed=1):
    rnd = random.Random(seed)
    mat = material('cslice', None, rough=0.25, sss=0.3, sss_color=(0.6, 0.9, 0.3), sss_scale=0.08, coat=0.5, coat_rough=0.12)
    rim, edge, flesh, core, seedc, seedl = rgb('#2c6f2a'), rgb('#a9d06a'), rgb('#d9edb0'), rgb('#e6f2c4'), rgb('#f6f6dc'), rgb('#b7d07c')
    seeds = []
    for k in range(3):
        for j in (-1, 0, 1):
            a = k / 3 * TAU + j * 0.36 + rnd.uniform(-0.05, 0.05)
            q = 0.50 if j else 0.40
            seeds.append((a, q + rnd.uniform(-0.02, 0.03)))

    def paint(x, y, q, z):
        if q > 0.955:
            return rim
        c = mix(flesh, edge, smooth(0.70, 0.95, q))
        c = mix(c, core, smooth(0.62, 0.25, q) * 0.8)
        th = math.atan2(y, x)
        # 三方に分かれた、種のまわりの半透明のところ
        lobe = 0.5 + 0.5 * math.cos(3 * th)
        c = mix(c, seedl, 0.55 * smooth(0.12, 0.3, q) * smooth(0.68, 0.5, q) * lobe)
        for a, sq in seeds:
            dx, dy = x / r - sq * math.cos(a), y / r - sq * math.sin(a)
            u, v = dx * math.cos(a) + dy * math.sin(a), -dx * math.sin(a) + dy * math.cos(a)
            e = (u / 0.125) ** 2 + (v / 0.052) ** 2
            if e < 1:
                return mix(seedc, seedl, smooth(0.55, 1.0, e) * 0.6)
        return c
    return disc('cslice', r, thick, mat, paint, rings=70, seg=160, bevel=0.25)


@food('cucumber', elev=36)
def cucumber():
    group(cucumber_body(3.1, 0.46, 0.30), loc=(-0.15, 0.62, 0.46), rot=(0, 0, 33))
    place(cucumber_slice(0.52, 0.17, 1), (0.05, -0.62, 0.085), (0, 0, 10))
    place(cucumber_slice(0.52, 0.17, 2), (0.66, -0.36, 0.20), (12, 17, 60))
