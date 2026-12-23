"""主食・乾物・缶や袋・調味料・惣菜。"""
import math
import random

from mathutils import Vector

from foods import food, green_mat, tomato_body, calyx
from meat import bowl, noodles, plate
from studio import (TAU, beads, blob, box, clamp, disc, fbm, group, lathe, lerp, material, mix, n3, place, rgb, sheet,
                    smooth, tube, tubes)


# ---------------------------------------------------------------- ごはん・めん・パン

def rice_grains(r, z0, h, n=900, seed=1, power=2.0):
    """茶わんに盛ったごはん（つやのある粒）。"""
    m = material('gohan', None, rough=0.22, sss=0.45, sss_color=(1.0, 0.95, 0.88), sss_scale=0.07, coat=0.45, coat_rough=0.12)
    rnd = random.Random(seed)
    its = []
    for k in range(n):
        q = math.sqrt((k + 0.5) / n)
        a = k * 2.39996
        x, y = r * q * math.cos(a), r * q * math.sin(a)
        z = z0 + h * (1 - q ** power) ** 0.72 + 0.05 * n3((x * 2.4, y * 2.4, 1), 1, seed) + rnd.uniform(-0.03, 0.03)
        its.append(((x, y, z), (0.085, 0.043, 0.041), (rnd.uniform(-40, 40), rnd.uniform(-40, 40), rnd.uniform(0, 180)), mix(rgb('#fffdf7'), rgb('#f4eee0'), rnd.random())))
    base = blob('gb', (0, 0, z0 - 0.02), (r, r, h * 0.96), m, 0.02, 2, seed, paint=lambda p, d: rgb('#f4eee0'))
    return [beads('gohan', its, m, detail=2), base]


@food('rice', elev=26, light=0.90)
def rice():
    bowl(1.15, 0.92, '#35528a', '#f8f4ea', deep=0.9)
    rice_grains(1.04, 0.80, 0.62)


@food('noodle_white', elev=36, light=0.84)
def noodle_white():
    noodles('#fffaf0', '#f3ead8', 0.072, 52, 2, height=0.66)


@food('noodle_yellow', elev=36)
def noodle_yellow():
    noodles('#ffdf85', '#f4c659', 0.050, 90, 4, height=0.66)


@food('noodle_soba', elev=36)
def noodle_soba():
    noodles('#b39a85', '#95796a', 0.050, 88, 6, height=0.64)


@food('kiriboshi', elev=36)
def kiriboshi():
    noodles('#f0dba6', '#dcbd79', 0.036, 105, 9, height=0.70, rough=0.5)


@food('hijiki', elev=36)
def hijiki():
    m = material('hijiki', None, rough=0.3, sss=0.05, coat=0.5, coat_rough=0.12)
    rnd = random.Random(2)
    items = []
    for k in range(300):
        q = math.sqrt(rnd.random())
        a = rnd.uniform(0, TAU)
        c = Vector((1.1 * q * math.cos(a), 0.92 * q * math.sin(a), 0.06 + 0.62 * (1 - q ** 2.2) * rnd.uniform(0.6, 1)))
        yaw = rnd.uniform(0, TAU)
        d = Vector((math.cos(yaw), math.sin(yaw), rnd.uniform(-0.3, 0.3)))
        s = Vector((-math.sin(yaw), math.cos(yaw), 0)) * rnd.uniform(-0.1, 0.1)
        items.append(([c - d * 0.22, c + s, c + d * 0.22], lambda t: 0.040 * (0.4 + 0.6 * math.sin(math.pi * clamp(0.1 + 0.8 * t))), mix(rgb('#2e2a2c'), rgb('#4b4140'), rnd.random())))
    tubes('hj', items, m, seg=8, rows=9)
    blob('hb', (0, 0, 0.1), (1.0, 0.84, 0.5), m, 0.05, 3, 1, paint=lambda p, d: rgb('#262224'))


@food('pasta', elev=40)
def pasta():
    m = material('pasta', None, rough=0.34, sss=0.35, sss_color=(1.0, 0.75, 0.3), sss_scale=0.06, coat=0.3, coat_rough=0.18)
    rnd = random.Random(3)
    items = []
    for k in range(150):
        q = math.sqrt((k + 0.5) / 150)
        a = k * 2.39996
        y, z = 0.36 * q * math.cos(a), 0.36 * q * math.sin(a)
        f = rnd.uniform(1.25, 1.55)
        w = rnd.uniform(-0.10, 0.10)
        items.append(([(-1.72 + rnd.uniform(-0.05, 0.05), y * f + w * 0.4, z * f), (-0.6, y * 1.04, z * 1.04), (0.0, y, z), (0.6, y * 1.04, z * 1.04), (1.72 + rnd.uniform(-0.05, 0.05), y * f + w, z * f)], 0.031, mix(rgb('#ffd978'), rgb('#f3bd4c'), rnd.random())))
    ob = tubes('pasta', items, m, seg=8, rows=16)
    bm = material('band', '#d9553a', rough=0.4, coat=0.3)
    band = tube('band', [(-0.10, 0, 0), (0.10, 0, 0)], 0.395, bm, seg=70, rows=6)
    group([ob, band], loc=(0, 0, 0.5), rot=(0, 0, 34))


def slice_outline(th):
    """山形パンの輪郭。"""
    x, y = math.cos(th), math.sin(th)
    k = 1.0 / (abs(x) ** 6 + abs(y) ** 6) ** (1 / 6)
    return k * (1 + 0.075 * smooth(0.25, 0.75, y) * (1 - 0.25 * smooth(0.5, 0.0, abs(x))) - 0.03 * smooth(0.2, -0.6, y) * abs(x))


def bread_slice(loc, rot, seed=0.0, thick=0.42, toast=0.0, scale=1.0):
    m = material('bread', None, rough=0.62, sss=0.3, sss_color=(1.0, 0.8, 0.55), sss_scale=0.08, spec=0.25, bump=(26, 0.45))
    crumb, crumb2, crust, crust2 = rgb('#fdf0d2'), rgb('#f4dcae'), rgb('#cf8a42'), rgb('#a8622a')
    gold, gold2 = rgb('#eeb765'), rgb('#cf8539')

    def paint(x, y, q, z):
        c = mix(crumb, crumb2, 0.4 + 0.7 * n3((x * 5, y * 5, seed), 1, seed))
        if toast:
            c = mix(c, mix(gold, gold2, 0.5 + 0.8 * fbm((x * 1.6, y * 1.6, seed), 1.5, seed)), toast * smooth(1.0, 0.70, q))
        return mix(c, mix(crust, crust2, 0.5 + 0.6 * n3((x * 3, y * 3, z * 3), 1, 2)), smooth(0.915, 0.955, q))
    return place(disc('slice', 0.92, thick, m, paint, rings=70, seg=170, bevel=0.22, shape=slice_outline), loc, rot, scale)


@food('bread', elev=24)
def bread():
    bread_slice((-0.46, 0.42, 1.0), (74, 0, 20), 1)
    bread_slice((0.42, -0.36, 0.90), (62, 0, 14), 4)


@food('toast', elev=34)
def toast():
    plate(1.62, '#f8f4ea', '#35528a', h=0.22)
    bread_slice((-0.22, 0.12, 0.34), (6, 0, 14), 3, thick=0.34, toast=1.0, scale=1.02)
    bm = material('butter', '#ffe58a', rough=0.25, sss=0.3, sss_color=(1, 0.85, 0.4), sss_scale=0.08, coat=0.6)
    place(box('bt', (0.42, 0.42, 0.13), bm, 0.05), (-0.24, 0.10, 0.60), (6, 0, 32))
    wm = material('w', '#fffaf2', rough=0.2, sss=0.4, sss_color=(1.0, 0.9, 0.8), sss_scale=0.1, coat=0.6)
    ym = material('y', '#ffb01f', rough=0.2, sss=0.3, coat=0.7)
    place(disc('egw', 0.46, 0.13, wm, lambda x, y, q, z: rgb('#fffaf2'), shape=lambda th: 1 + 0.10 * math.sin(3 * th) + 0.05 * math.cos(5 * th)), (0.94, -0.62, 0.20))
    blob('egy', (0.93, -0.62, 0.26), (0.20, 0.20, 0.13), ym)


@food('roll', elev=30)
def roll():
    m = material('roll', None, rough=0.3, sss=0.2, sss_color=(1.0, 0.6, 0.25), sss_scale=0.10, coat=0.5, coat_rough=0.14)
    a, b, w = rgb('#d98c3c'), rgb('#a95c22'), rgb('#f6dca8')

    def one(loc, yaw, sc):
        n = 5
        rad = lambda t: 0.62 * math.sin(math.pi * clamp(0.04 + 0.92 * t)) ** 0.62 * (1 - 0.13 * (1 - abs(math.sin(math.pi * (t * n))) ** 0.45))
        return place(tube('roll', [(-1.15, 0, 0), (-0.4, 0, 0.04), (0.4, 0, 0.04), (1.15, 0, 0)], rad, m, seg=80, rows=220,
                          paint=lambda p, q, t, r: mix(mix(a, b, 0.5 + 0.6 * math.cos(q) * 0.7 + 0.4 * n3((q, t * 5, 0), 1, 1)), w, 0.75 * smooth(0.38, 0.05, abs(math.sin(math.pi * (t * n)))) * (0.4 + 0.6 * smooth(-1, 0.4, math.cos(q))))), loc, (0, 0, yaw), (sc, sc, sc * 0.9))
    one((-0.10, 0.50, 0.56), 28, 1.0)
    one((0.22, -0.62, 0.50), 20, 0.92)


@food('tortilla', elev=30)
def tortilla():
    m = material('tort', None, rough=0.55, sss=0.25, sss_color=(1.0, 0.8, 0.5), sss_scale=0.06, spec=0.3)
    a, b, br = rgb('#f8e4b4'), rgb('#efcf8f'), rgb('#b9742f')
    for k in range(6):
        def paint(x, y, q, z, k=k):
            c = mix(a, b, 0.5 + 0.6 * n3((x * 3, y * 3, k), 1, k))
            return mix(c, br, 0.75 * smooth(0.42, 0.75, n3((x * 4.2, y * 4.2, k * 3), 1.0, k + 2)))
        o = disc('tt', 1.25, 0.075, m, paint, rings=70, seg=150, bevel=0.4, shape=lambda th, k=k: 1 + 0.012 * math.sin(5 * th + k))
        for v in o.data.vertices:
            r = math.hypot(v.co.x, v.co.y)
            v.co.z += 0.045 * math.sin(3 * math.atan2(v.co.y, v.co.x) + k * 1.9) * (r / 1.25) ** 2
        place(o, (0.05 * math.sin(k * 2.2), 0.05 * math.cos(k * 1.7), 0.06 + 0.115 * k), (0, 0, k * 50))


@food('gyoza_skin', elev=30, light=0.86)
def gyoza_skin():
    m = material('skin', '#fdf6e6', rough=0.6, sss=0.4, sss_color=(1.0, 0.93, 0.8), sss_scale=0.08, spec=0.25)
    for k in range(9):
        o = disc('sk', 1.05, 0.055, m, lambda x, y, q, z: rgb('#fdf6e6'), rings=30, seg=110, bevel=0.4)
        for v in o.data.vertices:
            r = math.hypot(v.co.x, v.co.y)
            v.co.z += 0.022 * math.sin(3 * math.atan2(v.co.y, v.co.x) + k * 1.9) * r ** 2
        place(o, (0.03 * math.sin(k * 2.2), 0.03 * math.cos(k * 1.7), 0.05 + 0.075 * k))
    o = disc('sk', 1.05, 0.055, m, lambda x, y, q, z: rgb('#fdf6e6'), rings=40, seg=130, bevel=0.4)
    for v in o.data.vertices:  # 手前に1枚、立てかける
        v.co.z += 0.10 * v.co.x ** 2
    place(o, (0.72, -0.92, 0.48), (48, 0, 28), 0.96)


@food('granola', elev=36)
def granola():
    bowl(1.15, 0.80, '#d9743f', '#fbf6ec', deep=0.7)
    m = material('gr', None, rough=0.5, sss=0.15, coat=0.2)
    rnd = random.Random(4)
    its = []
    for k in range(240):
        q = math.sqrt((k + 0.5) / 240)
        a = k * 2.39996
        c = (0.98 * q * math.cos(a), 0.98 * q * math.sin(a), 0.72 + 0.30 * (1 - q * q) + rnd.uniform(-0.05, 0.05))
        kind = rnd.random()
        if kind < 0.70:
            its.append((c, (0.115, 0.082, 0.032), (rnd.uniform(-45, 45), rnd.uniform(-45, 45), rnd.uniform(0, 180)), mix(rgb('#e9c587'), rgb('#c78d45'), rnd.random())))
        elif kind < 0.88:
            its.append((c, (0.115, 0.055, 0.050), (rnd.uniform(-30, 30), rnd.uniform(-30, 30), rnd.uniform(0, 180)), mix(rgb('#a8672f'), rgb('#7d4720'), rnd.random())))
        else:
            its.append((c, (0.095, 0.085, 0.075), (rnd.uniform(-45, 45), rnd.uniform(-45, 45), 0), mix(rgb('#b3283a'), rgb('#5b2140'), rnd.random())))
    beads('gr', its, m, detail=2)
    blob('gb', (0, 0, 0.62), (1.0, 1.0, 0.26), m, 0.0, 1, 0, paint=lambda p, d: rgb('#b98545'))


# ---------------------------------------------------------------- 缶・袋・びん

def can(loc, label, label2, r=0.62, h=1.35, scale=1.0, yaw=0.0, picture=None):
    m = material('can', None, rough=0.30, coat=0.5, coat_rough=0.12)
    mt = material('tin', '#d8dbdd', rough=0.26, metal=0.9)
    a, b = rgb(label), rgb(label2)
    pts = [(0.0, h - 0.055), (r * 0.62, h - 0.055), (r * 0.66, h - 0.035), (r * 0.90, h - 0.05), (r * 0.92, h), (r * 0.985, h + 0.015), (r * 1.01, h - 0.02), (r * 0.985, h - 0.06), (r * 0.985, 0.06), (r * 1.01, 0.03), (r * 0.98, 0.0), (0.0, 0.0)]
    body = lathe('tin', pts, mt, seg=110, rows=150, smoothen=False)
    lab = lathe('label', [(r * 0.995, h - 0.10), (r * 1.0, h - 0.11), (r * 1.0, 0.10), (r * 0.995, 0.09)], m, seg=130, rows=90,
                paint=lambda p, th, t: b if 0.17 < p.z / h < 0.35 else a, smoothen=True)
    ring = tube('ring', [(0.12 + 0.13 * math.cos(q), 0.13 * 0.8 * math.sin(q), h - 0.015) for q in [i / 12 * TAU for i in range(13)]], 0.018, mt, seg=10, rows=40, cap=False)
    obs = [body, lab, ring]
    if picture:
        obs += picture(r, h)
    return group(obs, loc, (0, 0, yaw), scale)


@food('can_tomato', elev=22)
def can_tomato():
    can((-0.30, 0.25, 0), '#d8392b', '#f7ead2')
    b = tomato_body(1.0, '#e0452a', '#d2261a', 1.0, 0.03)
    group([b] + calyx(1.0, 6, 2), (0.72, -0.62, 0.42), (14, 10, 0), 0.50)


@food('can_corn', elev=22)
def can_corn():
    can((-0.30, 0.25, 0), '#f3b71f', '#3f8f3a')
    m = material('kern', None, rough=0.22, sss=0.3, sss_color=(1.0, 0.7, 0.15), sss_scale=0.06, coat=0.6)
    rnd = random.Random(2)
    its = []
    for k in range(46):
        q = math.sqrt(rnd.random())
        a = rnd.uniform(0, TAU)
        its.append(((0.70 + 0.56 * q * math.cos(a), -0.66 + 0.42 * q * math.sin(a), 0.10 + 0.34 * (1 - q * q) * rnd.random()), (0.115, 0.095, 0.085), (rnd.uniform(-50, 50), rnd.uniform(-50, 50), rnd.uniform(0, 180)), mix(rgb('#ffd23c'), rgb('#f5b11b'), rnd.random())))
    beads('kern', its, m, detail=3, shape=lambda b: (b.x, b.y * (1 - 0.35 * max(0, b.x)), b.z))


@food('can_fish', elev=30)
def can_fish():
    can((0, 0, 0), '#2f6da8', '#f5efdf', r=1.05, h=0.62)
    can((0, 0, 0.66), '#2f6da8', '#f5efdf', r=1.05, h=0.62, yaw=70)


@food('coconut', elev=30)
def coconut():
    m = material('coco', None, rough=0.75, spec=0.2, bump=(18, 0.7))
    w = material('cocow', '#fffcf5', rough=0.28, sss=0.4, sss_color=(1, 0.96, 0.9), sss_scale=0.1, coat=0.4)
    a, b = rgb('#8a5f38'), rgb('#553722')
    place(blob('co', (0, 0, 0), (0.92, 0.92, 0.98), m, 0.03, 2, 1, paint=lambda p, d: mix(a, b, 0.5 + 0.9 * fbm((d.x * 1.5, d.y * 1.5, d.z * 6), 1.6, 3))), (-0.58, 0.55, 0.94), (20, 20, 0))
    # 半分に割ったもの: 外の皮・白い実（厚み）・内側のくぼみを、一続きの回転体で作る
    husk = lathe('cu', [(0.0, -0.60), (0.55, -0.40), (0.80, -0.12), (0.875, 0.0), (0.93, -0.02), (0.92, -0.22), (0.78, -0.58), (0.45, -0.82), (0.0, -0.90)], m, seg=120, rows=80,
                 paint=lambda p, th, t: mix(a, b, 0.5 + 0.9 * fbm((p.x * 1.5, p.y * 1.5, p.z * 6), 1.6, 5)))
    flesh = lathe('ci', [(0.0, -0.50), (0.36, -0.44), (0.58, -0.24), (0.655, -0.06), (0.675, 0.012), (0.72, 0.022), (0.86, 0.018), (0.885, -0.01), (0.88, -0.05)], w, seg=120, rows=90)
    group([husk, flesh], (0.66, -0.62, 0.86), (52, 0, 16))


def pouch(front, band, emblem=None, loc=(0, 0, 0), rot=(0, 0, 0), w=1.6, h=2.1, scale=1.0, shape_=None):
    """レトルトや粉の袋。文字は入れない。"""
    m = material('pouch', None, rough=0.24, coat=0.5, coat_rough=0.12, sss=0.04)
    a, b = rgb(front), rgb(band)

    def fn(sign):
        def f(u, v):
            x, z = (u - 0.5) * w, v * h
            e = math.sin(math.pi * u) ** 0.55 * math.sin(math.pi * clamp(0.02 + 0.93 * v)) ** 0.6
            y = 0.30 * e * (1 - 0.35 * v) + 0.022 * math.sin(u * 14 + v * 7) * smooth(0.0, 0.3, 1 - v)
            return (x * (1 - 0.03 * math.sin(math.pi * v)), sign * y, z)
        return f

    def paint(p, u, v):
        if v > 0.905:
            return mix(a, rgb('#ffffff'), 0.25 + 0.20 * (math.sin(v * 420) > 0))
        if 0.15 < v < 0.34:
            return b
        return a
    obs = [sheet('po', fn(s), m, 60, 80, 0.02, paint) for s in (-1, 1)]
    if emblem:
        e = rgb(emblem)
        o = disc('em', 0.40, 0.03, material('em', None, rough=0.3, coat=0.3), lambda x, y, q, z: e, rings=20, seg=90, shape=shape_)
        obs.append(place(o, (0, -0.305, h * 0.58), (90 - 3, 0, 0)))
    return group(obs, loc, rot, scale)


@food('pouch', elev=16)
def pouch_food():
    pouch('#e5793f', '#fbeed6', '#fbeed6', (0, 0, 0), (-10, 0, 14))


@food('pasta_sauce', elev=16)
def pasta_sauce():
    pouch('#c93a2c', '#fbeed6', '#fbeed6', (-0.18, 0.28, 0), (-10, 0, 14))
    b = tomato_body(1.0, '#e0452a', '#d2261a', 1.0, 0.03)
    group([b] + calyx(1.0, 6, 2), (0.82, -0.62, 0.38), (14, 10, 0), 0.46)


@food('stock', elev=20)
def stock():
    pouch('#f6e6b8', '#d99a2c', '#d99a2c', (-0.20, 0.25, 0), (-10, 0, 14))
    m = material('cube', None, rough=0.5, sss=0.2, coat=0.2)
    pt = lambda p: mix(rgb('#d9a24a'), rgb('#b97f30'), 0.5 + 0.8 * n3((p.x * 9, p.y * 9, p.z * 9), 1, 1))
    place(box('c', (0.44, 0.44, 0.40), m, 0.05, pt, cuts=12), (0.72, -0.72, 0.20), (0, 0, 30))
    place(box('c', (0.44, 0.44, 0.40), m, 0.05, pt, cuts=12), (1.20, -0.42, 0.20), (0, 0, 62))


@food('flour', elev=18, light=0.90)
def flour():
    pouch('#fbf5e6', '#4f86bd', '#4f86bd', (-0.18, 0.28, 0), (-8, 0, 14), w=1.5, h=1.9)
    m = material('powder', None, rough=0.9, sss=0.3, sss_color=(1, 0.95, 0.9), sss_scale=0.06, spec=0.1)
    blob('pw', (0.74, -0.62, 0.0), (0.62, 0.50, 0.36), m, 0.05, 3, 2, paint=lambda p, d: rgb('#fffaf0'))


@food('panko', elev=36)
def panko():
    bowl(1.15, 0.70, '#f8f4ea', '#f8f4ea', rim='#35528a', deep=0.7)
    m = material('panko', None, rough=0.8, sss=0.2, spec=0.15)
    rnd = random.Random(3)
    its = []
    for k in range(700):
        q = math.sqrt((k + 0.5) / 700)
        a = k * 2.39996
        r = rnd.uniform(0.030, 0.062)
        its.append(((0.98 * q * math.cos(a), 0.98 * q * math.sin(a), 0.60 + 0.42 * (1 - q * q) + rnd.uniform(-0.05, 0.05)), (r * 1.5, r, r * 0.7), (rnd.uniform(0, 180), rnd.uniform(0, 180), 0), mix(rgb('#fbe6bd'), rgb('#e6b973'), rnd.random())))
    beads('pk', its, m, detail=1)
    blob('pb', (0, 0, 0.52), (1.0, 1.0, 0.40), m, 0.02, 3, 1, paint=lambda p, d: rgb('#ecc98d'))


def bottle(liquid, cap, label, label2, loc=(0, 0, 0), scale=1.0, h=2.4, r=0.50, glass=0.0, yaw=0.0, neck=0.17, shoulder=0.70, emblem=None):
    """調味料のびん。文字は入れない。"""
    m = material('liq', None, rough=0.08, sss=0.10, sss_color=(1.0, 0.6, 0.3), sss_scale=0.08, coat=1.0, coat_rough=0.03, spec=0.6)
    L, C = rgb(liquid), rgb(cap)
    s = h * shoulder
    pts = [(0.0, h), (neck, h), (neck, h - 0.18), (neck * 1.05, s + (h - s) * 0.45), (r * 0.72, s + 0.10), (r * 0.98, s - 0.10), (r, s - 0.28), (r, 0.35), (r, 0.10), (r * 0.90, 0.0), (0.0, 0.0)]
    body = lathe('btl', pts, m, seg=110, rows=170, paint=lambda p, th, t: mix(L, rgb('#ffffff'), 0.05 + 0.10 * smooth(0.6, 1.0, p.z / h)))
    cm = material('cap', None, rough=0.3, coat=0.5, coat_rough=0.1)
    cp = lathe('cap', [(0.0, h + 0.26), (neck * 1.05, h + 0.26), (neck * 1.28, h + 0.20), (neck * 1.30, h - 0.06), (neck * 1.18, h - 0.08), (neck, h - 0.08)], cm, seg=80, rows=60, paint=lambda p, th, t: C, shape=lambda p, th, t: (p.x * (1 + 0.012 * math.cos(26 * th)), p.y * (1 + 0.012 * math.cos(26 * th)), p.z))
    lm = material('label', None, rough=0.42, coat=0.2)
    a, b = rgb(label), rgb(label2)
    z0, z1 = h * 0.16, h * 0.50
    lab = lathe('lab', [(r * 1.0, z1), (r * 1.012, z1 - 0.01), (r * 1.012, z0 + 0.01), (r * 1.0, z0)], lm, seg=130, rows=50, paint=lambda p, th, t: b if (t < 0.12 or t > 0.88) else a)
    obs = [body, cp, lab]
    if emblem:
        e = rgb(emblem)
        for q in (-90,):
            d = disc('em', r * 0.44, 0.02, lm, lambda x, y, qq, z: e, rings=16, seg=70)
            for v in d.data.vertices:  # びんの丸みに沿わせる
                x = v.co.x
                v.co.z -= r - math.sqrt(max(0.0, r * r - x * x))
            obs.append(place(d, (0, -(r * 1.012 + 0.012), (z0 + z1) / 2), (90, 0, 0)))
    return group(obs, loc, (0, 0, yaw), scale)


@food('soy_sauce', elev=14)
def soy_sauce():
    bottle('#3a1710', '#d23a2a', '#fbf3e2', '#d23a2a', emblem='#d23a2a')


@food('mirin', elev=14)
def mirin():
    bottle('#d9932e', '#fbf3e2', '#fbf3e2', '#c8842a', emblem='#c8842a')


@food('sake', elev=14)
def sake():
    bottle('#cfe3d2', '#3c7a58', '#fbf6ea', '#3c7a58', emblem='#3c7a58', h=2.7, r=0.46, shoulder=0.64)


@food('vinegar', elev=14)
def vinegar():
    bottle('#f0dc9a', '#4d9a58', '#fbf6ea', '#4d9a58', emblem='#4d9a58')


@food('oil', elev=14)
def oil():
    bottle('#fbc530', '#f3a01e', '#fff6df', '#f3a01e', emblem='#f3a01e', r=0.58, h=2.3, shoulder=0.74)


@food('sesame_oil', elev=14)
def sesame_oil():
    bottle('#a4561c', '#f3c12e', '#fbeed2', '#b9441f', emblem='#b9441f')


@food('olive_oil', elev=14)
def olive_oil():
    bottle('#8a9b34', '#33472a', '#fbf6ea', '#5d7a34', emblem='#7c9444', h=2.75, r=0.42, shoulder=0.66)


@food('sauce', elev=14)
def sauce():
    bottle('#4a2412', '#ffffff', '#f2b33a', '#8a3a1c', emblem='#8a3a1c', r=0.55, h=2.2, shoulder=0.76)


@food('fish_sauce', elev=14)
def fish_sauce():
    bottle('#b5602a', '#3f86cf', '#fbf6ea', '#3f86cf', emblem='#3f86cf', h=2.7, r=0.44, shoulder=0.66)


def squeeze(color, cap, dark, loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
    """ケチャップ・マヨネーズのやわらかい容器。"""
    m = material('sq', None, rough=0.22, sss=0.2, sss_color=(1.0, 0.6, 0.4), sss_scale=0.1, coat=0.6, coat_rough=0.08)
    a, d = rgb(color), rgb(dark)
    prof = [(0.0, 2.05), (0.17, 2.05), (0.20, 1.92), (0.34, 1.72), (0.56, 1.42), (0.62, 1.05), (0.60, 0.55), (0.60, 0.22), (0.54, 0.04), (0.0, 0.0)]
    body = lathe('sq', prof, m, seg=110, rows=130, shape=lambda p, th, t: (p.x * 1.10, p.y * lerp(0.80, 1.0, smooth(1.4, 2.0, p.z)), p.z), paint=lambda p, th, t: mix(a, d, 0.25 * smooth(0.6, 0.0, p.z)))
    cm = material('cap', cap, rough=0.3, coat=0.5)
    c = lathe('cp', [(0.0, 2.62), (0.09, 2.62), (0.13, 2.52), (0.16, 2.32), (0.26, 2.26), (0.27, 2.06), (0.25, 2.0), (0.10, 2.0)], cm, seg=70, rows=60)
    return group([body, c], loc, rot, scale)


@food('ketchup', elev=14)
def ketchup():
    squeeze('#dd2f20', '#fdfaf3', '#b01e14')
    e = disc('em', 0.30, 0.03, material('em', None, rough=0.3, coat=0.3), lambda x, y, q, z: rgb('#fff3e2'), rings=16, seg=70)
    place(e, (0, -0.505, 0.95), (90, 0, 0))


@food('mayonnaise', elev=14, light=0.92)
def mayonnaise():
    squeeze('#fff0c0', '#d23a2a', '#f3dc9a')
    e = disc('em', 0.30, 0.03, material('em', None, rough=0.3, coat=0.3), lambda x, y, q, z: rgb('#d23a2a'), rings=16, seg=70)
    place(e, (0, -0.505, 0.95), (90, 0, 0))


def shaker(content, cap, loc=(0, 0, 0), scale=1.0, level=1.0, holes=7, hole='#5b5148'):
    gm = material('jar', None, rough=0.06, sss=0.15, sss_color=(1, 0.95, 0.9), sss_scale=0.06, coat=1.0, coat_rough=0.02, spec=0.6)
    a = rgb(content)
    body = lathe('jar', [(0.0, 1.42), (0.44, 1.42), (0.48, 1.30), (0.50, 0.9), (0.56, 0.2), (0.55, 0.05), (0.48, 0.0), (0.0, 0.0)], gm, seg=110, rows=120, shape=lambda p, th, t: (p.x * (1 + 0.022 * math.cos(8 * th) * smooth(1.3, 1.1, p.z)), p.y * (1 + 0.022 * math.cos(8 * th) * smooth(1.3, 1.1, p.z)), p.z),
                 paint=lambda p, th, t: mix(a, rgb('#ffffff'), 0.55 * smooth(level - 0.02, level + 0.02, p.z) + 0.10 * n3((p.x * 12, p.y * 12, p.z * 12), 1, 1)))
    cm = material('cap', cap, rough=0.25, coat=0.6, coat_rough=0.08)
    c = lathe('cp', [(0.0, 1.98), (0.22, 1.95), (0.42, 1.82), (0.49, 1.62), (0.50, 1.40), (0.48, 1.36), (0.40, 1.36)], cm, seg=90, rows=60)
    hs = [((0.17 * math.cos(q) if k else 0, 0.17 * math.sin(q) if k else 0, 1.965 if k == 0 else 1.945), (0.036, 0.036, 0.02), None, rgb(hole)) for k, q in enumerate([0] + [i / (holes - 1) * TAU for i in range(holes - 1)])]
    return group([body, c, beads('hole', hs, material('hole', None, rough=0.7), detail=2)], loc, (0, 0, 0), scale)


@food('salt', elev=24, light=0.88)
def salt():
    shaker('#f7f8fa', '#4f86bd', level=1.02)


@food('pepper', elev=24)
def pepper_():
    shaker('#6b5a4c', '#2f2a28', level=1.02, hole='#d8cdbb')


@food('spice', elev=24)
def spice():
    shaker('#e0921c', '#c9482a', level=1.02, hole='#7a2a16')


@food('sugar', elev=30, light=0.86)
def sugar():
    m = material('sugar', None, rough=0.45, sss=0.4, sss_color=(1, 0.97, 0.94), sss_scale=0.08, coat=0.25, bump=(70, 0.5))
    w = lambda p: rgb('#fffefb')
    for x, y, z, r in ((-0.46, 0.25, 0.34, 18), (0.42, 0.30, 0.34, -22), (0.05, -0.48, 0.34, 34), (0.02, 0.10, 1.00, 8)):
        place(box('s', (0.70, 0.70, 0.66), m, 0.06, w, cuts=6), (x, y, z), (0, 0, r))


@food('miso', elev=34)
def miso():
    m = material('misotub', None, rough=0.28, coat=0.5, coat_rough=0.1, sss=0.05)
    a, b = rgb('#f8f2e2'), rgb('#c0532f')
    lathe('tub', [(0.0, 0.52), (0.92, 0.55), (0.96, 0.80), (1.0, 0.86), (1.08, 0.86), (1.08, 0.78), (1.02, 0.72), (0.92, 0.10), (0.86, 0.0), (0.0, 0.0)], m, seg=130, rows=140, paint=lambda p, th, t: b if t > 0.62 and 0.20 < p.z < 0.52 else a)
    pm = material('miso', None, rough=0.42, sss=0.25, sss_color=(1.0, 0.55, 0.2), sss_scale=0.08, coat=0.35, coat_rough=0.2, bump=(30, 0.35))
    c1, c2 = rgb('#c07a34'), rgb('#9c5a20')

    def shape(p, th, t):
        r = math.hypot(p.x, p.y)
        return (p.x, p.y, p.z + 0.055 * math.sin(r * 10 - th) * smooth(0.92, 0.6, r))
    lathe('miso', [(0.0, 1.16), (0.12, 1.08), (0.34, 0.96), (0.66, 0.88), (0.92, 0.84), (0.95, 0.70)], pm, seg=130, rows=80, shape=shape, paint=lambda p, th, t: mix(c1, c2, 0.5 + 0.7 * fbm((p.x, p.y, p.z), 2.4, 3)))


def paste_jar(paste, cap, label):
    m = material('jar', None, rough=0.08, sss=0.15, sss_color=(1.0, 0.4, 0.2), sss_scale=0.06, coat=1.0, coat_rough=0.03)
    a, l = rgb(paste), rgb(label)
    lathe('jar', [(0.0, 1.30), (0.56, 1.30), (0.60, 1.20), (0.72, 1.08), (0.76, 0.85), (0.76, 0.20), (0.72, 0.04), (0.0, 0.0)], m, seg=120, rows=130, paint=lambda p, th, t: mix(a, rgb('#1c0a06'), 0.20 * (0.5 + 0.5 * n3((p.x * 5, p.y * 5, p.z * 5), 1, 1))))
    lm = material('lab', None, rough=0.4, coat=0.2)
    lathe('lab', [(0.762, 0.86), (0.772, 0.85), (0.772, 0.27), (0.762, 0.26)], lm, seg=130, rows=40, paint=lambda p, th, t: rgb('#fbf3e2') if 0.12 < t < 0.88 else l)
    e = disc('em', 0.20, 0.02, lm, lambda x, y, q, z: l, rings=16, seg=70)
    for v in e.data.vertices:
        v.co.z -= 0.772 - math.sqrt(max(0.0, 0.772 ** 2 - v.co.x ** 2))
    place(e, (0, -0.784, 0.56), (90, 0, 0))
    cm = material('cap', cap, rough=0.28, coat=0.6, coat_rough=0.08)
    lathe('cp', [(0.0, 1.66), (0.60, 1.66), (0.68, 1.60), (0.69, 1.34), (0.66, 1.30), (0.4, 1.30)], cm, seg=120, rows=60, shape=lambda p, th, t: (p.x * (1 + 0.008 * math.cos(40 * th)), p.y * (1 + 0.008 * math.cos(40 * th)), p.z))


@food('paste_red', elev=22)
def paste_red():
    paste_jar('#b9281a', '#c93a2a', '#c93a2a')


@food('paste_brown', elev=22)
def paste_brown():
    paste_jar('#4a2414', '#d9a33a', '#8a4a24')


@food('paste_green', elev=22)
def paste_green():
    paste_jar('#5f8a35', '#4d8a45', '#4d8a45')


@food('jam', elev=22)
def jam():
    paste_jar('#c21f34', '#f3e6d0', '#d8475a')
    from foods import strip_leaf
    m = material('ichigo', None, rough=0.2, sss=0.25, sss_color=(1.0, 0.2, 0.15), sss_scale=0.10, coat=0.7, coat_rough=0.07)
    sm = material('seed', None, rough=0.4)
    prof = [(0.0, 0.42), (0.20, 0.40), (0.38, 0.26), (0.42, 0.05), (0.34, -0.22), (0.18, -0.46), (0.05, -0.56), (0.0, -0.57)]
    b = lathe('ic', prof, m, paint=lambda p, th, t: mix(rgb('#dd2433'), rgb('#f04a4a'), smooth(0.2, 0.42, p.z)))
    from studio import spline
    sp = spline(prof, 30)
    its = []
    for i in range(3, 27, 3):
        r, z = sp[i]
        n = max(3, int(r * 22))
        for j in range(n):
            q = (j + 0.5 * (i % 2)) / n * TAU
            its.append(((r * math.cos(q) * 1.0, r * math.sin(q), z), (0.016, 0.016, 0.030), None, rgb('#ffe08a')))
    g = green_mat('hj', '#4f9a35')
    lv = []
    for k in range(7):
        q = k / 7 * TAU
        d, s = Vector((math.cos(q), math.sin(q), 0)), Vector((-math.sin(q), math.cos(q), 0))
        lv.append(strip_leaf('hl', [Vector((0, 0, 0.42)), d * 0.18 + Vector((0, 0, 0.47)), d * 0.36 + Vector((0, 0, 0.42))], lambda u: 0.075 * math.sin(math.pi * clamp(0.2 + 0.78 * u)), g, s, fold=0.2, thick=0.02))
    group([b, beads('is', its, sm, detail=1)] + lv, (0.92, -0.62, 0.42), (58, 0, 30), 0.92)


def roux(col, col2):
    m = material('roux', None, rough=0.34, sss=0.1, sss_color=(1.0, 0.6, 0.3), sss_scale=0.05, coat=0.35, coat_rough=0.18)
    a, b = rgb(col), rgb(col2)
    pt = lambda p: mix(a, b, 0.5 + 0.8 * n3((p.x * 5, p.y * 5, p.z * 5), 1, 1))

    def slab(nx, ny, loc, rot):
        obs = [place(box('rb', (0.62 * nx + 0.06, 0.62 * ny + 0.06, 0.22), m, 0.04, pt, cuts=8), (0, 0, 0.11))]
        for i in range(nx):
            for j in range(ny):
                obs.append(place(box('r', (0.55, 0.55, 0.26), m, 0.085, pt, cuts=8), ((i - (nx - 1) / 2) * 0.62, (j - (ny - 1) / 2) * 0.62, 0.28)))
        return group(obs, loc, rot)
    slab(3, 2, (-0.12, 0.34, 0.0), (0, 0, 22))
    slab(2, 1, (0.55, -0.72, 0.0), (0, 0, 4))


@food('curry_roux', elev=42)
def curry_roux():
    roux('#a8622a', '#7f431a')


@food('stew_roux', elev=42, light=0.92)
def stew_roux():
    roux('#fbeec6', '#f0d99a')


@food('red_chili', elev=46)
def red_chili():
    m = material('chili', None, rough=0.2, sss=0.12, sss_color=(1.0, 0.1, 0.05), sss_scale=0.05, coat=0.75, coat_rough=0.06)
    g = green_mat('cg', '#6f9a3a')

    def one(loc, yaw, bend, sc):
        rad = lambda t: 0.27 * (1 - t) ** 0.62 * (0.75 + 0.25 * smooth(0, 0.12, t)) + 0.012
        b = tube('ch', [(-1.3, 0, 0), (-0.5, bend, 0.02), (0.5, bend, 0.02), (1.4, -bend * 0.8, 0)], rad, m, seg=60, rows=120, paint=lambda p, a, t, r: mix(rgb('#dd2418'), rgb('#a8130d'), 0.5 + 0.6 * n3((math.cos(a), math.sin(a), t * 6), 1.3, 2)))
        c = tube('cc', [(-1.24, 0, 0), (-1.36, 0, 0), (-1.50, 0, 0.02), (-1.78, -0.08, 0.10)], lambda t: lerp(0.235, 0.055, smooth(0.10, 0.55, t)), g, seg=30, rows=30)
        return group([b, c], loc, (0, 0, yaw), sc)
    one((-0.05, 0.48, 0.28), 34, 0.22, 1.0)
    one((0.05, -0.36, 0.28), 24, -0.20, 1.0)


# ---------------------------------------------------------------- 乾物

@food('sesame', elev=36)
def sesame():
    bowl(1.0, 0.58, '#35528a', '#f8f4ea', deep=0.6)
    m = material('goma', None, rough=0.4, sss=0.2, coat=0.25)
    rnd = random.Random(5)
    its = []
    for k in range(900):
        q = math.sqrt((k + 0.5) / 900)
        a = k * 2.39996
        its.append(((0.86 * q * math.cos(a), 0.86 * q * math.sin(a), 0.45 + 0.36 * (1 - q * q) + rnd.uniform(-0.02, 0.02)), (0.056, 0.034, 0.022), (rnd.uniform(-35, 35), rnd.uniform(-35, 35), rnd.uniform(0, 180)), mix(rgb('#fbe9c4'), rgb('#d9ae6c'), rnd.random())))
    beads('goma', its, m, detail=2, shape=lambda b: (b.x, b.y * (1 - 0.42 * max(0, b.x)), b.z))
    blob('gb', (0, 0, 0.42), (0.88, 0.88, 0.34), m, 0, 1, 0, paint=lambda p, d: rgb('#d3a867'))


@food('katsuobushi', elev=34)
def katsuobushi():
    m = material('katsuo', None, rough=0.4, sss=0.35, sss_color=(1.0, 0.6, 0.45), sss_scale=0.08, coat=0.2)
    rnd = random.Random(9)
    a, b, w = rgb('#e2a386'), rgb('#bd7055'), rgb('#f8d6c2')
    for k in range(120):
        q = math.sqrt(rnd.random())
        az = rnd.uniform(0, TAU)
        x, y = 1.12 * q * math.cos(az), 0.92 * q * math.sin(az)
        z = 0.14 + 0.78 * (1 - q ** 1.9) * rnd.uniform(0.62, 1.0)
        curl, ln, wd, seed = rnd.uniform(1.2, 3.0) * rnd.choice((-1, 1)), rnd.uniform(0.34, 0.58), rnd.uniform(0.11, 0.21), k * 1.1

        def fn(u, v, curl=curl, ln=ln, wd=wd, seed=seed):
            q_ = (u - 0.5) * curl
            return (ln / curl * math.sin(q_), (v - 0.5) * 2 * wd * (0.7 + 0.3 * math.sin(math.pi * u)), ln / curl * (1 - math.cos(q_)) + 0.03 * math.sin(v * 5 + seed))
        c = mix(mix(a, b, rnd.random()), w, 0.35 * rnd.random())
        o = sheet('kf', fn, m, 12, 6, 0.010, lambda p, u, v, c=c: mix(c, w, 0.4 * abs(v - 0.5) * 2))
        place(o, (x, y, z), (rnd.uniform(-55, 55), rnd.uniform(-55, 55), rnd.uniform(0, 360)))


@food('wakame', elev=34)
def wakame():
    m = material('wakame', None, rough=0.18, sss=0.2, sss_color=(0.3, 0.7, 0.2), sss_scale=0.06, coat=0.8, coat_rough=0.06)
    rnd = random.Random(3)
    a, b = rgb('#3a6b34'), rgb('#1f4a2a')
    for k in range(26):
        q = math.sqrt((k + 0.4) / 26)
        az = k * 2.39996
        x, y = 0.86 * q * math.cos(az), 0.72 * q * math.sin(az)
        z = 0.12 + 0.52 * (1 - q ** 1.9) + rnd.uniform(-0.02, 0.05)
        seed = k * 1.9

        def fn(u, v, seed=seed):
            s = (v - 0.5) * 2
            e = abs(s) ** 1.5
            return ((u - 0.5) * 1.05, s * 0.34, 0.12 * math.sin(u * 6 + seed) + 0.11 * e * math.sin(u * 21 + seed + s) + 0.05 * s)
        o = sheet('wk', fn, m, 60, 21, 0.03, lambda p, u, v, seed=seed: mix(mix(a, b, 0.5 + 0.7 * n3((u * 5, v * 4, seed), 1, 1)), rgb('#6f9a4a'), 0.35 * smooth(0.6, 1.0, abs(v - 0.5) * 2)))
        place(o, (x, y, z), (rnd.uniform(-24, 24), rnd.uniform(-20, 20), rnd.uniform(0, 180)))


@food('nori', elev=36)
def nori():
    m = material('nori', None, rough=0.34, coat=0.35, coat_rough=0.2, bump=(40, 0.6))
    a, b = rgb('#1f3a2c'), rgb('#12231d')
    for k in range(4):
        def fn(u, v, k=k):
            return ((u - 0.5) * 1.75, (v - 0.5) * 2.0, 0.045 * k + 0.05 * math.sin(u * 4 + k * 1.3) * v + 0.02 * math.sin(v * 9 + k))
        o = sheet('nr', fn, m, 40, 46, 0.022, lambda p, u, v, k=k: mix(a, b, 0.5 + 0.9 * n3((u * 13, v * 13, k), 1, k)))
        place(o, (0.05 * k - 0.05, 0.07 * k, 0.12 + 0.05 * k), (0, 0, 22 + 9 * k))


@food('peanut', elev=40)
def peanut():
    m = material('nuts', None, rough=0.6, sss=0.12, spec=0.25)
    a, b = rgb('#e2b375'), rgb('#bf8748')

    def one(loc, yaw, sc=1.0):
        rad = lambda t: 0.40 * math.sin(math.pi * clamp(0.03 + 0.94 * t)) ** 0.55 * (1 - 0.24 * math.exp(-((t - 0.5) / 0.11) ** 2))
        net = lambda q, t: abs(math.sin(q * 5)) ** 6 * 0.5 + abs(math.sin(t * 34)) ** 8 * 0.5
        return place(tube('pn', [(-0.95, 0, 0), (-0.3, 0.03, 0), (0.3, 0.03, 0), (0.95, 0, 0)], rad, m, seg=100, rows=170, shape=lambda q, t: 1 + 0.045 * net(q, t), paint=lambda p, q, t, r: mix(b, a, clamp(0.35 + 0.75 * net(q, t) + 0.3 * n3((math.cos(q), math.sin(q), t * 4), 1.4, 1)))), loc, (0, 0, yaw), sc)
    one((-0.30, 0.55, 0.40), 32)
    one((0.35, -0.35, 0.40), 12)
    km = material('kern', None, rough=0.35, sss=0.25, coat=0.3)
    beads('pk', [((-0.85, -0.45, 0.20), (0.29, 0.20, 0.20), (0, 0, 40), rgb('#f3d9a4')), ((-0.48, -0.88, 0.20), (0.29, 0.20, 0.20), (0, 0, -20), rgb('#efcf95'))], km, detail=4)


@food('beans', elev=36)
def beans():
    bowl(1.15, 0.74, '#f8f4ea', '#f8f4ea', rim='#c0532f', band='#c0532f', deep=0.6)
    m = material('mame', None, rough=0.2, sss=0.2, sss_color=(1.0, 0.6, 0.4), sss_scale=0.07, coat=0.7, coat_rough=0.07)
    rnd = random.Random(8)
    its = []
    cs = ['#9c2f2a', '#f1e1b8', '#d9b06a', '#7a241f', '#e9d3a0', '#6fa04a']
    for k in range(100):
        q = math.sqrt((k + 0.5) / 100)
        a = k * 2.39996
        its.append(((0.94 * q * math.cos(a), 0.94 * q * math.sin(a), 0.62 + 0.34 * (1 - q * q) + rnd.uniform(-0.04, 0.04)), (0.185, 0.125, 0.115), (rnd.uniform(-35, 35), rnd.uniform(-35, 35), rnd.uniform(0, 180)), rgb(cs[rnd.randrange(6)])))
    beads('mm', its, m, detail=3, shape=lambda b: (b.x, b.y + 0.25 * b.x * b.x, b.z))
    blob('bb', (0, 0, 0.52), (0.96, 0.96, 0.28), m, 0, 1, 0, paint=lambda p, d: rgb('#b98a5a'))


@food('koya_dofu', elev=36, light=0.92)
def koya_dofu():
    m = material('koya', None, rough=0.75, sss=0.3, sss_color=(1.0, 0.85, 0.6), sss_scale=0.1, spec=0.2, bump=(22, 0.8))
    pt = lambda p: mix(rgb('#f8e8c0'), rgb('#ecd29a'), 0.5 + 0.8 * n3((p.x * 5, p.y * 5, p.z * 5), 1, 1))
    place(box('k', (1.5, 1.05, 0.42), m, 0.06, pt, cuts=20), (-0.18, 0.40, 0.21), (0, 0, 20))
    place(box('k', (1.5, 1.05, 0.42), m, 0.06, pt, cuts=20), (0.24, -0.30, 0.52), (10, 0, 6))


@food('fu', elev=36)
def fu():
    m = material('fu', None, rough=0.7, sss=0.3, sss_color=(1.0, 0.85, 0.6), sss_scale=0.08, spec=0.2, bump=(26, 0.6))
    w, e, br = rgb('#fdf3da'), rgb('#eab564'), rgb('#c98436')

    def one(loc, rot, k):
        def paint(x, y, q, z):
            c = mix(w, rgb('#f6e2b4'), 0.5 + 0.8 * n3((x * 6, y * 6, k), 1, k))
            return mix(c, mix(e, br, 0.5 + 0.8 * n3((x * 5, y * 5, z * 5 + k), 1, 2)), smooth(0.80, 0.90, q))
        return place(disc('fu', 0.60, 0.42, m, paint, rings=40, seg=90, bevel=0.45, shape=lambda th: 1 + 0.03 * math.sin(4 * th + k)), loc, rot)
    for k, (x, y, z, r) in enumerate([(-0.72, 0.42, 0.22, (0, 0, 0)), (0.46, 0.62, 0.22, (0, 0, 0)), (-0.12, -0.52, 0.22, (0, 0, 0)), (0.98, -0.36, 0.34, (36, 20, 0)), (-0.06, 0.24, 0.62, (12, -10, 0))]):
        one((x, y, z), r, k * 2.2)


# ---------------------------------------------------------------- 惣菜・冷凍

@food('karaage', elev=32)
def karaage():
    plate(1.55, '#f8f4ea', '#35528a', h=0.26)
    m = material('kara', None, rough=0.42, sss=0.12, sss_color=(1.0, 0.5, 0.15), sss_scale=0.06, coat=0.3, coat_rough=0.2, bump=(16, 0.9))
    a, b, c = rgb('#d98a35'), rgb('#b8621f'), rgb('#eab767')
    for k, (x, y, z, r) in enumerate([(-0.52, 0.32, 0.46, 0.50), (0.42, 0.42, 0.46, 0.48), (-0.05, -0.30, 0.44, 0.50), (0.02, 0.18, 1.00, 0.46), (0.74, -0.28, 0.40, 0.38)]):
        blob('ka', (x, y, z), (r, r * 0.88, r * 0.80), m, 0.20, 2.4, k * 3.3, paint=lambda p, d, k=k: mix(mix(a, b, 0.5 + 0.8 * fbm(d, 3, k)), c, 0.6 * smooth(0.25, 0.7, fbm(d, 5, k + 5))))
    lm = material('lem', None, rough=0.25, sss=0.3, coat=0.5)

    def face(x, y, q, z):
        if q > 0.90:
            return rgb('#ffd91f')
        if q > 0.80:
            return rgb('#fdf6d2')
        k = abs(((math.atan2(y, x) / TAU * 8) % 1.0) - 0.5) * 2
        return rgb('#fdf4c0') if q < 0.1 or k > 1 - 0.09 / max(q, 0.1) else rgb('#ffe250')
    place(disc('l', 0.42, 0.16, lm, face, rings=50, seg=120), (-0.72, -0.62, 0.38), (38, 0, -20))


@food('croquette', elev=30)
def croquette():
    m = material('koro', None, rough=0.55, sss=0.12, sss_color=(1.0, 0.55, 0.2), sss_scale=0.05, coat=0.15, bump=(38, 1.0))
    a, b = rgb('#dd9a45'), rgb('#b96f26')
    f = lambda k: (lambda p, d: mix(a, b, 0.5 + 0.9 * fbm(d, 4, k)))
    sh = lambda p, d: (math.copysign(abs(p.x) ** 0.92, p.x), p.y, math.copysign(min(abs(p.z), 0.34) if abs(p.z) < 0.34 else 0.34 + (abs(p.z) - 0.34) * 0.35, p.z))
    place(blob('k', (0, 0, 0), (1.05, 0.74, 0.44), m, 0.05, 6, 1, paint=f(1), shape=sh, detail=6), (-0.25, 0.42, 0.40), (0, 0, 20))
    place(blob('k', (0, 0, 0), (1.05, 0.74, 0.44), m, 0.05, 6, 5, paint=f(5), shape=sh, detail=6), (0.28, -0.42, 0.62), (24, 0, 8))


@food('potato_salad', elev=34)
def potato_salad():
    bowl(1.2, 0.66, '#5a8f6a', '#f8f4ea', deep=0.7)
    m = material('ps', None, rough=0.42, sss=0.35, sss_color=(1.0, 0.85, 0.5), sss_scale=0.1, coat=0.25)
    blob('ps', (0, 0, 0.62), (0.92, 0.88, 0.62), m, 0.16, 2.8, 3, paint=lambda p, d: mix(rgb('#fdeeb8'), rgb('#f3d98a'), 0.5 + 0.7 * fbm(d, 4, 1)))
    from foods import cucumber_slice
    for x, y, z, rot in ((-0.36, -0.52, 1.02, (38, -16, 0)), (0.34, -0.58, 0.96, (42, 20, 30)), (0.10, 0.05, 1.27, (-8, 6, 80))):
        place(cucumber_slice(0.27, 0.06, 1), (x, y, z), rot)
    cm = material('nin', '#ef7a2a', rough=0.3, sss=0.2, coat=0.4)
    for x, y, z, r in ((-0.02, -0.66, 0.98, 20), (0.50, -0.10, 1.13, 60), (-0.52, -0.05, 1.10, 100), (0.12, -0.34, 1.20, 40)):
        place(box('n', (0.19, 0.17, 0.10), cm, 0.02), (x, y, z), (30, 10, r))


@food('mixed_veg', elev=36)
def mixed_veg():
    m = material('mv', None, rough=0.24, sss=0.2, sss_color=(0.9, 0.8, 0.3), sss_scale=0.06, coat=0.55, coat_rough=0.1)
    rnd = random.Random(6)
    peas, kern = [], []
    cm = material('mvc', '#f07b28', rough=0.3, sss=0.2, coat=0.4)
    for k in range(120):
        q = math.sqrt((k + 0.5) / 120)
        a = k * 2.39996
        c = (1.12 * q * math.cos(a), 0.92 * q * math.sin(a), 0.14 + 0.66 * (1 - q ** 2.0) + rnd.uniform(-0.03, 0.03))
        j = k % 3
        if j == 0:
            peas.append((c, (0.135, 0.135, 0.130), None, mix(rgb('#6fb83a'), rgb('#4f9a30'), rnd.random())))
        elif j == 1:
            kern.append((c, (0.135, 0.110, 0.095), (rnd.uniform(-50, 50), rnd.uniform(-50, 50), rnd.uniform(0, 180)), mix(rgb('#ffd23c'), rgb('#f5b11b'), rnd.random())))
        else:
            place(box('mc', (0.21, 0.21, 0.21), cm, 0.03), c, (rnd.uniform(0, 90), rnd.uniform(0, 90), rnd.uniform(0, 90)))
    beads('pea', peas, m, detail=3)
    beads('ker', kern, m, detail=3, shape=lambda b: (b.x, b.y * (1 - 0.35 * max(0, b.x)), b.z))
    blob('mb', (0, 0, 0.1), (1.0, 0.8, 0.52), m, 0.02, 2, 1, paint=lambda p, d: rgb('#c98f28'))


@food('gyoza', elev=44)
def gyoza():
    """焼き餃子。店のように、焼き目を上にして並べる。"""
    plate(1.75, '#f8f4ea', '#35528a', h=0.22)
    m = material('gyoza', None, rough=0.3, sss=0.3, sss_color=(1.0, 0.85, 0.6), sss_scale=0.08, coat=0.5, coat_rough=0.12)
    w, w2, g, br = rgb('#fbeccb'), rgb('#e9cb92'), rgb('#dd9238'), rgb('#94501c')

    def one(loc, yaw, seed):
        def fn(p, d):
            # 上が平らな焼き目、奥の下へ、ひだを寄せた皮がすぼまる
            x = d.x * 1.02
            bend = -0.16 * d.x ** 2
            if d.z > 0:
                return (x * (1 - 0.05 * d.z), d.y * 0.32 * (1 - 0.18 * d.x ** 4) + bend, 0.30 + 0.05 * d.z)
            k = -d.z
            fold = smooth(0.15, 0.8, k) * (1 - d.x ** 4)
            return (x, d.y * 0.36 * (1 - 0.35 * k) + bend + 0.16 * k + 0.05 * fold * math.sin(d.x * 19), 0.30 - 0.50 * k + 0.02 * fold * math.cos(d.x * 19))

        def paint(p, d):
            c = mix(w, w2, 0.8 * smooth(0.1, 0.9, math.sin(d.x * 19 + 0.8)) * smooth(0.10, 0.5, -d.z))
            top = smooth(0.02, 0.28, d.z + 0.06 * fbm(d, 4, seed))
            brown = mix(g, br, smooth(0.35, 0.95, d.z + 0.45 * fbm((d.x * 3, d.y * 3, seed), 1.4, seed)))
            return mix(c, brown, top)
        return place(blob('gz', (0, 0, 0), (1, 1, 1), m, 0, 1, 0, paint=paint, shape=fn, detail=6), loc, (14, 0, yaw))
    for k in range(5):
        one((0.03 * (k % 2), 0.98 - 0.52 * k, 0.40), 0, 3.1 * k)


@food('hamburg', elev=32)
def hamburg():
    plate(1.6, '#f8f4ea', '#35528a', h=0.22)
    m = material('hb', None, rough=0.45, sss=0.12, sss_color=(1.0, 0.4, 0.2), sss_scale=0.06, coat=0.3, bump=(18, 0.8))
    a, b = rgb('#9a5a30'), rgb('#6e3a1c')
    blob('h', (-0.15, 0.10, 0.42), (1.05, 0.82, 0.40), m, 0.07, 3, 2, paint=lambda p, d: mix(a, b, 0.5 + 0.9 * fbm(d, 4, 2)), detail=6)
    sm = material('ds', None, rough=0.1, sss=0.15, sss_color=(1.0, 0.3, 0.1), coat=0.9, coat_rough=0.04)

    def sf(p, d):
        r = math.hypot(d.x, d.y)
        th = math.atan2(d.y, d.x)
        k = 1 + 0.16 * math.sin(5 * th + 1) * smooth(0.4, 1.0, r)
        return (p.x * k, p.y * k, max(p.z, 0) + 0.40 * math.sqrt(max(0, 1 - min(1, (p.x * k / 1.12) ** 2 + (p.y * k / 0.88) ** 2))) - 0.02)
    blob('s', (-0.15, 0.10, 0.44), (0.86, 0.66, 0.07), sm, 0, 1, 0, shape=sf, paint=lambda p, d: rgb('#5a2010'))
    cm = material('nin', '#ef7a2a', rough=0.25, sss=0.2, coat=0.5)
    place(blob('n', (0, 0, 0), (0.34, 0.19, 0.18), cm), (0.86, -0.66, 0.30), (0, 0, 30))
    gm = material('bro', None, rough=0.6, sss=0.1)
    rnd = random.Random(1)
    its = []
    for (cx, cy, cz, r) in ((1.05, 0.10, 0.52, 0.22), (1.22, 0.32, 0.50, 0.18), (0.95, 0.38, 0.52, 0.18)):
        for i in range(120):
            z = 1 - 1.5 * (i + 0.5) / 120
            q = math.sqrt(max(0, 1 - z * z))
            an = i * 2.399963
            its.append(((cx + r * q * math.cos(an), cy + r * q * math.sin(an), cz + r * z), (0.034,) * 3, None, mix(rgb('#3f8a35'), rgb('#6fb04a'), clamp(0.4 + 0.5 * z))))
    beads('bf', its, gm, detail=1)
    tube('bs', [(1.05, 0.25, 0.08), (1.06, 0.24, 0.45)], 0.10, material('bst', '#b7d88a', rough=0.4), seg=16, rows=6)
