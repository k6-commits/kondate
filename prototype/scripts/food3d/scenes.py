"""画面で使う道具の絵（カレンダー・買い物袋・家族の湯のみ・お弁当・がま口など）と、はじめの画面の大きな絵。"""
import math
import random

import meat
import pantry
import veg
from foods import calyx, cucumber_body, cucumber_slice, food, tomato_body
from meat import bowl, plate
from studio import (TAU, beads, blob, box, clamp, disc, fbm, group, lathe, lerp, material, mix, n3, place, plate2d, rgb,
                    round_ends, sheet, smooth, tube)

KAKI, INDIGO, GREEN, PAPER = '#dc6b2f', '#35528a', '#5a8f5a', '#fbf6ea'


def made(fn, loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
    """登録してある食べものを、ひとまとめにして置く。"""
    import bpy
    before = set(bpy.context.scene.objects)
    fn()
    new = [o for o in bpy.context.scene.objects if o not in before]
    return group(new, loc, rot, scale)


def chopsticks(loc, rot, L=2.5, color='#a8482a'):
    m = material('hashi', None, rough=0.25, coat=0.7, coat_rough=0.07)
    a, b = rgb(color), rgb('#5c2415')
    obs = [tube('h', [(-L / 2, y0, 0), (L / 2, y1, 0)], lambda t: lerp(0.034, 0.062, t), m, seg=20, rows=40, paint=lambda p, q, t, r: b if t > 0.80 and t < 0.84 else a) for y0, y1 in ((-0.055, -0.13), (0.055, 0.13))]
    return group(obs, loc, rot)


def tomato_at(loc, scale=1.0, rot=(0, 0, 0), seed=0.0):
    return group([tomato_body(1.0, seed=seed)] + calyx(1.0, 6, int(seed) + 1), (loc[0], loc[1], loc[2] + 0.85 * scale), rot, scale)


# ---------------------------------------------------------------- メニューの絵

@food('calendar', elev=20)
def calendar():
    m = material('paper', None, rough=0.5, sss=0.1, coat=0.15)
    km = material('head', KAKI, rough=0.32, coat=0.5, coat_rough=0.1)
    obs = [box('page', (2.3, 0.10, 2.0), m, 0.045, lambda p: rgb(PAPER), center=(0, 0, 1.0)),
           box('page2', (2.3, 0.10, 2.0), m, 0.045, lambda p: rgb('#e9dfcb'), center=(0, 0.12, 1.0)),
           box('head', (2.3, 0.16, 0.46), km, 0.07, center=(0, -0.02, 1.86))]
    rm = material('ring', '#8d8478', rough=0.28, metal=0.25, coat=0.5)
    for x in (-0.72, -0.24, 0.24, 0.72):
        obs.append(tube('ring', [(x, -0.10 + 0.17 * math.cos(q) + 0.10, 2.06 + 0.17 * math.sin(q)) for q in [i / 16 * TAU for i in range(17)]], 0.036, rm, seg=14, rows=60, cap=False))
    cm = material('cell', None, rough=0.5, coat=0.15)
    for i in range(5):
        for j in range(3):
            x, z = (i - 2) * 0.41, 1.30 - j * 0.42
            on = (i, j) == (1, 1)
            col = rgb('#8fb56a') if (i, j) in ((3, 0), (0, 2), (4, 1)) else rgb('#f0c55c') if (i, j) in ((2, 2), (0, 0)) else rgb('#eadfc9')
            if not on:
                obs.append(box('c', (0.30, 0.05, 0.30), cm, 0.022, lambda p, col=col: col, center=(x, -0.062, z)))
    back = group(obs, (0, 0, 0), (-13, 0, 0))
    t = group([tomato_body(1.0)] + calyx(1.0, 6, 2), (-0.41, -0.20, 0.90), (70, 0, 0), 0.27)
    t.parent = back
    group([back], rot=(0, 0, 18))


@food('dinner', elev=46, light=0.92)
def dinner():
    wm = material('tray', None, rough=0.35, coat=0.4, coat_rough=0.15)
    a, b = rgb('#b9763f'), rgb('#9a5b2c')
    wood = lambda p: mix(a, b, 0.5 + 0.5 * math.sin(p.y * 16 + 2.2 * n3((p.x * 0.8, p.y * 2.5, 0), 1, 1)))
    box('tray', (4.5, 3.9, 0.16), wm, 0.07, wood, cuts=40, center=(0, 0.12, 0.08))
    for s in (-1, 1):
        box('rim', (4.5, 0.12, 0.30), wm, 0.05, lambda p: rgb('#8a4f26'), center=(0, 0.12 + s * 1.90, 0.16))
        box('rim', (0.12, 3.9, 0.30), wm, 0.05, lambda p: rgb('#8a4f26'), center=(s * 2.20, 0.12, 0.16))
    made(pantry.rice, (-1.12, -0.62, 0.16), scale=0.74)
    bowl(0.92, 0.66, '#7a2a20', '#2a1512', rim='#7a2a20', z=0.16, name='soup').location = (1.14, -0.66, 0)
    sm = material('miso', None, rough=0.15, sss=0.2, coat=0.9)
    place(disc('sp', 0.83, 0.05, sm, lambda x, y, q, z: mix(rgb('#c98d4c'), rgb('#a96b30'), 0.5 + 0.8 * n3((x * 3, y * 3, 0), 1, 1)), rings=30, seg=80), (1.14, -0.66, 0.70))
    tm = material('tf', '#fffaee', rough=0.35, sss=0.4, coat=0.3)
    for x, y, r in ((0.97, -0.49, 20), (1.34, -0.74, 50), (1.02, -0.96, 5)):
        place(box('t', (0.23, 0.23, 0.18), tm, 0.03), (x, y, 0.75), (0, 0, r))
    gm = material('ng', '#5dab46', rough=0.35, sss=0.2, coat=0.3)
    for k in range(7):
        q = k * 2.4
        place(lathe('n', [(0.03, 0.03), (0.06, 0.03), (0.065, 0), (0.06, -0.03), (0.03, -0.03), (0.03, 0.03)], gm, seg=14, rows=12), (1.16 + 0.26 * math.cos(q), -0.70 + 0.24 * math.sin(q), 0.78), (0, 0, 0))
    p = plate(1.45, '#f8f4ea', '#35528a', h=0.20)
    place(p, (0.0, 1.06, 0.16), (0, 0, 0), (1.16, 0.62, 1.0))
    meat.fillet('salmon', (-0.22, 1.00, 0.54), (10, 0, 8), 1, 0.86)
    lm = veg.leaf_mat('sh', 0.45)
    place(veg.leaf('sh', 1.0, 0.36, lm, ribs=5, curl=0.10, ruffle=0.04, bend=0.1, seed=1, body=rgb('#3b8f3a'), edge=rgb('#58aa48'), rib=rgb('#a4d084'), blunt=0.62, serrate=0.12, nu=70, nv=21, thick=0.02), (0.62, 0.92, 0.32), (0, -10, 18), 1.1)
    dm = material('oroshi', '#fdfcf6', rough=0.5, sss=0.4, coat=0.2)
    blob('or', (1.10, 0.90, 0.42), (0.27, 0.23, 0.20), dm, 0.18, 4, 1)
    chopsticks((0.0, -1.50, 0.26), (0, 0, 2), 2.5)


@food('basket', elev=18)
def basket():
    """野菜の入った買い物袋（厚手の布）。"""
    cm = material('canvas', None, rough=0.75, sss=0.1, spec=0.25, bump=(60, 0.4))
    a, b = rgb('#fbf1da'), rgb('#f0dfbb')
    W, D, H = 1.18, 0.62, 1.75

    def wall(u, v):
        q = u * TAU
        x, y = math.cos(q), math.sin(q)
        k = 1.0 / (abs(x) ** 5 + abs(y) ** 5) ** 0.2
        w = 1 - 0.10 * (1 - v) + 0.03 * math.sin(q * 3 + v * 4) * v
        return (x * k * W * w, y * k * D * w * (1 + 0.10 * v), v * H + 0.03 * math.sin(q * 5) * v)
    stripe = rgb(KAKI)
    sheet('bag', lambda u, v: wall(v, u), cm, 40, 160, 0.05, lambda p, u, v: stripe if 0.955 < u or 0.18 < u < 0.33 else mix(a, b, 0.5 + 0.5 * n3((p.x * 3, p.y * 3, p.z * 3), 1, 1)), wrap=True)
    box('bot', (2 * W * 0.88, 2 * D * 0.86, 0.06), cm, 0.02, lambda p: b, center=(0, 0, 0.05))
    hm = material('handle', KAKI, rough=0.6, spec=0.25)
    for s in (-1, 1):
        y = s * D * 1.10
        tube('h', [(-0.52, y - s * 0.02, H - 0.55), (-0.52, y + s * 0.05, H), (-0.44, y + s * 0.02, H + 0.62), (0.0, y - s * 0.02, H + 0.86), (0.44, y + s * 0.02, H + 0.62), (0.52, y + s * 0.05, H), (0.52, y - s * 0.02, H - 0.55)], 0.065, hm, seg=16, rows=90, shape=lambda q, t: 1 + 0.35 * abs(math.sin(q)))
    # 中の野菜
    group(veg.negi_stalk(3.2, 0.17, 3), (0.58, 0.10, 1.85), (0, -64, -18), 0.9)
    group(veg.negi_stalk(3.2, 0.17, 5), (0.82, -0.05, 1.70), (0, -58, -8), 0.9)
    tomato_at((-0.62, -0.20, 1.50), 0.46, (16, -10, 0), 1)
    tomato_at((-0.02, -0.26, 1.42), 0.44, (22, 6, 0), 2)
    group(cucumber_body(2.2, 0.27, 0.12), (-0.30, 0.18, 1.70), (0, -62, 12))
    made(veg.eggplant, (0.34, 0.0, 1.80), (0, -70, 40), 0.42)
    lm = veg.leaf_mat('lt', 0.35, 0.25)
    for k in range(7):
        q = -0.6 + k * 0.42
        place(veg.leaf('lt', 1.05, 0.42, lm, ribs=4, curl=0.18, ruffle=0.14, bend=0.25, seed=k * 1.7, body=rgb('#8ccc4a'), edge=rgb('#5fae38'), rib=rgb('#e2f2b8'), blunt=0.9, nu=36, nv=21, thick=0.025), (-0.85 + 0.09 * k, 0.12, 1.45), (0, -72 + 5 * k, 180 - k * 24))


def yunomi(r, h, col, col2, loc, stripe=None, yaw=0.0, dots=False):
    m = material('yun', None, rough=0.2, coat=0.8, coat_rough=0.06, sss=0.05)
    a, b, w = rgb(col), rgb(col2), rgb('#fbf6ea')
    pts = [(0.0, h * 0.86), (r * 0.86, h * 0.86), (r * 0.90, h * 0.98), (r * 0.94, h), (r * 0.985, h * 0.985), (r * 1.0, h * 0.90), (r * 0.99, h * 0.5), (r * 0.94, h * 0.18), (r * 0.80, h * 0.05), (r * 0.70, h * 0.045), (r * 0.70, 0.0), (0.0, 0.0)]

    def paint(p, th, t):
        k = t * 11
        if k < 1.4:
            return rgb('#9fb25a')
        if k < 4.4:
            return w
        z = p.z / h
        if stripe and abs(z - 0.62) < 0.055:
            return b
        if dots and 0.25 < z < 0.75:
            u, v = (th / TAU * 9 + 0.5 * (int((z - 0.25) / 0.165) % 2)) % 1.0 - 0.5, ((z - 0.25) / 0.165) % 1.0 - 0.5
            if (u * u * (TAU * r / 9) ** 2 + v * v * (0.165 * h) ** 2) < (0.065 * r / 0.5) ** 2:
                return b
        if z < 0.12:
            return b
        return a
    return place(lathe('yun', pts, m, seg=130, rows=160, paint=paint), loc, (0, 0, yaw))


@food('cups', elev=20)
def cups():
    """家族の湯のみ（大・中・小・小）。"""
    yunomi(0.62, 1.42, INDIGO, '#fbf6ea', (-1.02, 0.32, 0), stripe=True)
    yunomi(0.58, 1.18, KAKI, '#fbf6ea', (0.22, 0.42, 0), stripe=True)
    yunomi(0.47, 0.86, '#f6c64b', '#fbf6ea', (1.14, -0.28, 0), dots=True)
    yunomi(0.42, 0.68, '#7fae5c', '#fbf6ea', (-0.22, -0.66, 0), dots=True)


@food('bento', elev=46)
def bento():
    m = material('bbox', None, rough=0.25, coat=0.7, coat_rough=0.07)
    r_ = rgb('#b9402c')
    W, D, H = 2.05, 1.35, 0.62

    def rr(q, w, d, n=5.0):
        x, y = math.cos(q), math.sin(q)
        k = 1.0 / (abs(x) ** n + abs(y) ** n) ** (1 / n)
        return x * k * w, y * k * d
    prof = [(0.94, H * 0.12), (0.945, H * 0.5), (0.95, H * 0.95), (0.965, H), (0.99, H), (1.0, H * 0.94), (0.995, H * 0.4), (0.97, 0.05), (0.93, 0.0), (0.0, 0.0)]
    from studio import spline
    ps = spline(prof, 70)
    sheet('bx', lambda u, v: (*rr(v * TAU, ps[min(69, int(round(u * 69)))][0] * W, ps[min(69, int(round(u * 69)))][0] * D), ps[min(69, int(round(u * 69)))][1]), m, 70, 160, 0.0, lambda p, u, v: rgb('#2b1613') if u < 0.32 else r_, wrap=True)
    box('floor', (W * 1.62, D * 1.62, 0.08), m, 0.03, lambda p: rgb('#2b1613'), center=(0, 0, 0.12))
    box('wall', (0.08, D * 1.84, H * 0.86), m, 0.02, lambda p: r_, center=(-0.10, 0, H * 0.48))
    # ごはんと梅干し
    gm = material('gohan', None, rough=0.24, sss=0.45, sss_color=(1.0, 0.95, 0.88), sss_scale=0.06, coat=0.4)
    rnd = random.Random(2)
    its = []
    for k in range(760):
        x, y = rnd.uniform(-1.88, -0.17), rnd.uniform(-1.22, 1.22)
        if x < -1.55 and abs(y) > 0.95:
            continue
        its.append(((x, y, 0.52 + 0.05 * n3((x * 2, y * 2, 0), 1, 1) + rnd.uniform(-0.03, 0.04)), (0.088, 0.045, 0.043), (rnd.uniform(-35, 35), rnd.uniform(-35, 35), rnd.uniform(0, 180)), mix(rgb('#fffdf7'), rgb('#f4eee0'), rnd.random())))
    beads('g', its, gm, detail=2)
    box('gb', (1.56, 2.06, 0.36), gm, 0.10, lambda p: rgb('#f7f2e6'), center=(-0.98, 0, 0.32))
    um = material('ume', None, rough=0.3, sss=0.3, sss_color=(1.0, 0.2, 0.15), coat=0.6)
    blob('ume', (-1.02, 0.0, 0.66), (0.24, 0.23, 0.19), um, 0.10, 3, 2, paint=lambda p, d: mix(rgb('#d43a35'), rgb('#a8202a'), 0.5 + 0.8 * fbm(d, 3, 1)))
    beads('goma', [((-1.02 + rnd.uniform(-0.62, 0.62), rnd.uniform(-1.0, 1.0), 0.60), (0.036, 0.022, 0.015), (0, 0, rnd.uniform(0, 180)), rgb('#2b2624')) for _ in range(26)], material('gm', None, rough=0.5), detail=2)
    # 玉子焼き
    tm = material('tama', None, rough=0.35, sss=0.3, sss_color=(1.0, 0.8, 0.3), sss_scale=0.08, coat=0.35)

    def roll_face(x, y, q, z):
        th = math.atan2(y, x)
        k = 0.5 + 0.5 * math.sin(q * 15 - th)
        return mix(rgb('#ffd54f'), rgb('#e5a02c'), 0.75 * smooth(0.80, 1.0, k) + 0.5 * smooth(0.93, 1.0, q))
    for i, (x, y) in enumerate([(0.30, 0.86), (0.72, 0.90)]):
        place(disc('tama', 0.33, 0.40, tm, roll_face, rings=50, seg=90, bevel=0.15, shape=lambda th: 1.0 / (abs(math.cos(th)) ** 4 + abs(math.sin(th)) ** 4) ** 0.25), (x, y, 0.60), (62, 0, 8))
    # 唐揚げ・ブロッコリー・ミニトマト・ウインナー
    km = material('kara', None, rough=0.42, sss=0.12, sss_color=(1.0, 0.5, 0.15), sss_scale=0.05, coat=0.3, bump=(18, 0.9))
    for k, (x, y, z, r) in enumerate([(1.36, 0.70, 0.58, 0.36), (1.52, 0.16, 0.56, 0.33), (1.04, 0.30, 0.60, 0.33)]):
        blob('ka', (x, y, z), (r, r * 0.9, r * 0.85), km, 0.20, 2.4, k * 3.3, paint=lambda p, d, k=k: mix(rgb('#d98a35'), rgb('#ad5a1c'), 0.5 + 0.8 * fbm(d, 3, k)))
    bm = material('bro', None, rough=0.6, sss=0.1)
    its = []
    for (cx, cy, cz, r) in ((0.32, 0.18, 0.74, 0.26), (0.55, 0.36, 0.70, 0.20), (0.18, 0.40, 0.70, 0.20), (0.46, 0.02, 0.68, 0.18)):
        for i in range(190):
            z = 1 - 1.5 * (i + 0.5) / 190
            q = math.sqrt(max(0, 1 - z * z))
            an = i * 2.399963
            its.append(((cx + r * q * math.cos(an), cy + r * q * math.sin(an), cz + r * z), (0.033,) * 3, None, mix(rgb('#2f7a2e'), rgb('#6fb04a'), clamp(0.4 + 0.5 * z))))
    beads('bf', its, bm, detail=1)
    lm = veg.leaf_mat('lt', 0.35, 0.25)
    for k in range(4):
        place(veg.leaf('lt', 0.95, 0.42, lm, ribs=4, curl=0.15, ruffle=0.12, bend=0.2, seed=k * 1.7, body=rgb('#8ccc4a'), edge=rgb('#5fae38'), rib=rgb('#e2f2b8'), blunt=0.9, nu=30, nv=19, thick=0.02), (0.75 + 0.30 * k, -0.30, 0.40), (0, -24, 62 + 14 * k))
    for x, y in ((0.36, -0.62), (0.80, -0.92)):
        group([tomato_body(1.0, '#f0502e', '#dc2a1b', seed=x, lobes=0.012)] + calyx(1.0, 5, 3, 0.9), (x, y, 0.60), (18, 0, 0), 0.31)
    sm = material('wi', None, rough=0.18, sss=0.2, sss_color=(1.0, 0.35, 0.15), coat=0.8, coat_rough=0.06)
    for x, y, yaw in ((1.32, -0.55, 60), (1.62, -0.78, 60)):
        place(tube('w', [(-0.46, 0, 0), (0, 0.05, 0.03), (0.46, 0, 0)], round_ends(0.17, 0.16, 0.5), sm, seg=50, rows=80, paint=lambda p, a, t, r: mix(rgb('#cf5228'), rgb('#a83a1f'), 0.5 + 0.6 * n3((math.cos(a), math.sin(a), t * 5), 1.3, 1))), (x, y, 0.60), (0, 0, yaw))


@food('purse', elev=20)
def purse():
    """がま口と小銭。"""
    m = material('gama', None, rough=0.55, sss=0.05, spec=0.35, bump=(50, 0.3))
    a, w = rgb('#b9402c'), rgb('#f7e6c8')

    def shape(p, d):
        z = p.z
        sq = 1 - 0.22 * smooth(0.1, 0.95, d.z)
        fold = 1 + 0.035 * math.sin(p.x * 13) * smooth(-0.2, 0.9, d.z)
        return (p.x * (1 - 0.10 * smooth(0.2, 1.0, d.z)), p.y * sq * fold, z)

    def paint(p, d):
        u, v = p.x * 2.6, p.z * 2.6
        k = (u + 0.5 * (math.floor(v) % 2)) % 1.0 - 0.5, v % 1.0 - 0.5
        return w if (k[0] ** 2 + k[1] ** 2) < 0.040 else a
    blob('gama', (0, 0, 0), (1.25, 0.72, 0.98), m, 0.0, 1, 0, paint=paint, shape=shape, detail=7).location = (0, 0, 0.92)
    gm = material('kin', '#f0b73c', rough=0.2, metal=0.95, coat=0.4)
    for s in (-1, 1):
        tube('kin', [(-0.98, s * 0.05, 1.34), (-0.86, s * 0.09, 1.72), (-0.40, s * 0.11, 1.90), (0.40, s * 0.11, 1.90), (0.86, s * 0.09, 1.72), (0.98, s * 0.05, 1.34)], 0.075, gm, seg=18, rows=90)
    for s in (-1, 1):
        blob('tama', (s * 0.13, -s * 0.03, 2.06), (0.15, 0.15, 0.15), gm)
    cm = material('coin', None, rough=0.26, metal=0.30, coat=0.5)

    def coin(col, hole, loc, rot, r=0.36):
        c, d = rgb(col), rgb('#7a5a24')
        place(disc('c', r, 0.075, cm, lambda x, y, q, z: mix(c, d, 0.45) if (0.80 < q < 0.86) or q < hole else c, rings=60, seg=100, bevel=0.3), loc, rot)
    coin('#f2c14e', 0.0, (1.05, -0.62, 0.04), (0, 0, 0))
    coin('#d9dde0', 0.0, (1.22, -0.55, 0.115), (0, 0, 0), 0.33)
    coin('#f2c14e', 0.17, (0.46, -1.10, 0.04), (0, 0, 0), 0.32)
    coin('#d98a4e', 0.0, (1.42, -0.98, 0.04), (0, 0, 0), 0.32)


@food('eatout', elev=48, light=0.9)
def eatout():
    plate(1.45, '#fdfaf2', '#dc6b2f', h=0.20)
    m = material('silver', '#dfe3e6', rough=0.18, metal=0.95, coat=0.3)
    fork = [(-0.05, -1.5), (0.05, -1.5), (0.075, -0.6), (0.04, 0.25), (0.16, 0.45), (0.17, 1.15), (0.11, 1.15), (0.10, 0.62), (0.045, 0.62), (0.035, 1.15), (-0.035, 1.15), (-0.045, 0.62), (-0.10, 0.62), (-0.11, 1.15), (-0.17, 1.15), (-0.16, 0.45), (-0.04, 0.25), (-0.075, -0.6)]
    place(plate2d('fork', [fork], 0.07, m, 0.025), (-0.32, 0, 0.27), (0, 0, 20))
    knife = [(-0.06, -1.5), (0.06, -1.5), (0.075, -0.3), (0.05, -0.1), (0.15, 0.0), (0.17, 0.75), (0.08, 1.1), (-0.05, 1.22), (-0.06, -0.3)]
    place(plate2d('knife', [knife], 0.07, m, 0.025), (0.36, -0.02, 0.27), (0, 0, 20))


def bubble(name, w, h, r, tail, color, thick=0.42, seg=14):
    """吹き出し（角の丸い四角と、下のしっぽ）。立てて使う。tail は -1（左下）か 1（右下）。"""
    pts = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(seg + 1):
            q = math.radians(a0 + 90 * i / seg)
            pts.append((cx + r * math.cos(q), cy + r * math.sin(q)))
    m = material(name, color, rough=0.24, sss=0.08, coat=0.7, coat_rough=0.07)
    # しっぽ：先を丸めた細い三角を、別の板で重ねる（1枚の板でとがった角を作ると、縁の丸めで形が崩れる）
    x0 = -w / 2 + r + 0.10 if tail < 0 else w / 2 - r - 0.10
    top, tip = (x0, -h / 2 + 0.12, 0.25), (x0 + tail * 0.27, -h / 2 - 0.27, 0.10)
    dx, dy = tip[0] - top[0], tip[1] - top[1]
    base = math.atan2(dy, dx)
    k = math.acos((top[2] - tip[2]) / math.hypot(dx, dy))
    shape = [(top[0] + top[2] * math.cos(base + q), top[1] + top[2] * math.sin(base + q)) for q in [lerp(k, TAU - k, i / 20) for i in range(21)]]
    shape += [(tip[0] + tip[2] * math.cos(base + q), tip[1] + tip[2] * math.sin(base + q)) for q in [lerp(-k, k, i / 12) for i in range(13)]]
    obs = [plate2d(name, [pts], thick, m, 0.13), plate2d(name + 't', [shape], thick * 0.86, m, 0.07)]
    for ob in obs:
        place(ob, (0, 0, 0), (90, 0, 0))
    return group(obs)


@food('talk', elev=14)
def talk():
    """家族のトーク（吹き出しふたつ）。"""
    dm = material('dot', '#fff8e8', rough=0.25, coat=0.7, coat_rough=0.07)
    back = bubble('b1', 2.15, 1.42, 0.52, 1, '#fbf3df')
    lines = [tube('l', [(-0.62, -0.23, z), (x, -0.23, z)], round_ends(0.075, 0.12), material('ln', '#d9c7a3', rough=0.4, coat=0.4), seg=20, rows=40) for z, x in ((0.24, 0.62), (-0.10, 0.16))]
    group([back] + lines, (0.52, 0.48, 2.02), (0, 0, -8))
    front = bubble('b2', 2.05, 1.36, 0.50, -1, KAKI)
    dots = [blob('d', (x, -0.22, 0.0), (0.155, 0.12, 0.155), dm) for x in (-0.50, 0.0, 0.50)]
    group([front] + dots, (-0.46, -0.34, 1.06), (0, 0, 8))


@food('pot', elev=24)
def pot():
    """おうちのおなべ（中身のわからない料理のときの絵）。"""
    m = material('nabe', KAKI, rough=0.20, coat=0.85, coat_rough=0.06)
    lm = material('futa', '#e07a3c', rough=0.20, coat=0.85, coat_rough=0.06)
    wm = material('fuchi', '#fbf3df', rough=0.25, coat=0.7, coat_rough=0.07)
    lathe('body', [(0.0, 0.10), (0.90, 0.10), (1.12, 0.16), (1.27, 0.40), (1.32, 0.80), (1.33, 1.16), (1.33, 1.20), (0.0, 1.20)][::-1], m, seg=140, rows=110)
    tube('rim', [(1.335 * math.cos(q), 1.335 * math.sin(q), 1.21) for q in [i / 40 * TAU for i in range(41)]], 0.055, wm, seg=16, rows=200, cap=False)
    lathe('lid', [(0.0, 1.80), (0.35, 1.78), (0.80, 1.63), (1.14, 1.42), (1.30, 1.27), (1.30, 1.22), (0.0, 1.22)], lm, seg=140, rows=90)
    lathe('knob', [(0.0, 2.12), (0.16, 2.11), (0.23, 2.04), (0.22, 1.96), (0.11, 1.90), (0.10, 1.80), (0.18, 1.76), (0.0, 1.76)], wm, seg=60, rows=70)
    for s in (-1, 1):
        tube('te', [(s * 1.26, -0.30, 0.94), (s * 1.52, -0.30, 0.98), (s * 1.66, -0.16, 0.99), (s * 1.66, 0.16, 0.99), (s * 1.52, 0.30, 0.98), (s * 1.26, 0.30, 0.94)], 0.085, m, seg=18, rows=80)


# ---------------------------------------------------------------- はじめの画面の大きな絵

@food('timer', elev=16)
def timer():
    """台所のタイマー（調理時間）。文字は入れず、目盛りと、残りの時間の色だけで見せる。"""
    body = material('tbody', KAKI, rough=0.28, coat=0.7, coat_rough=0.08)
    face = material('tface', None, rough=0.35, coat=0.6, coat_rough=0.08)
    ring = material('tring', '#8d8478', rough=0.28, metal=0.25, coat=0.5)
    hand = material('thand', INDIGO, rough=0.3, coat=0.6)
    paper, wash = rgb(PAPER), rgb('#f3c9a4')

    def paint(x, y, q, z):
        r = math.hypot(x, y)
        a = (math.pi / 2 - math.atan2(y, x)) % TAU  # 真上から右回り
        return wash if 0.20 < r < 0.70 and a < TAU * 0.375 else paper
    obs = [place(lathe('body', [(0, 0.62), (0.98, 0.62), (1.06, 0.55), (1.08, 0.30), (1.08, 0.12), (1.02, 0.02), (0, 0.0)], body, seg=120, rows=70)),
           place(disc('face', 0.93, 0.06, face, paint, rings=60, seg=160), (0, 0, 0.60))]
    tick = material('ttick', '#5b5247', rough=0.4, coat=0.3)
    for k in range(12):
        q = k / 12 * TAU
        big = k % 3 == 0
        obs.append(place(box('tick', (0.055 if big else 0.035, 0.17 if big else 0.10, 0.03), tick, 0.012), (0.79 * math.sin(q), 0.79 * math.cos(q), 0.665), (0, 0, -math.degrees(q))))
    for ang, L, w in ((135, 0.60, 0.085),):
        q = math.radians(ang)
        obs.append(place(box('hand', (w, L, 0.05), hand, 0.022), (0.5 * L * math.sin(q), 0.5 * L * math.cos(q), 0.70), (0, 0, -ang)))
    obs.append(place(lathe('pin', [(0, 0.10), (0.10, 0.10), (0.13, 0.05), (0.13, 0.0), (0, 0.0)], hand, seg=40, rows=20), (0, 0, 0.67)))
    clock = group(obs, (0, 0, 1.16), (74, 0, 0))
    # 上のつまみと、2本の足
    top = [lathe('knob', [(0, 0.34), (0.20, 0.34), (0.25, 0.28), (0.25, 0.08), (0.18, 0.0), (0, 0.0)], ring, seg=48, rows=30)]
    feet = [place(blob('foot', (0, 0, 0), (0.17, 0.17, 0.13), body), (x, -0.28, 0.10)) for x in (-0.60, 0.60)]
    group([clock, group(top, (0, -0.28, 2.20))] + feet, rot=(0, 0, 14))


@food('bell', elev=17)
def bell():
    """通知（スマホアプリ）の、ふり鐘。"""
    gold = material('bgold', '#f0b63c', rough=0.22, coat=0.8, coat_rough=0.07)
    band = material('bband', KAKI, rough=0.28, coat=0.7, coat_rough=0.08)
    tongue = material('btongue', INDIGO, rough=0.28, coat=0.7, coat_rough=0.08)
    body = [lathe('body', [(0.0, 2.02), (0.20, 2.01), (0.40, 1.94), (0.56, 1.80), (0.66, 1.58), (0.71, 1.28), (0.77, 0.98), (0.88, 0.72), (1.05, 0.52), (1.16, 0.40), (1.17, 0.33), (1.10, 0.29), (0.0, 0.31)], gold, seg=140, rows=130),
            tube('band', [(0.725 * math.cos(q), 0.725 * math.sin(q), 1.20) for q in [i / 40 * TAU for i in range(41)]], 0.060, band, seg=16, rows=200, cap=False),
            blob('tongue', (0, 0, 0.23), (0.27, 0.27, 0.23), tongue),
            tube('loop', [(0.21 * math.cos(q), 0, 2.13 + 0.21 * math.sin(q)) for q in [i / 24 * TAU for i in range(25)]], 0.062, gold, seg=16, rows=90, cap=False)]
    group(body, (0, 0, 0), (0, -13, 0))


@food('notebook', elev=30)
def notebook():
    """家族の記録（データ）。輪で綴じたノートと鉛筆。"""
    cover = material('ncover', INDIGO, rough=0.42, coat=0.4, coat_rough=0.15)
    pm = material('npaper', None, rough=0.55, sss=0.1)
    a, b = rgb(PAPER), rgb('#e6dcc8')
    W, H, T = 1.75, 2.30, 0.24
    obs = [box('back', (W, H, 0.06), cover, 0.028, center=(0, 0, 0.03)),
           box('pages', (W - 0.12, H - 0.12, T), pm, 0.02, lambda p: mix(a, b, 0.5 + 0.5 * math.sin(p.z * 210)), cuts=30, center=(0.02, 0, 0.06 + T / 2)),
           box('front', (W, H, 0.06), cover, 0.028, center=(0, 0, 0.09 + T))]
    label = material('nlabel', PAPER, rough=0.5, coat=0.2)
    line = material('nline', '#cdbfa4', rough=0.5)
    z = 0.12 + T
    obs.append(box('label', (1.02, 0.66, 0.03), label, 0.014, center=(0.10, 0.48, z + 0.012)))
    for k in range(2):
        obs.append(box('line', (0.72, 0.035, 0.02), line, 0.008, center=(0.10, 0.57 - 0.20 * k, z + 0.03)))
    rm = material('nring', '#c9c2b6', rough=0.25, metal=0.35, coat=0.5)
    for k in range(9):
        y = -H / 2 + 0.23 + k * (H - 0.46) / 8
        obs.append(tube('ring', [(-W / 2 + 0.04 + 0.17 * math.cos(q), y, 0.21 + 0.24 * math.sin(q)) for q in [i / 16 * TAU for i in range(17)]], 0.032, rm, seg=12, rows=50, cap=False))
    wood, lead, end = rgb('#e6bd85'), rgb('#3b342e'), rgb('#e58f8a')
    kc = rgb('#f0b63c')
    pm2 = material('pencil', None, rough=0.32, coat=0.6, coat_rough=0.1)

    def rad(t):
        return 0.085 if t < 0.86 else lerp(0.085, 0.008, (t - 0.86) / 0.14)
    pencil = tube('pencil', [(0, -1.05, 0), (0, 1.05, 0)], rad, pm2, seg=6, rows=110, paint=lambda p, q, t, r: end if t < 0.07 else rgb('#cfc7ba') if t < 0.115 else kc if t < 0.86 else wood if t < 0.96 else lead)
    obs.append(place(pencil, (0.52, -0.30, z + 0.10), (0, 0, 32)))
    group(obs, rot=(0, 0, 16))


@food('fridge', elev=13, light=1.06, fill=0.97)
def fridge():
    """扉の開いた冷蔵庫（「いまある物で作る」）。棚に野菜、扉に麦茶と調味料。文字は入れない。アレルギーの多い卵・牛乳は置かない。"""
    shell = material('shell', KAKI, rough=0.24, coat=0.75, coat_rough=0.07)
    dark = material('gasket', '#b9572a', rough=0.45, coat=0.2)
    liner = material('liner', '#fdfbf4', rough=0.42, coat=0.25, coat_rough=0.2, sss=0.05)
    glass = material('glass', '#dfeff0', rough=0.12, coat=0.6, alpha=0.62)
    edge = material('edge', '#ffffff', rough=0.3, coat=0.5)
    metal = material('grip', '#efe7d8', rough=0.28, metal=0.2, coat=0.6, coat_rough=0.08)
    lamp = material('lamp', '#fff1cf', rough=0.5, emit=5.0)
    W, D, H, Z = 2.30, 1.30, 3.20, 0.98  # 幅、奥行き、高さ、引き出しの上の高さ
    f, b = -D / 2, D / 2
    obs = [box('side', (0.13, D, H), shell, 0.055, center=(x, 0, H / 2)) for x in (-W / 2 + 0.065, W / 2 - 0.065)]
    obs += [box('top', (W, D, 0.15), shell, 0.06, center=(0, 0, H - 0.075)), box('bottom', (W, D, 0.15), shell, 0.06, center=(0, 0, 0.075)),
            box('back', (W - 0.1, 0.12, H - 0.1), shell, 0.04, center=(0, b - 0.06, H / 2)), box('mid', (W - 0.1, D - 0.02, 0.12), shell, 0.03, center=(0, 0.01, Z - 0.06))]
    # 内がわ（白）
    top = H - 0.16
    obs += [box('lb', (W - 0.28, 0.05, top - Z), liner, 0.02, center=(0, b - 0.14, (top + Z) / 2)),
            box('lt', (W - 0.28, D - 0.20, 0.05), liner, 0.02, center=(0, -0.02, top - 0.02)), box('lf', (W - 0.28, D - 0.20, 0.05), liner, 0.02, center=(0, -0.02, Z + 0.02))]
    obs += [box('ls', (0.05, D - 0.20, top - Z), liner, 0.02, center=(x, -0.02, (top + Z) / 2)) for x in (-W / 2 + 0.155, W / 2 - 0.155)]
    obs.append(box('lamp', (0.9, 0.16, 0.05), lamp, 0.02, center=(0, 0.18, top - 0.055)))
    # 下の引き出し
    obs += [box('drawer', (W - 0.10, 0.13, Z - 0.26), shell, 0.055, center=(0, f - 0.02, 0.13 + (Z - 0.20) / 2)),
            tube('dgrip', [(-0.42, f - 0.10, 0.70), (-0.42, f - 0.17, 0.70), (0.42, f - 0.17, 0.70), (0.42, f - 0.10, 0.70)], 0.036, metal, seg=16, rows=60)]
    # 棚（ガラス）
    z1, z2 = Z + 0.045, Z + 1.10
    obs += [box('shelf', (W - 0.33, D - 0.34, 0.045), glass, 0.015, center=(0, 0.04, z2)), box('sedge', (W - 0.33, 0.05, 0.075), edge, 0.02, center=(0, f + 0.20, z2))]
    # 扉：左がわを軸に開く。内がわに、ポケットが2段
    dh = H - Z + 0.02
    door = [box('door', (W, 0.15, dh), shell, 0.06, center=(W / 2, 0, dh / 2)), box('dseal', (W - 0.16, 0.05, dh - 0.16), dark, 0.02, center=(W / 2, 0.085, dh / 2)),
            box('dliner', (W - 0.28, 0.05, dh - 0.28), liner, 0.03, center=(W / 2, 0.11, dh / 2))]
    for z, h in ((0.20, 0.34), (1.26, 0.26)):
        door += [box('pfloor', (W - 0.40, 0.44, 0.04), liner, 0.015, center=(W / 2, 0.33, z)), box('pfront', (W - 0.40, 0.045, h), glass, 0.015, center=(W / 2, 0.54, z + h / 2)),
                 box('pedge', (W - 0.40, 0.06, 0.05), edge, 0.02, center=(W / 2, 0.54, z + h))]
        door += [box('pside', (0.045, 0.44, h), liner, 0.015, center=(x, 0.33, z + h / 2)) for x in (0.22, W - 0.22)]
    door.append(tube('grip', [(W - 0.20, -0.06, 0.55), (W - 0.20, -0.17, 0.55), (W - 0.20, -0.17, 1.55), (W - 0.20, -0.06, 1.55)], 0.04, metal, seg=16, rows=70))

    def juice():
        """トマトジュースの紙パック。"""
        meat.carton('#fdf8ee', '#d9452f', '#d9452f', '#e2452f', drop=False)

    def tea(x, z, s):
        """麦茶のポット。"""
        body = material('tea', None, rough=0.12, coat=0.9, coat_rough=0.04, sss=0.15)
        cap = material('teacap', INDIGO, rough=0.3, coat=0.6, coat_rough=0.1)
        a, c, e = rgb('#8a4413'), rgb('#b9682a'), rgb('#f3ece0')
        pot = lathe('tea', [(0.0, 0.0), (0.42, 0.0), (0.47, 0.05), (0.47, 1.70), (0.42, 1.82), (0.0, 1.82)][::-1], body, seg=80, rows=80, paint=lambda p, u, v: e if p.z > 1.50 else mix(a, c, clamp(p.z / 1.5)))
        lid = lathe('lid', [(0.0, 2.08), (0.36, 2.07), (0.45, 1.98), (0.47, 1.80), (0.0, 1.80)], cap, seg=80, rows=40)
        return group([pot, lid], (x, 0.32, z), (0, 0, 0), s)
    door += [tea(0.56, 0.22, 0.50), made(pantry.vinegar, (1.06, 0.32, 0.22), (0, 0, 180), 0.34), made(pantry.ketchup, (1.48, 0.32, 0.22), (0, 0, 180), 0.36)]
    door += [made(pantry.jam, (0.60, 0.32, 1.28), scale=0.25), made(pantry.soy_sauce, (1.14, 0.32, 1.28), (0, 0, 180), 0.29), made(pantry.miso, (1.66, 0.32, 1.28), scale=0.22)]
    d = group(door, (-W / 2 + 0.02, f - 0.07, Z), (0, 0, -112))
    # 中の食べもの
    inside = [made(veg.cabbage, (-0.50, -0.06, z1 + 0.50), scale=0.44), made(veg.broccoli, (0.52, 0.02, z1 + 0.28), (0, 0, 20), 0.36),
              tomato_at((0.05, -0.28, z1 + 0.02), 0.20, (0, 8, 0), 1), tomato_at((0.86, -0.30, z1 + 0.02), 0.19, (10, 0, 0), 2),
              made(juice, (-0.62, 0.02, z2 + 0.03), scale=0.32), made(veg.green_pepper, (-0.06, -0.10, z2 + 0.04), scale=0.24), made(pantry.miso, (0.54, -0.04, z2 + 0.03), scale=0.32)]
    group(obs + [d] + inside, rot=(0, 0, 14))


@food('hero', elev=17, fill=0.98, aspect=1.6, shadow=0.42, floor=0.0)
def hero():
    """週の買い物の野菜。奥は大きく高く、手前は小さく低く。横長に広がるように並べる。"""
    group(veg.negi_stalk(3.6, 0.18, 3), (-3.55, 1.80, 1.55), (0, -64, 170), 1.0)
    group(veg.negi_stalk(3.6, 0.18, 5), (-3.10, 2.00, 1.60), (0, -70, 178), 1.0)
    made(veg.cabbage, (-1.85, 1.35, 0.98), (0, 0, 10), 1.14)
    made(veg.broccoli, (0.22, 1.95, 0.80), (0, 0, 0), 1.0)
    made(veg.daikon, (2.55, 2.30, 1.55), (0, -66, 12), 0.98)
    made(veg.corn, (3.70, 1.35, 1.05), (0, -58, -14), 0.80)
    made(lambda: group(veg.pepper('#e2261c', '#b81712', 1.08, 1.02, 4, 0.5, 0.8), loc=(0, 0, 0.93)), (1.52, 0.92, 0), (6, 8, 0), 0.94)
    made(lambda: group(veg.pepper('#ffc21f', '#eda10c', 0.98, 0.94, 4, 1.2, 0.8), loc=(0, 0, 0.86)), (2.86, 0.45, 0), (8, -10, 40), 0.86)
    tomato_at((-0.42, 0.10, 0), 0.88, (10, -6, 0), 1)
    tomato_at((-3.05, -0.05, 0), 0.74, (14, 10, 0), 3)
    made(veg.eggplant, (1.55, -0.62, 0.40), (0, 0, -30), 0.74)
    group(cucumber_body(3.0, 0.40, 0.24), (-1.70, -0.66, 0.38), (0, 0, 12), 0.94)
    place(cucumber_slice(0.42, 0.15, 1), (-0.56, -1.46, 0.075), (0, 0, 10))
    place(cucumber_slice(0.42, 0.15, 2), (-0.10, -1.34, 0.17), (12, 16, 60))
    made(veg.carrot, (3.30, -0.80, 0.30), (0, 0, 118), 0.76)
    made(veg.garlic, (0.58, -1.24, 0.02), (0, 0, 0), 0.42)
    made(veg.shiitake, (-3.42, -1.15, 0.12), (0, 0, 0), 0.52)
    made(veg.lemon, (2.30, -1.52, 0.16), (0, 0, 0), 0.50)
