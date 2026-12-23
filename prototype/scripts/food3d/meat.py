"""肉・魚・卵・乳製品・豆腐。"""
import math
import random

from mathutils import Vector

from foods import food, strip_leaf
from studio import (TAU, beads, blob, box, clamp, disc, fbm, group, lathe, lerp, material, mesh, mix, n3, place, rgb,
                    round_ends, sheet, smooth, tube, tubes)
from veg import leaf, leaf_mat


# ---------------------------------------------------------------- 器

def bowl(r=1.0, h=0.62, outer='#35528a', inner='#f8f4ea', rim='#f8f4ea', band=None, deep=0.86, foot=0.42, z=0.0, name='bowl'):
    """茶わん・小鉢。底が z。外側の色 outer、内側の色 inner、ふちの線 rim、外側の帯 band。"""
    m = material(name, None, rough=0.18, coat=0.8, coat_rough=0.05, sss=0.05)
    w = 0.055 * r
    pts = [(0.0, h * (1 - deep)), (foot * r, h * (1 - deep) + 0.01), (0.72 * r, h * 0.36), (0.90 * r, h * 0.68), (r - w * 0.8, h * 0.97), (r - w * 0.35, h), (r, h * 0.97), (0.965 * r, h * 0.68), (0.80 * r, h * 0.32),
           (foot * 1.12 * r, h * 0.10), (foot * r, h * 0.06), (foot * r, 0.0), (foot * 0.86 * r, 0.0), (0.0, h * 0.03)]
    n = len(pts) - 1
    o, i, e = rgb(outer), rgb(inner), rgb(rim)
    b = rgb(band) if band else None

    def paint(p, th, t):
        k = t * n
        if k < 4.2:
            return i
        if k < 6.25:
            return e
        zz = (p.z - z) / h
        if b and 0.50 < zz < 0.72:
            return b
        return o
    ob = lathe(name, [(a, c + z) for a, c in pts], m, seg=120, rows=156, paint=paint)
    return ob


def plate(r=1.3, color='#f8f4ea', edge='#35528a', z=0.0, h=0.16):
    """平たい皿。"""
    m = material('plate', None, rough=0.16, coat=0.8, coat_rough=0.05, sss=0.05)
    c, e = rgb(color), rgb(edge)
    pts = [(0.0, 0.045), (0.55 * r, 0.045), (0.72 * r, 0.06), (0.86 * r, h * 0.72), (0.97 * r, h * 0.97), (r, h * 0.95), (0.985 * r, h * 0.86), (0.84 * r, h * 0.45), (0.62 * r, 0.0), (0.0, 0.0)]
    n = len(pts) - 1
    return lathe('plate', [(a, b + z) for a, b in pts], m, seg=128, rows=110, paint=lambda p, th, t: e if 3.55 < t * n < 5.4 else c)


# ---------------------------------------------------------------- 肉

def drumstick(scale=1.0, loc=(0, 0, 0), rot=(0, 0, 0), seed=0.0):
    m = material('chicken', None, rough=0.26, sss=0.16, sss_color=(1.0, 0.45, 0.15), sss_scale=0.10, coat=0.55, coat_rough=0.12, bump=(16, 0.28))
    a, b, c = rgb('#e08a35'), rgb('#b9591c'), rgb('#8a3a10')
    prof = [(0.0, 1.10), (0.30, 1.07), (0.62, 0.90), (0.80, 0.55), (0.80, 0.15), (0.66, -0.28), (0.42, -0.70), (0.26, -1.02), (0.215, -1.22), (0.20, -1.34), (0.10, -1.36), (0.0, -1.36)]

    def shape(p, th, t):
        k = 1 + 0.10 * n3((math.cos(th), math.sin(th), p.z * 0.8), 1.2, seed)
        return (p.x * k + 0.12 * p.z * p.z * 0.4, p.y * k * 0.90, p.z)

    def paint(p, th, t):
        q = fbm((p.x, p.y, p.z), 1.6, seed + 3)
        col = mix(a, b, clamp(0.45 + 0.9 * q))
        col = mix(col, c, 0.65 * smooth(0.25, 0.75, fbm((p.x, p.y, p.z), 2.6, seed + 9)))
        return mix(col, rgb('#d9a05a'), smooth(-1.0, -1.25, p.z) * 0.7)
    body = lathe('drum', prof, m, seg=110, rows=130, shape=shape, paint=paint)
    bm = material('bone', '#f6eedd', rough=0.35, sss=0.3, sss_color=(1.0, 0.85, 0.7), sss_scale=0.1, coat=0.3)
    off = 0.12 * 1.5 * 1.5 * 0.4
    shaft = tube('bone', [(off * 0.75, 0, -1.2), (off, 0, -1.5), (off * 1.2, 0, -1.72)], 0.115, bm, seg=28, rows=16)
    k1 = blob('k1', (off * 1.2 + 0.10, 0.0, -1.80), (0.155, 0.14, 0.15), bm)
    k2 = blob('k2', (off * 1.2 - 0.12, 0.0, -1.79), (0.155, 0.14, 0.15), bm)
    return group([body, shaft, k1, k2], loc, rot, scale)


@food('chicken', elev=30)
def chicken():
    drumstick(1.0, (0.30, 0.55, 0.80), (0, 64, 32), 5)
    drumstick(0.94, (-0.10, -0.62, 0.72), (6, 74, 18), 1)


def meat_slice(length, width, mat, paint, wave, seed, fold=0.0, thick=0.05, nu=90, nv=34, taper=0.12):
    """薄切り肉。長さの向きにゆるく波打つ。fold：まんなかで折り返す高さ。"""
    def fn(u, v):
        s = (v - 0.5) * 2
        w = width / 2 * (1 - taper * abs(2 * u - 1) ** 3) * (1 + 0.05 * n3((u * 4, seed, 0), 1, seed))
        x = (u - 0.5) * length
        z = wave * math.sin(u * math.pi * 3 + seed) + 0.045 * math.sin(s * 3 + u * 5 + seed) + 0.03 * n3((u * 5, s * 2, seed), 1, seed)
        return (x, s * w + 0.05 * math.sin(u * 6 + seed), z + fold * math.sin(math.pi * u))
    return sheet('slice', fn, mat, nu, nv, thick, paint)


@food('pork', elev=42)
def pork():
    m = material('pork', None, rough=0.32, sss=0.28, sss_color=(1.0, 0.45, 0.35), sss_scale=0.08, coat=0.4, coat_rough=0.15)
    lean, lean2, fat = rgb('#ef9a92'), rgb('#e2776f'), rgb('#fff1e6')

    def paint_(seed):
        def paint(p, u, v):
            q = v + 0.045 * math.sin(u * 7 + seed) + 0.03 * n3((u * 6, v * 3, seed), 1, seed)
            band = 0.0
            for c, w in ((0.0, 0.13), (0.36, 0.060), (0.63, 0.040), (0.98, 0.07)):
                band = max(band, smooth(w, w * 0.55, abs(q - c)))
            c = mix(lean, lean2, 0.5 + 0.7 * n3((u * 10, v * 9, seed), 1, seed + 2))
            return mix(c, fat, band)
        return paint
    for k, (x, y, z, yaw, tilt) in enumerate([(-0.10, 0.62, 0.42, 14, 24), (0.02, 0.10, 0.36, 10, 20), (-0.04, -0.44, 0.28, 16, 14)]):
        place(meat_slice(3.0, 1.05, m, paint_(k * 2.3), 0.085, k * 1.7, 0.10), (x, y, z), (tilt, 0, yaw))


@food('pork_cutlet', elev=44)
def pork_cutlet():
    m = material('cutlet', None, rough=0.3, sss=0.28, sss_color=(1.0, 0.45, 0.35), sss_scale=0.1, coat=0.45, coat_rough=0.14)
    lean, lean2, fat = rgb('#ee958c'), rgb('#e27a72'), rgb('#fff0e4')

    def outline(th):
        return 1.0 + 0.16 * math.cos(2 * th) + 0.10 * math.cos(3 * th + 0.8) - 0.05 * math.sin(th)

    def one(loc, rot, seed):
        def paint(x, y, q, z):
            th = math.atan2(y, x)
            rim = 0.80 + 0.10 * smooth(-0.3, 0.7, math.cos(th - 1.9)) * -1.0 + 0.08 * (1 - smooth(-0.3, 0.7, math.cos(th - 1.9)))
            c = mix(lean, lean2, 0.45 + 0.6 * n3((x * 3, y * 3, seed), 1, seed))
            vein = smooth(0.80, 0.97, 1 - abs(n3((x * 1.7, y * 1.7, seed + 4), 1.0, seed)))
            c = mix(c, fat, vein * 0.35)
            return mix(c, fat, smooth(rim - 0.02, rim + 0.03, q + 0.02 * n3((th * 3, 0, seed), 1, 1)))
        o = disc('cut', 1.1, 0.36, m, paint, rings=70, seg=150, bevel=0.40, shape=outline)
        return place(o, loc, rot, (1.16, 0.86, 1))
    one((-0.12, 0.30, 0.62), (14, -6, 20), 1)
    one((0.10, -0.34, 0.24), (4, 2, 14), 7)


@food('beef', elev=42)
def beef():
    m = material('beef', None, rough=0.3, sss=0.18, sss_color=(1.0, 0.2, 0.12), sss_scale=0.07, coat=0.45, coat_rough=0.14)
    lean, lean2, fat = rgb('#c93a33'), rgb('#a92925'), rgb('#ffe6d6')

    def paint_(seed):
        def paint(p, u, v):
            x, y = u * 7.0, v * 3.2
            vein = smooth(0.90, 0.985, 1 - abs(n3((x * 0.62, y * 1.25, seed), 1.0, seed))) * 0.80 + smooth(0.93, 0.99, 1 - abs(n3((x * 1.3, y * 2.2, seed + 5), 1.0, seed))) * 0.42
            c = mix(lean, lean2, 0.5 + 0.7 * n3((x, y, seed), 1, seed + 2))
            c = mix(c, fat, clamp(vein))
            return mix(c, fat, smooth(0.10, 0.04, v + 0.03 * n3((u * 7, 0, seed), 1, 3)))
        return paint
    for k, (x, y, z, yaw, tilt) in enumerate([(-0.12, 0.64, 0.46, 18, 26), (0.04, 0.10, 0.38, 9, 20), (-0.04, -0.46, 0.28, 16, 14)]):
        place(meat_slice(2.9, 1.10, m, paint_(k * 3.1), 0.10, k * 1.9 + 0.7, 0.10, taper=0.30), (x, y, z), (tilt, 0, yaw))


@food('ground', elev=32)
def ground():
    m = material('ground', None, rough=0.36, sss=0.25, sss_color=(1.0, 0.35, 0.25), sss_scale=0.06, coat=0.35, coat_rough=0.18)
    rnd = random.Random(4)
    a, b, w = rgb('#e27468'), rgb('#cc4f48'), rgb('#fbd9cc')
    items = []
    for k in range(230):
        q = math.sqrt(rnd.random())
        az = rnd.uniform(0, TAU)
        x, y = 1.18 * q * math.cos(az), 0.98 * q * math.sin(az)
        top = 0.92 * (1 - q ** 2.2)
        z = 0.08 + top * rnd.uniform(0.55, 1.0)
        yaw = rnd.gauss(0.5, 0.75)
        ln = rnd.uniform(0.22, 0.42)
        d = Vector((math.cos(yaw), math.sin(yaw), 0))
        s = Vector((-math.sin(yaw), math.cos(yaw), 0)) * rnd.uniform(-0.10, 0.10)
        slope = -1.6 * top * 0.5
        p = Vector((x, y, z))
        out = Vector((x, y, 0))
        dz = lambda v: slope * (v.dot(out)) / max(out.length, 0.2) * 0.6
        c = mix(a, b, rnd.random()) if rnd.random() < 0.80 else mix(a, w, 0.75)
        items.append(([p - d * ln + Vector((0, 0, dz(-d * ln))), p - d * ln * 0.3 + s, p + d * ln * 0.4 - s * 0.6, p + d * ln + Vector((0, 0, dz(d * ln)))], lambda t: 0.072 * (1 if 0.06 < t < 0.94 else 0.75), c))
    tubes('ground', items, m, seg=10, rows=13)
    blob('gb', (0, 0, 0.12), (1.12, 0.92, 0.66), m, 0.06, 3, 1, paint=lambda p, d: b)


@food('ham', elev=44)
def ham():
    m = material('ham', None, rough=0.28, sss=0.3, sss_color=(1.0, 0.45, 0.4), sss_scale=0.08, coat=0.45, coat_rough=0.12)
    a, b, w, rim = rgb('#f6a9a6'), rgb('#ee8c8c'), rgb('#ffe7de'), rgb('#e98d5c')

    def one(loc, rot, seed):
        def paint(x, y, q, z):
            c = mix(a, b, 0.5 + 0.7 * n3((x * 2.6, y * 2.6, seed), 1, seed))
            c = mix(c, w, 0.7 * smooth(0.45, 0.75, n3((x * 5, y * 5, seed + 3), 1.0, seed)))
            c = mix(c, w, 0.75 * smooth(0.90, 0.94, q))
            return mix(c, rim, smooth(0.965, 0.985, q))
        o = disc('ham', 1.0, 0.10, m, paint, rings=60, seg=130, bevel=0.45, shape=lambda th: 1 + 0.03 * math.cos(2 * th + seed) + 0.015 * math.cos(3 * th))
        for v in o.data.vertices:
            v.co.z += 0.10 * math.sin(v.co.x * 1.8 + seed) * v.co.y * 0.6 + 0.05 * (v.co.x ** 2 - v.co.y ** 2) * math.cos(seed)
        return place(o, loc, rot)
    one((-0.70, 0.50, 0.40), (20, -4, 0), 1)
    one((0.62, 0.38, 0.40), (18, 6, 30), 4)
    one((0.02, -0.38, 0.30), (13, 2, 60), 8)


@food('bacon', elev=44)
def bacon():
    m = material('bacon', None, rough=0.28, sss=0.25, sss_color=(1.0, 0.4, 0.25), sss_scale=0.06, coat=0.5, coat_rough=0.12)
    lean, dark, fat = rgb('#c8473a'), rgb('#96291f'), rgb('#ffe3c4')

    def one(y, z, seed, yaw):
        def fn(u, v):
            s = (v - 0.5) * 2
            return ((u - 0.5) * 3.3, s * 0.40 + 0.04 * math.sin(u * 9 + seed), 0.155 * math.sin(u * TAU * 2.6 + seed) + 0.04 * s * math.sin(u * 13 + seed))

        def paint(p, u, v):
            q = v + 0.035 * math.sin(u * 9 + seed) + 0.03 * n3((u * 9, v * 3, seed), 1, 1)
            band = 0.0
            for c, w in ((0.03, 0.10), (0.40, 0.085), (0.70, 0.05)):
                band = max(band, smooth(w, w * 0.6, abs(q - c)))
            c = mix(lean, dark, 0.5 + 0.8 * n3((u * 12, v * 6, seed), 1, 2))
            return mix(mix(c, fat, band), dark, smooth(0.95, 1.0, v) * 0.8)
        return place(sheet('bacon', fn, m, 130, 26, 0.055, paint), (0, y, z), (12, 0, yaw))
    one(0.62, 0.30, 0.0, 24)
    one(0.02, 0.28, 1.6, 20)
    one(-0.58, 0.26, 3.2, 25)


@food('sausage', elev=40)
def sausage():
    m = material('sausage', None, rough=0.18, sss=0.2, sss_color=(1.0, 0.35, 0.15), sss_scale=0.08, coat=0.8, coat_rough=0.06)
    a, b, cut = rgb('#c9512c'), rgb('#a83a1f'), rgb('#f0b596')

    def one(loc, yaw, bend, seed):
        rad = round_ends(0.34, 0.12, 0.5)

        def slits(a_, t):
            k = 0.0
            for i in range(4):
                c = 0.26 + 0.16 * i
                da = (a_ - 0.55 + math.pi) % TAU - math.pi
                dt = (t - c) - da * 0.035
                k = max(k, smooth(0.0165, 0.006, abs(dt)) * smooth(1.0, 0.75, abs(da)))
            return k
        body = tube('ss', [(-1.15, 0, 0), (-0.4, bend, 0.0), (0.4, bend, 0.0), (1.15, 0, 0)], rad, m, seg=90, rows=260, shape=lambda a_, t: 1 - 0.10 * slits(a_, t),
                    paint=lambda p, a_, t, r: mix(mix(a, b, 0.5 + 0.7 * n3((math.cos(a_), math.sin(a_), t * 5), 1.3, seed)), cut, slits(a_, t)))
        tips = [tube('st', [(s * 1.12, 0, 0), (s * 1.24, 0, 0.01), (s * 1.33, 0.02 * s, 0.03)], lambda t: lerp(0.075, 0.05, t) * (1.3 if t > 0.85 else 1), m, seg=16, rows=14, paint=lambda p, a_, t, r: b) for s in (-1, 1)]
        return group([body] + tips, loc, (0, 0, yaw))
    one((-0.10, 0.62, 0.34), 28, 0.16, 1)
    one((0.02, -0.05, 0.34), 22, 0.16, 3)
    one((0.18, -0.70, 0.34), 27, 0.16, 6)


# ---------------------------------------------------------------- 魚

def fillet(kind, loc=(0, 0, 0), rot=(0, 0, 0), seed=0.0, scale=1.0):
    """切り身。皮が手前のふちに見える。"""
    cols = {
        'salmon': ('#f58a55', '#ee6f3c', '#ffd9bd', '#8d99a0', '#5f6d78'),
        'white': ('#fdf1ea', '#f7dcd2', '#ffffff', '#b9b3a4', '#8d8778'),
        'yellowtail': ('#f3bfae', '#e79f90', '#fbe3d8', '#8fa3ad', '#4f6b7c'),
    }[kind]
    flesh, flesh2, line, skin, skin2 = [rgb(c) for c in cols]
    m = material('fillet', None, rough=0.26, sss=0.28, sss_color=(1.0, 0.5, 0.35), sss_scale=0.10, coat=0.5, coat_rough=0.10)
    blood = rgb('#a03030')

    def outline(th):
        x, y = math.cos(th), math.sin(th)
        return 1.0 / (abs(x) ** 2.6 + abs(y) ** 2.6) ** (1 / 2.6) * (1 - 0.16 * smooth(0.2, 1.0, x) * abs(y))

    def paint(x, y, q, z):
        th = math.atan2(y, x)
        k = outline(th)
        X, Y = x * k, y * k
        w = 0.5 + 0.5 * math.sin((X * 1.0 + 0.55 * (Y + 0.25) ** 2 * (1 if X > -2 else 0)) * 11.0 + 0.7 * n3((X * 1.5, Y * 1.5, seed), 1, seed))
        c = mix(flesh, flesh2, 0.5 + 0.6 * n3((X * 3, Y * 3, seed), 1, seed + 1))
        c = mix(c, line, smooth(0.80, 0.98, w) * (0.85 if kind == 'salmon' else 0.55))
        if kind == 'yellowtail':
            c = mix(c, blood, smooth(0.42, 0.62, -Y + 0.10 * math.sin(X * 5)) * 0.92)
        side = smooth(0.955, 0.985, q) * smooth(0.25, 0.45, -math.sin(th))
        return mix(c, mix(skin, skin2, 0.5 + 0.5 * n3((X * 9, z * 9, seed), 1, 1)), side)
    o = disc('fillet', 1.0, 0.50, m, paint, rings=80, seg=170, bevel=0.32, shape=outline)
    for v in o.data.vertices:
        v.co.z += 0.10 * math.cos(v.co.x * 1.4) - 0.08 * v.co.y
        v.co.y += 0.16 * v.co.x ** 2
    return place(o, loc, rot, (1.42 * scale, 0.80 * scale, scale))


@food('salmon', elev=42)
def salmon():
    fillet('salmon', (0.10, 0.55, 0.52), (10, 0, 16), 1)
    fillet('salmon', (-0.06, -0.55, 0.28), (2, 0, 14), 5)


@food('whitefish', elev=42, light=0.86)
def whitefish():
    fillet('white', (0.10, 0.55, 0.52), (10, 0, 16), 1)
    fillet('white', (-0.06, -0.55, 0.28), (2, 0, 14), 5)


@food('yellowtail', elev=42)
def yellowtail():
    fillet('yellowtail', (0.10, 0.55, 0.52), (10, 0, 16), 1)
    fillet('yellowtail', (-0.06, -0.55, 0.28), (2, 0, 14), 5)


def fish(length, height, back, belly, pattern=None, snout=0.0, loc=(0, 0, 0), rot=(0, 0, 0), yellow=False):
    """丸ごとの魚。頭が左（-x）。"""
    m = material('fish', None, rough=0.2, sss=0.08, sss_color=(0.8, 0.8, 0.9), sss_scale=0.05, coat=0.75, coat_rough=0.07, metal=0.12)
    bk, bl, eye_w = rgb(back), rgb(belly), rgb('#f4e9c0')
    L, H = length, height

    def rad(t):
        body = math.sin(math.pi * clamp(t * 0.86 + 0.05 + snout * 0.03) ** (0.72 + 0.10 * snout)) ** (0.78 + 0.5 * snout)
        return H * max(body, 0.13 if t > 0.5 else 0.02) * (1.0 if t > 0.03 else 0.72 + 9 * t)

    def shape(a, t):
        return 1 / math.sqrt(math.cos(a) ** 2 + (math.sin(a) / 0.52) ** 2)

    def paint(p, a, t, r):
        h = math.cos(a)  # 1：背、-1：腹
        c = mix(bl, bk, smooth(-0.02, 0.30, h + 0.06 * n3((t * 14, a, 0), 1, 1)))
        if pattern == 'saba':
            w = math.sin(t * 74 + 3.2 * math.sin(h * 5 + t * 9))
            c = mix(c, rgb('#16324a'), 0.85 * smooth(0.25, 0.75, w) * smooth(0.12, 0.42, h) * smooth(0.20, 0.28, t))
        gill = abs(t - (0.205 - 0.05 * abs(h) ** 2))
        c = mix(c, mix(bk, bl, 0.3), 0.55 * smooth(0.010, 0.003, gill))
        if yellow:
            c = mix(c, rgb('#f2c43c'), smooth(0.05, 0.015, t))
        return c
    body = tube('fish', [(-L / 2, 0, 0), (-L / 6, 0, 0.03), (L / 6, 0, 0.03), (L / 2, 0, 0)], rad, m, seg=100, rows=240, shape=shape, paint=paint)
    fm = material('fin', None, rough=0.3, sss=0.2, coat=0.4)

    def fin(pts_root, pts_tip, col, curve=0.03):
        def fn(u, v):
            a = Vector(pts_root[0]).lerp(Vector(pts_root[1]), u)
            b = Vector(pts_tip[0]).lerp(Vector(pts_tip[1]), u)
            p = a.lerp(b, v)
            return (p.x, p.y + curve * math.sin(v * 2) + 0.006 * math.sin(u * 40) * v, p.z)
        return sheet('fin', fn, fm, 30, 14, 0.025, lambda p, u, v: mix(col, rgb('#e8e4d4'), 0.45 * v + 0.12 * math.sin(u * 40)))
    x0 = L / 2
    dark = mix(bk, rgb('#5d6f7a'), 0.5)
    obs = [body,
           fin(((x0 - 0.06, 0, 0.02), (x0 - 0.02, 0, 0.07)), ((x0 + 0.46, 0, 0.52 * (H / 0.5) ** 0.5), (x0 + 0.20, 0, 0.06)), dark),
           fin(((x0 - 0.06, 0, -0.02), (x0 - 0.02, 0, -0.07)), ((x0 + 0.46, 0, -0.52 * (H / 0.5) ** 0.5), (x0 + 0.20, 0, -0.06)), dark),
           fin(((-L * 0.10, 0, H * 0.96), (L * 0.10, 0, H * 0.88)), ((-L * 0.03, 0, H * 1.28), (L * 0.13, 0, H * 0.98)), dark),
           fin(((L * 0.14, 0, -H * 0.80), (L * 0.28, 0, -H * 0.55)), ((L * 0.21, 0, -H * 1.12), (L * 0.31, 0, -H * 0.72)), dark),
           fin(((-L * 0.24, -H * 0.50, -H * 0.10), (-L * 0.24, -H * 0.50, -H * 0.30)), ((-L * 0.08, -H * 0.66, -H * 0.16), (-L * 0.10, -H * 0.64, -H * 0.40)), mix(dark, bl, 0.4), -0.05)]
    ex, ey, ez = -L / 2 + (0.115 + 0.03 * snout) * L * (0.8 if L > 3.4 else 1), 0, H * 0.16
    t = (ex + L / 2) / L
    r = rad(t)
    ey = -math.sqrt(max(0.0, 1 - (ez / r) ** 2)) * r * 0.52 if r > abs(ez) else -r * 0.5
    es = 0.20 * H ** 0.6 * (0.75 if L > 3.4 else 1) * 0.72
    obs.append(blob('ew', (ex, ey, ez), (es, es * 0.32, es), material('ew', eye_w, rough=0.15, coat=1.0)))
    obs.append(blob('eb', (ex, ey - es * 0.17, ez), (es * 0.62, es * 0.26, es * 0.62), material('eb', '#0e0e10', rough=0.08, coat=1.0)))
    return group(obs, loc, rot)


@food('mackerel', elev=44)
def mackerel():
    fish(3.2, 0.62, '#3f7fa3', '#f3f3ec', 'saba', loc=(0, 0, 0.5), rot=(-46, 0, 33))


@food('fish', elev=44)
def fish_generic():
    fish(2.9, 0.70, '#6d9aa8', '#f6f4ea', None, loc=(0, 0, 0.5), rot=(-46, 0, 33))


@food('saury', elev=34)
def saury():
    fish(4.6, 0.36, '#2d5579', '#eef0ee', None, snout=1.0, loc=(-0.12, 0.42, 0.34), rot=(-50, 0, 26), yellow=True)
    fish(4.6, 0.36, '#2d5579', '#eef0ee', None, snout=1.0, loc=(0.22, -0.42, 0.34), rot=(-50, 0, 26), yellow=True)


def shrimp_one(loc, rot, scale=1.0, seed=0.0):
    m = material('ebi', None, rough=0.2, sss=0.3, sss_color=(1.0, 0.4, 0.2), sss_scale=0.10, coat=0.7, coat_rough=0.08)
    w, o, r = rgb('#fff0e6'), rgb('#f7875a'), rgb('#ea5a34')
    n = 6
    line = []
    for i in range(9):
        q = math.radians(200 - 262 * i / 8)
        rr = 0.80 - 0.10 * (i / 8)
        line.append((rr * math.cos(q), 0, rr * math.sin(q)))

    def rad(t):
        seg = (t * n) % 1.0
        return 0.36 * (0.62 + 0.38 * math.sin(math.pi * clamp(0.18 + 0.62 * t))) * (1 - 0.50 * t ** 1.6) * (1 - 0.075 * smooth(0.80, 1.0, seg)) * (0.55 + 0.45 * smooth(0.0, 0.10, t))

    def paint(p, a, t, rr):
        seg = (t * n) % 1.0
        c = mix(w, o, 0.25 + 0.75 * smooth(0.45, 0.95, seg))
        inner = smooth(0.35, 0.9, -math.cos(a))
        return mix(c, r, 0.55 * smooth(0.78, 1.0, seg)) if inner < 0.01 else mix(c, w, inner * 0.55)
    body = tube('ebi', line, rad, m, seg=70, rows=220, paint=paint, shape=lambda a, t: 1 + 0.05 * math.cos(2 * a))
    end = Vector(line[-1])
    d = (Vector(line[-1]) - Vector(line[-2])).normalized()
    fins = []
    for j, s in enumerate((-0.55, 0.0, 0.55)):
        side = Vector((0, 1, 0))
        dirv = (d + side * s).normalized()
        up = Vector((d.z, 0, -d.x))
        fins.append(strip_leaf('ef', [end - d * 0.05, end + dirv * 0.22, end + dirv * 0.46 + up * 0.03], lambda u: 0.115 * math.sin(math.pi * clamp(0.18 + 0.74 * u)) ** 0.7 + 0.012, m, (side - dirv * side.dot(dirv)), fold=0.12, thick=0.035,
                               paint=lambda p, u, v: mix(o, r, u)))
    return group([body] + fins, loc, rot, scale)


@food('shrimp', elev=24)
def shrimp():
    shrimp_one((-0.45, 0.35, 0.98), (-6, 0, -8), 1.0, 1)
    shrimp_one((0.78, -0.45, 0.62), (-46, 10, 24), 0.92, 4)


def shell(loc, rot, sc, c1, c2, c3, seed, open_=26.0, body=True):
    """
    口を開けた二枚貝。原点はちょうつがい（奥）で、手前（-y）へ扇形に広がる。u はちょうつがいからの距離、v は扇の角度。
    成長の筋は、ちょうつがいを中心にした弧になる。
    """
    m = material('asari', None, rough=0.26, sss=0.1, sss_color=(0.9, 0.8, 0.7), sss_scale=0.05, coat=0.55, coat_rough=0.1)
    im = material('asari_in', None, rough=0.2, sss=0.15, sss_color=(0.95, 0.85, 0.9), coat=0.7, coat_rough=0.06)
    a, b, d = rgb(c1), rgb(c2), rgb(c3)

    Q = 1.20  # 扇の半分の角度

    def rim(v):  # 外形：ちょうつがいの角を頂点にした、角の丸い扇（角度ごとの長さ）
        q = lerp(-Q, Q, v)
        return 1.62 * math.cos(q * 0.80) ** 0.42 * max(0.0, 1 - (abs(q) / Q) ** 9) ** 0.30, q

    def pt(u, v, sign, off=0.0):
        r, q = rim(v)
        r *= u
        x, y = r * math.sin(q) * 1.14, -r * math.cos(q)
        dome = math.sin(math.pi * clamp(0.16 + 0.84 * u)) ** 0.75 if u < 1 else 0.0
        side = max(0.0, 1 - (abs(q) / Q) ** 2.6) ** 0.55
        z = (0.60 * dome * side + (0.012 * math.sin(u * 52) + 0.012 * math.sin(q * 34)) * smooth(0.12, 0.4, u) * smooth(1.0, 0.9, u) * side) - off
        return (x, y, sign * max(z, -0.02))

    def paint(p, u, v):
        q = lerp(-Q, Q, v)
        ring = 0.5 + 0.5 * math.sin(u * 52)
        rays = math.sin(q * 11 + seed + 0.9 * n3((u * 4, q * 2, seed), 1, seed)) + 0.55 * n3((u * 6, q * 5, seed + 7), 1, 2)
        c = mix(a, b, 0.85 * smooth(0.05, 0.75, rays) * smooth(0.10, 0.30, u))
        c = mix(c, d, 0.55 * smooth(0.35, 0.90, n3((q * 2.6, u * 3.2, seed + 3), 1.0, seed + 1)) * smooth(0.2, 0.55, u))
        c = mix(c, d, 0.16 * ring)
        return mix(c, a, 0.75 * smooth(0.965, 1.0, u))

    def inside(p, u, v):
        return mix(rgb('#fdf6ee'), rgb('#cdb6d6'), 0.65 * smooth(0.70, 0.98, u) * smooth(0.1, 0.5, abs(v - 0.5)))
    obs = []
    for sign, ang in ((1, -open_), (-1, 0.0)):
        shello = [sheet('valve', lambda u, v, s_=sign: pt(u, v, s_), m, 80, 110, 0.0, paint),
                  sheet('in', lambda u, v, s_=sign: pt(min(u, 0.999), v, s_, 0.045), im, 50, 80, 0.0, inside)]
        obs.append(group(shello, (0, 0, 0), (ang, 0, 0)))
    if body:
        bm = material('mi', None, rough=0.18, sss=0.35, sss_color=(1.0, 0.7, 0.35), sss_scale=0.10, coat=0.8, coat_rough=0.05)
        obs.append(blob('mi', (0.0, -0.80, 0.03), (0.66, 0.44, 0.24), bm, 0.10, 2.2, seed, paint=lambda p, d_: mix(rgb('#ffe0ac'), rgb('#ef9f4c'), smooth(-0.2, 0.7, fbm(d_, 2.2, seed) + 0.25 * d_.x))))
        obs.append(tube('hw', [(-0.70, -0.74, 0.02), (-0.56, -1.12, 0.10), (0.0, -1.28, 0.14), (0.56, -1.12, 0.10), (0.70, -0.74, 0.02)], 0.075, bm, seg=20, rows=80, paint=lambda p, a_, t, r: mix(rgb('#ffe9c4'), rgb('#d98f46'), 0.5 + 0.5 * math.sin(t * 60))))
    return group(obs, loc, rot, sc)


@food('clam', elev=30)
def clam():
    """あさり。奥に口を開けたもの、手前に閉じたもの。"""
    shell((0.10, 1.15, 0.62), (4, 0, 6), 1.0, '#f4ead6', '#7d6650', '#5d5046', 1, 62.0)
    shell((-0.92, -0.42, 0.98), (32, 0, -20), 0.80, '#f8ead0', '#a5733f', '#6f5138', 9, 0.0, False)
    shell((0.98, -0.50, 0.94), (32, 0, 22), 0.78, '#eef0ee', '#66727e', '#46505a', 5, 0.0, False)


@food('squid', elev=44, light=0.92)
def squid():
    m = material('ika', None, rough=0.2, sss=0.35, sss_color=(1.0, 0.6, 0.6), sss_scale=0.12, coat=0.7, coat_rough=0.08)
    w, p1, p2 = rgb('#fdf1ec'), rgb('#e9a7a0'), rgb('#c9726e')

    def spots(p, k):
        return mix(w, p1, 0.35 * k + 0.75 * smooth(0.45, 0.8, n3((p.x * 7, p.y * 7, p.z * 7), 1.0, 4)) * k)
    mantle = tube('mantle', [(-1.75, 0, 0), (-0.8, 0, 0.03), (0.2, 0, 0.03), (0.85, 0, 0)], lambda t: 0.50 * math.sin(math.pi * clamp(0.02 + 0.60 * t)) ** 0.75 * (1.0 if t < 0.95 else 1 - (t - 0.95) * 2), m, seg=80, rows=140, paint=lambda p, a, t, r: spots(p, 0.45 + 0.55 * max(0, math.cos(a))))
    fins = []
    for s in (-1, 1):
        def fn(u, v, s=s):
            x = lerp(-1.74, -0.62, u)
            w_ = 0.72 * math.sin(math.pi * clamp(u * 0.98 + 0.01)) ** 0.75
            return (x + 0.10 * v, s * (0.10 + w_ * v), 0.06 + 0.05 * math.sin(v * 3 + u * 4))
        fins.append(sheet('fin', fn, m, 40, 20, 0.05, lambda p, u, v: spots(p, 0.8)))
    head = blob('head', (1.02, 0, -0.02), (0.34, 0.32, 0.27), m, 0.03, 2, 1, paint=lambda p, d: spots(p, 0.7))
    items = []
    for k in range(10):
        a = (k - 4.5) / 4.5
        ln = 1.05 + 0.10 * math.cos(k * 2)
        items.append(([(1.20, a * 0.20, -0.05), (1.55, a * 0.42, -0.02 + 0.08 * (k % 2)), (1.20 + ln * 0.85, a * 0.62 + 0.10 * math.sin(k * 2.2), -0.10), (1.20 + ln, a * 0.62 + 0.26 * math.sin(k * 2.2), -0.06 + 0.10 * (k % 2))],
                      lambda t: 0.095 * (1 - 0.72 * t), lambda t: mix(p1, p2, 0.6 * t)))
    legs = tubes('legs', items, m, seg=14, rows=26)
    eyes = [blob('e', (1.05, s * 0.29, 0.06), (0.085, 0.05, 0.085), material('eye', '#1a1a1e', rough=0.08, coat=1)) for s in (-1, 1)]
    group([mantle, head, legs] + fins + eyes, loc=(0, 0, 0.5), rot=(0, 0, 222))


@food('octopus', elev=30)
def octopus():
    m = material('tako', None, rough=0.24, sss=0.2, sss_color=(1.0, 0.25, 0.25), sss_scale=0.08, coat=0.6, coat_rough=0.09)
    a, b, w = rgb('#cc4350'), rgb('#a52a3c'), rgb('#ffdcd6')
    rnd = random.Random(2)
    head = blob('head', (0.05, 0.10, 1.02), (0.74, 0.70, 0.86), m, 0.03, 1.5, 1, paint=lambda p, d: mix(a, b, 0.5 + 0.7 * fbm(d, 2.5, 2)))
    neck = blob('neck', (0, 0, 0.36), (0.62, 0.58, 0.40), m, 0.02, 2, 2, paint=lambda p, d: mix(a, b, 0.6))
    items, cups = [], []
    for k in range(8):
        q = k / 8 * TAU + 0.2
        d, s = Vector((math.cos(q), math.sin(q), 0)), Vector((-math.sin(q), math.cos(q), 0))
        sg = 1 if k % 2 else -1
        ln = 1.0 + rnd.uniform(-0.05, 0.1)
        pts = [d * 0.20 + Vector((0, 0, 0.42)), d * 0.62 + Vector((0, 0, 0.24)), d * (1.05 * ln) + s * 0.05 * sg + Vector((0, 0, 0.13)), d * (1.38 * ln) + s * 0.22 * sg + Vector((0, 0, 0.18)), d * (1.42 * ln) + s * 0.50 * sg + Vector((0, 0, 0.34)),
               d * (1.22 * ln) + s * 0.58 * sg + Vector((0, 0, 0.44)), d * (1.13 * ln) + s * 0.42 * sg + Vector((0, 0, 0.40))]
        items.append((pts, lambda t: 0.235 * (1 - 0.78 * t) + 0.012, lambda t: mix(b, a, t)))
        from studio import spline
        line = [Vector(p) for p in spline(pts, 40)]
        for i in range(17, 38, 2):
            r = 0.235 * (1 - 0.78 * i / 39)
            dirv = (line[min(i + 1, 39)] - line[i - 1]).normalized()
            inw = (s * -sg * -1).cross(Vector((0, 0, 1)))
            up = Vector((0, 0, 1))
            n = (up - dirv * up.dot(dirv)).normalized()
            for e in (-1, 1):
                side = dirv.cross(n)
                cups.append((line[i] + n * r * 0.80 * (1 if i > 24 else -1) + side * r * 0.55 * e, (r * 0.34,) * 3, None, w))
    legs = tubes('legs', items, m, seg=26, rows=60)
    c = beads('cups', cups, m, detail=2)
    eyes = []
    for s in (-1, 1):
        eyes.append(blob('ew', (0.05 + s * 0.30, -0.50, 0.66), (0.13, 0.09, 0.13), material('ew', '#fff7ee', rough=0.15, coat=1)))
        eyes.append(blob('eb', (0.05 + s * 0.30, -0.565, 0.66), (0.075, 0.05, 0.075), material('eb', '#121214', rough=0.08, coat=1)))
    group([head, neck, legs, c] + eyes)


@food('tuna', elev=38)
def tuna():
    m = material('maguro', None, rough=0.22, sss=0.3, sss_color=(1.0, 0.15, 0.12), sss_scale=0.10, coat=0.6, coat_rough=0.08)
    a, b, w = rgb('#d23a3a'), rgb('#b82630'), rgb('#f6b3a8')

    def slab(loc, rot, L=1.5, W=0.78, T=0.28, seed=0.0):
        def paint(x, y, q, z):
            k = 0.5 + 0.5 * math.sin((x * 0.9 + y * 1.1) * 13 + seed + 0.5 * n3((x * 2, y * 2, seed), 1, 1))
            return mix(mix(a, b, 0.5 + 0.5 * n3((x * 2.4, y * 2.4, seed), 1, seed)), w, 0.55 * smooth(0.86, 1.0, k))
        f = lambda th: 1.0 / (abs(math.cos(th)) ** 5 + abs(math.sin(th)) ** 5) ** 0.2
        return place(disc('mg', 0.8, T, m, paint, rings=60, seg=140, bevel=0.35, shape=f), loc, rot, (L / 1.6, W / 1.6 * 1.25, 1))
    lm = leaf_mat('ooba', 0.45)
    place(leaf('sh', 2.7, 1.05, lm, ribs=6, curl=0.10, ruffle=0.05, bend=0.05, seed=1, body=rgb('#3b8f3a'), edge=rgb('#58aa48'), rib=rgb('#a4d084'), blunt=0.62, serrate=0.12, nu=120, nv=25, thick=0.03), (-1.25, -0.55, 0.05), (0, 0, 24))
    for k in range(4):
        slab((-0.72 + 0.50 * k, -0.18 + 0.12 * k, 0.50), (0, 62, 14), seed=k * 1.7, L=1.0, W=1.15)


@food('shirasu', elev=40, light=0.86)
def shirasu():
    bowl(1.2, 0.62, '#35528a', '#eef0f4')
    m = material('shirasu', None, rough=0.25, sss=0.4, sss_color=(0.95, 0.9, 0.85), sss_scale=0.05, coat=0.5)
    rnd = random.Random(3)
    items, eyes = [], []
    for k in range(260):
        q = math.sqrt(rnd.random())
        az = rnd.uniform(0, TAU)
        c = Vector((0.98 * q * math.cos(az), 0.98 * q * math.sin(az), 0.46 + 0.42 * (1 - q ** 2) + rnd.uniform(-0.05, 0.03)))
        yaw = rnd.uniform(0, TAU)
        d = Vector((math.cos(yaw), math.sin(yaw), rnd.uniform(-0.25, 0.25)))
        s = Vector((-math.sin(yaw), math.cos(yaw), 0)) * rnd.uniform(-0.09, 0.09)
        items.append(([c - d * 0.19, c + s, c + d * 0.19], lambda t: 0.036 * (0.35 + 0.65 * math.sin(math.pi * clamp(0.15 + 0.75 * t))) * (1.1 - 0.2 * t), rgb('#fffdf6') if k % 3 else rgb('#efe9dc')))
        eyes.append((c + d * 0.165 + Vector((0, 0, 0.024)), (0.013,) * 3, None, rgb('#2a2a30')))
    tubes('sr', items, m, seg=8, rows=9)
    beads('se', eyes, m, detail=1)
    blob('sb', (0, 0, 0.42), (0.98, 0.98, 0.36), m, 0.03, 3, 1, paint=lambda p, d: rgb('#efe9dc'))


@food('crab_stick', elev=42)
def crab_stick():
    m = material('kani', None, rough=0.32, sss=0.3, sss_color=(1.0, 0.5, 0.4), sss_scale=0.08, coat=0.35)
    r_, r2, w = rgb('#e8452f'), rgb('#f37a55'), rgb('#fff6ee')

    def one(loc, rot, seed):
        def paint(p, a, t, r):
            red = smooth(-0.15, 0.15, math.cos(a) + 0.08 * n3((t * 9, a, seed), 1, 1))
            c = mix(w, mix(r_, r2, 0.5 + 0.5 * math.sin(a * 16 + seed)), red)
            return mix(c, w, 0.8 * smooth(0.985, 0.999, max(t, 1 - t)))
        o = tube('ks', [(-1.35, 0, 0), (-0.4, 0, 0.0), (0.4, 0, 0.0), (1.35, 0, 0)], round_ends(0.33, 0.035, 0.35), m, seg=110, rows=120, paint=paint,
                 shape=lambda a, t: (1.0 / (abs(math.cos(a)) ** 3.4 + abs(math.sin(a)) ** 3.4) ** (1 / 3.4)) * (1 + 0.022 * math.sin(a * 16 + seed)))
        return place(o, loc, rot)
    one((-0.10, 0.62, 0.33), (0, 0, 27), 1)
    one((0.02, -0.10, 0.33), (0, 0, 24), 3)
    one((0.10, 0.22, 0.95), (0, 0, 34), 6)


@food('kamaboko', elev=36)
def kamaboko():
    m = material('kama', None, rough=0.25, sss=0.35, sss_color=(1.0, 0.6, 0.6), sss_scale=0.1, coat=0.5, coat_rough=0.1)
    pink, pink2, w = rgb('#f2708d'), rgb('#f9a3b3'), rgb('#fffaf4')

    def outline(th):
        x, y = math.cos(th), math.sin(th)
        return 1.0 if y >= 0 else 1.0 / max(abs(x), abs(y) / 0.34)

    def cut(loc, rot, thick):
        def paint(x, y, q, z):
            k = smooth(0.875, 0.905, q) * smooth(-0.30, -0.12, y)
            return mix(w, mix(pink2, pink, smooth(0.90, 0.97, q)), k)
        return place(disc('kb', 0.95, thick, m, paint, rings=70, seg=160, bevel=0.10 if thick > 0.5 else 0.22, shape=outline), loc, rot)
    group([cut((0, 0, 0), (90, 0, 0), 1.25)], (-0.45, 0.72, 0.33), (0, 0, -52))
    cut((0.42, -0.28, 0.36), (66, 0, -52), 0.24)
    cut((0.80, -0.70, 0.33), (58, 0, -52), 0.24)


@food('chikuwa', elev=36)
def chikuwa():
    m = material('chikuwa', None, rough=0.34, sss=0.3, sss_color=(1.0, 0.8, 0.55), sss_scale=0.1, coat=0.35)
    w, y, br = rgb('#fbf2dd'), rgb('#e9b765'), rgb('#a8642a')

    def one(loc, rot, L=1.35):
        prof = [(0.22, L), (0.32, L), (0.40, L - 0.04), (0.42, L - 0.15), (0.42, 0.0), (0.42, -L + 0.15), (0.40, -L + 0.04), (0.32, -L), (0.22, -L), (0.20, -L + 0.10), (0.20, 0), (0.20, L - 0.12), (0.22, L)]

        def paint(p, th, t):
            r = math.hypot(p.x, p.y)
            if r < 0.215:
                return rgb('#8a6a42')
            q = abs(p.z) / L
            c = mix(y, br, clamp(0.35 + 0.9 * fbm((math.cos(th) * 1.3, math.sin(th) * 1.3, p.z * 1.6), 1.6, 3)))
            return mix(c, w, smooth(0.70, 0.78, q + 0.02 * math.sin(th * 5)))
        return place(lathe('ck', prof, m, seg=110, rows=170, paint=paint, shape=lambda p, th, t: (p.x * (1 + 0.012 * math.cos(9 * th)), p.y * (1 + 0.012 * math.cos(9 * th)), p.z)), loc, rot)
    one((-0.12, 0.48, 0.42), (0, 78, 30))
    one((0.14, -0.50, 0.42), (0, 82, 24))


# ---------------------------------------------------------------- 卵・乳製品

@food('egg', elev=30)
def egg():
    sm = material('eggs', None, rough=0.42, sss=0.25, sss_color=(1.0, 0.65, 0.45), sss_scale=0.12, coat=0.2, coat_rough=0.3, bump=(60, 0.05))
    a, b = rgb('#e5ab7c'), rgb('#d99a6a')
    prof = [(1.28 * 0.80 * math.sin(q) * (1 + 0.13 * -math.cos(q)) if 0 < q < math.pi else 0.0, 1.04 * math.cos(q)) for q in [i / 24 * math.pi for i in range(25)]]
    place(lathe('egg', prof, sm, seg=120, rows=120, paint=lambda p, th, t: mix(a, b, 0.5 + 0.6 * fbm((p.x, p.y, p.z), 1.4, 3))), (-0.52, 0.42, 1.0), (10, -14, 0), 0.98)
    wm = material('eggw', '#fffaf2', rough=0.2, sss=0.4, sss_color=(1.0, 0.9, 0.8), sss_scale=0.14, coat=0.6, coat_rough=0.08)
    f = lambda th: 1.0 + 0.10 * math.cos(th)
    half = disc('half', 0.82, 0.5, wm, lambda x, y, q, z: rgb('#fffaf2'), rings=60, seg=140, bevel=0.10, shape=f)
    for v in half.data.vertices:
        if v.co.z < 0.18:
            r = math.hypot(v.co.x, v.co.y)
            v.co.z = 0.20 - 0.72 * math.sqrt(max(0.0, 1 - min(1, r / 0.90) ** 2))
    ym = material('yolk', None, rough=0.35, sss=0.3, sss_color=(1.0, 0.6, 0.1), sss_scale=0.08, coat=0.3)
    yolk = blob('yolk', (-0.05, 0, 0.21), (0.45, 0.45, 0.13), ym, 0.0, 1, 0, paint=lambda p, d: mix(rgb('#ffb41f'), rgb('#f79a10'), smooth(0.4, 1.0, math.hypot(d.x, d.y))))
    group([half, yolk], (0.72, -0.52, 0.66), (42, 8, 28), (1.12, 0.98, 1.0))


def carton(body, band, roof, emblem, h=1.75, w=1.0, loc=(0, 0, 0), yaw=-32, scale=1.0, drop=True):
    """屋根形の紙パック。文字は入れない。"""
    m = material('carton', None, rough=0.32, sss=0.08, coat=0.35, coat_rough=0.15)
    B, S, R = rgb(body), rgb(band), rgb(roof)
    hw = w / 2
    n = 26
    obs = []

    def wall(p0, p1, p2, p3, paint, nu=n, nv=n, th=0.02):
        a, b, c, d = map(Vector, (p0, p1, p2, p3))
        return sheet('wall', lambda u, v: a.lerp(b, u).lerp(d.lerp(c, u), v), m, nu, nv, th, paint)

    def side(p, u, v):
        z = p.z / h
        if z > 0.965:
            return R
        wv = 0.05 * math.sin((p.x + p.y) * 5.2)
        if 0.10 + wv < z < 0.36 + wv:
            return S
        return B
    c = [(-hw, -hw), (hw, -hw), (hw, hw), (-hw, hw)]
    for i in range(4):
        (x0, y0), (x1, y1) = c[i], c[(i + 1) % 4]
        obs.append(wall((x0, y0, 0), (x1, y1, 0), (x1, y1, h), (x0, y0, h), side, 40, 90))
    rh = 0.52 * w
    rp = lambda p, u, v: R
    obs.append(wall((-hw, -hw, h), (hw, -hw, h), (hw, -0.03, h + rh), (-hw, -0.03, h + rh), rp))
    obs.append(wall((hw, hw, h), (-hw, hw, h), (-hw, 0.03, h + rh), (hw, 0.03, h + rh), rp))
    for s in (-1, 1):  # 折りこみの三角
        obs.append(wall((s * hw, -hw, h), (s * hw, hw, h), (s * (hw - 0.02), 0.02, h + rh), (s * (hw - 0.02), -0.02, h + rh), lambda p, u, v: mix(R, rgb('#ffffff'), 0.25)))
    obs.append(place(box('fin', (w * 0.99, 0.055, 0.24), m, 0.015, lambda p: B), (0, 0, h + rh + 0.10)))
    if emblem:
        e = rgb(emblem)
        em = material('emb', None, rough=0.3, coat=0.3)
        for (dx, dy, rz) in ((0, -hw - 0.012, 0), (hw + 0.012, 0, 90)):
            f = (lambda th: 1.0 + 0.55 * max(0.0, math.sin(th)) ** 6 - 0.04 * abs(math.cos(th))) if drop else (lambda th: 1.0 + 0.10 * math.cos(2 * th))
            obs.append(place(disc('emb', 0.235 * w, 0.03, em, lambda x, y, q, z: e, rings=10, seg=90, shape=f), (dx, dy, h * 0.63), (90, 0, rz)))
    return group(obs, loc, (0, 0, yaw), scale)


@food('milk', elev=16, light=0.86)
def milk():
    carton('#fdfdfb', '#3f86cf', '#3f86cf', '#3f86cf')


@food('cream', elev=16, light=0.86)
def cream():
    carton('#fffaf0', '#d8574f', '#d8574f', '#d8574f', h=1.25, w=0.95)


@food('soy_milk', elev=16, light=0.88)
def soy_milk():
    carton('#fbf6e6', '#7fae52', '#7fae52', '#d9b56a', drop=False)


@food('butter', elev=34)
def butter():
    m = material('butter', None, rough=0.36, sss=0.35, sss_color=(1.0, 0.85, 0.35), sss_scale=0.14, coat=0.25)
    a = lambda p: mix(rgb('#ffe07a'), rgb('#fcd355'), 0.5 + 0.5 * n3((p.x * 2, p.y * 2, p.z * 2), 1, 1))
    pm = material('dish', '#f9f6ee', rough=0.16, coat=0.8, coat_rough=0.05)
    dish = lathe('dish', [(0, 0.05), (0.8, 0.05), (1.02, 0.09), (1.12, 0.17), (1.16, 0.17), (1.14, 0.12), (1.0, 0.02), (0.7, 0.0), (0, 0.0)], pm, rows=80, shape=lambda p, th, t: (p.x * 1.42, p.y * 0.92, p.z))
    blk = place(box('b', (1.55, 0.92, 0.72), m, 0.05, a, cuts=5), (0.16, 0.06, 0.42))
    s1 = place(box('s', (0.17, 0.92, 0.72), m, 0.045, a, cuts=5), (-0.82, 0.02, 0.41), (0, -16, 0))
    s2 = place(box('s', (0.17, 0.92, 0.72), m, 0.045, a, cuts=5), (-1.10, -0.02, 0.26), (0, -62, 4))
    group([dish, blk, s1, s2], rot=(0, 0, 24))


@food('cheese', elev=26)
def cheese():
    m = material('cheese', '#ffc93c', rough=0.34, sss=0.3, sss_color=(1.0, 0.7, 0.15), sss_scale=0.12, coat=0.3, coat_rough=0.15)
    R, H, a0, a1 = 2.1, 1.0, math.radians(-18), math.radians(30)
    ring = [(0.0, 0.0)] + [(R * math.cos(lerp(a0, a1, i / 24)), R * math.sin(lerp(a0, a1, i / 24))) for i in range(25)]
    n = len(ring)
    verts = [(x, y, 0) for x, y in ring] + [(x, y, H) for x, y in ring]
    faces = [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    w = mesh('wedge', verts, faces, m, smooth_shade=False)
    bv = w.modifiers.new('bevel', 'BEVEL')
    bv.width, bv.segments, bv.limit_method = 0.05, 4, 'ANGLE'
    d0 = Vector((math.cos(a0), math.sin(a0), 0))
    nrm = Vector((math.sin(a0), -math.cos(a0), 0))
    holes = [(d0 * 0.72 + Vector((0, 0, 0.62)), 0.19), (d0 * 1.28 + Vector((0, 0, 0.34)), 0.25), (d0 * 1.72 + Vector((0, 0, 0.74)), 0.17), (d0 * 0.98 + Vector((0, 0, 0.16)), 0.10), (d0 * 1.55 + Vector((0, 0, 0.12)), 0.08),
             (Vector((1.0, 0.10, 1.02)), 0.17), (Vector((1.55, 0.42, 1.03)), 0.22), (Vector((1.62, -0.18, 1.02)), 0.11)]
    cut = beads('cut', [(c + nrm * 0.03, (r, r, r), None, (1, 1, 1)) for c, r in holes], m, detail=4)
    cut.hide_render = True
    cut.name = '_cut'
    bo = w.modifiers.new('bool', 'BOOLEAN')
    bo.operation, bo.object = 'DIFFERENCE', cut
    group([w, cut], (-1.05, 0, 0), (0, 0, -2))


@food('yogurt', elev=28, light=0.86)
def yogurt():
    m = material('cup', None, rough=0.25, coat=0.5, coat_rough=0.1, sss=0.1)
    w, b, b2 = rgb('#fdfcf8'), rgb('#5aa0d8'), rgb('#3b7fc0')
    pts = [(0.0, 0.92), (0.86, 0.92), (0.90, 1.10), (0.93, 1.20), (1.0, 1.21), (1.0, 1.15), (0.94, 1.12), (0.80, 0.30), (0.74, 0.0), (0.0, 0.0)]
    lathe('cup', pts, m, seg=120, rows=160, smoothen=True, paint=lambda p, th, t: (b if 0.34 < p.z + 0.05 * math.sin(3 * th) < 0.62 else w) if t > 0.66 else w)
    ym = material('yog', '#fffdf8', rough=0.22, sss=0.4, sss_color=(1, 0.95, 0.9), sss_scale=0.12, coat=0.5)

    def fn(p, th, t):
        r = math.hypot(p.x, p.y)
        sw = 0.055 * math.sin(r * 9 - th) * smooth(0.88, 0.6, r)
        return (p.x, p.y, p.z + sw)
    lathe('yog', [(0.0, 1.30), (0.10, 1.26), (0.30, 1.16), (0.60, 1.10), (0.84, 1.06), (0.86, 1.0)], ym, seg=120, rows=70, shape=fn)
    bl = material('blue', None, rough=0.4, sss=0.1, coat=0.3)
    for x, y, z in ((0.26, -0.20, 1.29), (0.48, 0.06, 1.27), (0.14, 0.20, 1.31)):
        blob('bb', (x, y, z), (0.155, 0.155, 0.145), bl, 0.02, 2, x, paint=lambda p, d: mix(rgb('#33406f'), rgb('#6673a8'), smooth(0.6, 1.0, d.z)))
    lm = leaf_mat('mint', 0.4)
    for a in (35, 118):
        place(leaf('mi', 0.38, 0.13, lm, ribs=3, curl=-0.1, ruffle=0.02, bend=0.2, body=rgb('#3f9a3a'), edge=rgb('#5cb548'), rib=rgb('#9ed47c'), blunt=0.6, thick=0.02, nu=20, nv=11), (0.28, 0.04, 1.38), (0, -14, a))


# ---------------------------------------------------------------- 豆腐・練りもの・そのほかの加工品

@food('tofu', elev=34, light=0.88)
def tofu():
    plate(1.62, '#3a5a94', '#f8f4ea', h=0.24)
    m = material('tofu', '#fffaee', rough=0.34, sss=0.45, sss_color=(1.0, 0.93, 0.8), sss_scale=0.16, coat=0.3, coat_rough=0.18)
    place(box('t', (1.55, 1.25, 0.95), m, 0.07, cuts=4), (0.0, 0.08, 0.54), (0, 0, 24))
    gm = material('negi', None, rough=0.35, sss=0.2, sss_color=(0.5, 0.9, 0.3), coat=0.3)
    rnd = random.Random(5)
    for k in range(20):
        a, q = rnd.uniform(0, TAU), 0.36 * math.sqrt(rnd.random())
        o = lathe('ng', [(0.045, 0.05), (0.085, 0.05), (0.095, 0.0), (0.085, -0.05), (0.045, -0.05), (0.04, 0), (0.045, 0.05)], gm, seg=18, rows=20, paint=lambda p, th, t, k=k: mix(rgb('#4fa03c'), rgb('#c9e79c'), (k % 4) / 3 if math.hypot(p.x, p.y) > 0.07 else 0.9))
        place(o, (0.06 + q * math.cos(a), 0.10 + q * math.sin(a), 1.05 + 0.10 * (1 - q / 0.4) + rnd.uniform(0, 0.03)), (rnd.uniform(-60, 60), rnd.uniform(-60, 60), rnd.uniform(0, 180)))
    sg = material('shoga', '#f3d774', rough=0.4, sss=0.3, coat=0.3)
    blob('sg', (-0.14, 0.02, 1.13), (0.21, 0.19, 0.15), sg, 0.20, 4.0, 3)


def fried(size, m, seed, a='#dd9a3c', b='#b86f22', puff=0.06, skin=True, cuts=26):
    """油揚げ・厚揚げの、しわのある揚げ色の面。"""
    c1, c2, w = rgb(a), rgb(b), rgb('#fff6df')
    ob = box('fried', size, m, 0.0, None, cuts=cuts)
    me = ob.data
    at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    hx, hy, hz = size[0] / 2, size[1] / 2, size[2] / 2
    for i, v in enumerate(me.vertices):
        p = v.co.copy()
        # 角を丸める
        e = Vector((p.x / hx, p.y / hy, p.z / hz))
        k = (abs(e.x) ** 7 + abs(e.y) ** 7 + abs(e.z) ** 7) ** (1 / 7)
        q = e / max(k, 1e-6) if max(abs(e.x), abs(e.y), abs(e.z)) > 0.999 else e
        bump = 1 + puff * n3((p.x * 1.6, p.y * 1.6, p.z * 1.6), 1.0, seed) + 0.018 * n3((p.x * 6, p.y * 6, p.z * 6), 1.0, seed + 2)
        v.co = Vector((q.x * hx * bump, q.y * hy * bump, q.z * hz * bump))
        cut = (not skin) and e.y < -0.985 and abs(e.x) < 0.94 and abs(e.z) < 0.86
        c = mix(c1, c2, clamp(0.40 + 0.9 * fbm((p.x * 1.2, p.y * 1.2, p.z * 1.2), 1.6, seed)))
        at.data[i].color = (*(w if cut else c), 1)
    s = ob.modifiers.new('sub', 'SUBSURF')
    s.levels = s.render_levels = 1
    return ob


@food('aburaage', elev=44)
def aburaage():
    m = material('age', None, rough=0.42, sss=0.2, sss_color=(1.0, 0.65, 0.25), sss_scale=0.08, coat=0.25, coat_rough=0.25, bump=(30, 0.35))
    place(fried((2.5, 1.25, 0.26), m, 1, puff=0.10), (0.0, 0.42, 0.42), (14, 0, 22))
    place(fried((2.5, 1.25, 0.26), m, 5, puff=0.10), (0.05, -0.38, 0.18), (3, 0, 16))


@food('atsuage', elev=34)
def atsuage():
    m = material('atsu', None, rough=0.4, sss=0.25, sss_color=(1.0, 0.75, 0.4), sss_scale=0.10, coat=0.25, coat_rough=0.2, bump=(24, 0.25))
    place(fried((1.75, 1.15, 0.85), m, 2, skin=False), (-0.35, 0.45, 0.44), (0, 0, 22))
    place(fried((0.82, 0.95, 0.80), m, 6, skin=False), (0.62, -0.62, 0.42), (0, 0, -12))


@food('natto', elev=36)
def natto():
    bowl(1.15, 0.72, '#35528a', '#f8f4ea', deep=0.6)
    m = material('natto', None, rough=0.18, sss=0.25, sss_color=(1.0, 0.6, 0.25), sss_scale=0.07, coat=0.8, coat_rough=0.06)
    rnd = random.Random(1)
    its = []
    for k in range(150):
        q = math.sqrt((k + 0.5) / 150)
        a = k * 2.39996
        its.append(((0.90 * q * math.cos(a), 0.90 * q * math.sin(a), 0.56 + 0.40 * (1 - q * q) + rnd.uniform(-0.05, 0.05)), (0.135, 0.108, 0.10), (rnd.uniform(-40, 40), rnd.uniform(-40, 40), rnd.uniform(0, 180)), mix(rgb('#c98f45'), rgb('#9c6227'), rnd.random())))
    beads('nt', its, m, detail=3)
    blob('nb', (0, 0, 0.52), (0.92, 0.92, 0.30), m, 0, 1, 0, paint=lambda p, d: rgb('#8a5521'))
    gm = material('negi', None, rough=0.35, sss=0.2, coat=0.3)
    for k in range(11):
        a, q = rnd.uniform(0, TAU), 0.30 * math.sqrt(rnd.random())
        o = lathe('ng', [(0.045, 0.045), (0.085, 0.045), (0.095, 0.0), (0.085, -0.045), (0.045, -0.045), (0.04, 0), (0.045, 0.045)], gm, seg=18, rows=20, paint=lambda p, th, t, k=k: mix(rgb('#4fa03c'), rgb('#c9e79c'), (k % 4) / 3))
        place(o, (q * math.cos(a), q * math.sin(a), 1.07 + rnd.uniform(0, 0.05)), (rnd.uniform(-50, 50), rnd.uniform(-50, 50), 0))


@food('konnyaku', elev=36)
def konnyaku():
    m = material('konn', None, rough=0.2, sss=0.3, sss_color=(0.7, 0.65, 0.7), sss_scale=0.12, coat=0.7, coat_rough=0.07)
    a, d = rgb('#a39a98'), rgb('#4c4648')
    pt = lambda p: mix(a, d, 0.90 * smooth(0.30, 0.55, n3((p.x * 11, p.y * 11, p.z * 11), 1.0, 3)))
    place(box('k', (2.1, 1.25, 0.55), m, 0.09, pt, cuts=60), (-0.10, 0.42, 0.28), (0, 0, 20))
    for k, (x, y, rz) in enumerate([(-0.30, -0.86, -8), (0.72, -0.62, 24)]):
        place(box('k', (0.72, 0.62, 0.50), m, 0.08, pt, cuts=36), (x, y, 0.26), (0, 0, rz))


def noodles(col1, col2, r=0.05, n=70, seed=1, loops=1.0, light=None, height=0.62, rough=0.28, mat=None, wide=1.0):
    """めんのまとまり。ひと玉を、ふんわり重ねた形。"""
    m = mat or material('men', None, rough=rough, sss=0.35, sss_color=(1.0, 0.85, 0.6), sss_scale=0.06, coat=0.45, coat_rough=0.12)
    a, b = rgb(col1), rgb(col2)
    rnd = random.Random(seed)
    items = []
    for k in range(n):
        q = rnd.random() ** 0.6
        R = 0.22 + 0.86 * q
        z = 0.06 + height * (1 - (R / 1.12) ** 2.4) * rnd.uniform(0.25, 1.0)
        cx, cy = rnd.uniform(-0.12, 0.12), rnd.uniform(-0.12, 0.12)
        a0 = rnd.uniform(0, TAU)
        sweep = rnd.uniform(2.6, 5.2) * loops
        pts = []
        for i in range(9):
            t = i / 8
            q_ = a0 + sweep * t
            rr = R * (1 + 0.10 * math.sin(3 * q_ + k))
            pts.append((cx + rr * math.cos(q_) * 1.12, cy + rr * math.sin(q_) * 0.90, max(r, z + 0.055 * math.sin(4 * q_ + k * 1.7))))
        items.append((pts, r * rnd.uniform(0.92, 1.08), mix(a, b, rnd.random())))
    return tubes('men', items, m, seg=10, rows=54)


@food('shirataki', elev=36, light=0.82)
def shirataki():
    m = material('shirat', None, rough=0.12, sss=0.45, sss_color=(0.92, 0.95, 1.0), sss_scale=0.10, coat=0.8, coat_rough=0.05)
    noodles('#f7f8f6', '#dfe5e6', 0.042, 95, 3, mat=m)


@food('kimchi', elev=36)
def kimchi():
    plate(1.45, '#f8f4ea', '#35528a', h=0.30)
    m = material('kimchi', None, rough=0.18, sss=0.25, sss_color=(1.0, 0.3, 0.1), sss_scale=0.08, coat=0.8, coat_rough=0.06)
    r1, r2, w, g = rgb('#dd3a1e'), rgb('#b62413'), rgb('#ffd9ab'), rgb('#9a9a3a')
    rnd = random.Random(7)
    for k in range(22):
        q = math.sqrt((k + 0.4) / 22)
        a = k * 2.39996
        x, y = 0.78 * q * math.cos(a), 0.66 * q * math.sin(a)
        z = 0.24 + 0.52 * (1 - q ** 1.8) + rnd.uniform(-0.03, 0.05)
        seed = k * 1.7

        def fn(u, v, seed=seed):
            s = (v - 0.5) * 2
            return ((u - 0.5) * 0.95, s * 0.30 * (0.8 + 0.3 * math.sin(u * 5 + seed)), 0.10 * math.sin(u * 5 + seed) + 0.10 * s * s + 0.055 * math.sin(s * 7 + u * 6 + seed) * u)
        stem = k % 3 == 0
        o = sheet('kc', fn, m, 28, 21, 0.07 if stem else 0.04, lambda p, u, v, seed=seed, stem=stem: mix(mix(r1, r2, 0.5 + 0.7 * n3((u * 5, v * 5, seed), 1, 1)), w if stem else g, 0.55 * smooth(0.25, 0.8, n3((u * 3, v * 2, seed + 2), 1.0, 3)) + (0.25 if stem else 0)))
        place(o, (x, y, z), (rnd.uniform(-28, 28), rnd.uniform(-24, 24), rnd.uniform(0, 180)))
    ses = []
    for k in range(16):
        a, q = rnd.uniform(0, TAU), 0.6 * math.sqrt(rnd.random())
        ses.append(((q * math.cos(a), q * math.sin(a), 0.92 - 0.55 * q * q), (0.055, 0.034, 0.022), (rnd.uniform(-20, 20), rnd.uniform(-20, 20), rnd.uniform(0, 180)), rgb('#fff0cf')))
    beads('ses', ses, material('ses', None, rough=0.4), detail=2)
