"""きめとくの 3D の食べもの：形・色・質感の道具と、共通の撮影スタジオ（Blender の Python 版 bpy で動かす）。

どの絵も、同じ照明・同じ角度のカメラ・同じ質感の作り方で撮る（並べたときに、ひとそろいに見えるように）。
形はすべてこのリポジトリのコードで作る（外の 3D モデルや写真は使わない）。
"""
import math
import random

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector, noise

TAU = math.tau


# ---------------------------------------------------------------- 数と色

def clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def lerp(a, b, t):
    return a + (b - a) * t


def smooth(a, b, x):
    """a から b にかけて、なめらかに 0 → 1。"""
    if a == b:
        return 1.0 if x >= b else 0.0
    t = clamp((x - a) / (b - a))
    return t * t * (3 - 2 * t)


def rgb(hexcode):
    """'#rrggbb'（画面の色）→ レンダリング用のリニアの色。"""
    h = hexcode.lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def mix(c1, c2, t):
    t = clamp(t)
    return tuple(lerp(a, b, t) for a, b in zip(c1, c2))


def n3(p, scale=1.0, seed=0.0):
    """-1〜1 のなめらかなノイズ。"""
    return noise.noise(Vector((p[0] * scale + seed, p[1] * scale - seed * 0.7, p[2] * scale + seed * 1.3)))


def fbm(p, scale=1.0, seed=0.0, octaves=3):
    v, amp = 0.0, 1.0
    for i in range(octaves):
        v += n3(p, scale * (2 ** i), seed + i * 7.1) * amp
        amp *= 0.5
    return v


def spline(pts, n):
    """点の列を Catmull-Rom でなめらかに n 等分した点の列にする（2次元でも3次元でも）。"""
    pts = [tuple(p) for p in pts]
    ext = [pts[0]] + pts + [pts[-1]]
    segs = len(pts) - 1
    out = []
    for i in range(n):
        t = i / (n - 1) * segs
        k = min(int(t), segs - 1)
        u = t - k
        p0, p1, p2, p3 = ext[k], ext[k + 1], ext[k + 2], ext[k + 3]
        out.append(tuple(
            0.5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u ** 3)
            for a, b, c, d in zip(p0, p1, p2, p3)))
    return out


# ---------------------------------------------------------------- 質感

def material(name, color=None, rough=0.4, sss=0.0, sss_color=None, sss_scale=0.12, coat=0.0, coat_rough=0.12, spec=0.5,
             trans=0.0, bump=None, sheen=0.0, metal=0.0, alpha=None, emit=0.0):
    """
    color が None なら、頂点に塗った色（paint）を使う。bump は (細かさ, 強さ) の小さな凹凸。
    """
    m = bpy.data.materials.new(name)
    if hasattr(m, 'use_nodes'):
        m.use_nodes = True
    nt = m.node_tree
    p = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if p is None:
        nt.nodes.clear()
        p = nt.nodes.new('ShaderNodeBsdfPrincipled')
        out = nt.nodes.new('ShaderNodeOutputMaterial')
        nt.links.new(p.outputs['BSDF'], out.inputs['Surface'])
    if color is None:
        a = nt.nodes.new('ShaderNodeAttribute')
        a.attribute_name = 'Col'
        nt.links.new(a.outputs['Color'], p.inputs['Base Color'])
    else:
        c = rgb(color) if isinstance(color, str) else color
        p.inputs['Base Color'].default_value = (*c, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Specular IOR Level'].default_value = spec
    p.inputs['Metallic'].default_value = metal
    p.inputs['Subsurface Weight'].default_value = sss
    if sss:
        r = rgb(sss_color) if isinstance(sss_color, str) else (sss_color or (1.0, 0.35, 0.2))
        p.inputs['Subsurface Radius'].default_value = r
        p.inputs['Subsurface Scale'].default_value = sss_scale
    p.inputs['Coat Weight'].default_value = coat
    p.inputs['Coat Roughness'].default_value = coat_rough
    p.inputs['Transmission Weight'].default_value = trans
    p.inputs['Sheen Weight'].default_value = sheen
    if emit:
        p.inputs['Emission Strength'].default_value = emit
        if color is not None:
            p.inputs['Emission Color'].default_value = (*c, 1)
    if alpha is not None:
        p.inputs['Alpha'].default_value = alpha
    if bump:
        scale, strength = bump
        tc = nt.nodes.new('ShaderNodeTexCoord')
        tx = nt.nodes.new('ShaderNodeTexNoise')
        tx.inputs['Scale'].default_value = scale
        tx.inputs['Detail'].default_value = 3
        b = nt.nodes.new('ShaderNodeBump')
        b.inputs['Strength'].default_value = strength
        b.inputs['Distance'].default_value = 0.03
        nt.links.new(tc.outputs['Object'], tx.inputs['Vector'])
        nt.links.new(tx.outputs['Fac'] if 'Fac' in tx.outputs else tx.outputs[0], b.inputs['Height'])
        nt.links.new(b.outputs['Normal'], p.inputs['Normal'])
    return m


# ---------------------------------------------------------------- 形

def mesh(name, verts, faces, mat=None, colors=None, smooth_shade=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.validate()
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if colors is not None:
        at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        for i, c in enumerate(colors):
            at.data[i].color = (*c, 1)
    if smooth_shade:
        for poly in me.polygons:
            poly.use_smooth = True
    if mat:
        me.materials.append(mat)
    return ob


def grid_faces(nu, nv, close_v=True, close_u=False):
    """nu 行 × nv 列の点の格子の面。close_v：列を一周つなぐ。"""
    f = []
    for i in range(nu if close_u else nu - 1):
        for j in range(nv if close_v else nv - 1):
            a, b = i * nv + j, i * nv + (j + 1) % nv
            c, d = ((i + 1) % nu) * nv + (j + 1) % nv, ((i + 1) % nu) * nv + j
            f.append((a, b, c, d))
    return f


def lathe(name, profile, mat, seg=96, rows=96, paint=None, shape=None, smoothen=True):
    """
    (半径, 高さ) の列を、上から下へ、z 軸のまわりに回した形。shape(p, theta, t) で点を動かし、paint(p, theta, t) で色を塗る。
    t は 0（上）〜1（下）。
    """
    prof = spline(profile, rows) if smoothen else [tuple(p) for p in profile]
    rows = len(prof)
    verts, cols = [], []
    for i, (r, z) in enumerate(prof):
        t = i / (rows - 1)
        for j in range(seg):
            th = j / seg * TAU
            p = Vector((max(r, 0.0) * math.cos(th), max(r, 0.0) * math.sin(th), z))
            if shape:
                p = Vector(shape(p, th, t))
            verts.append(p)
            if paint:
                cols.append(paint(p, th, t))
    faces = grid_faces(rows, seg)
    # 上と下のふた
    faces.append(tuple(range(seg - 1, -1, -1)))
    faces.append(tuple((rows - 1) * seg + j for j in range(seg)))
    return mesh(name, verts, faces, mat, cols if paint else None)


def frames(points):
    """曲線に沿った（ねじれの少ない）向きの列。"""
    pts = [Vector(p) for p in points]
    out = []
    prev = None
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        if prev is None:
            up = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
            nrm = (up - d * up.dot(d)).normalized()
        else:
            nrm = (prev - d * prev.dot(d)).normalized()
        prev = nrm
        out.append((p, d, nrm, d.cross(nrm).normalized()))
    return out


def tube(name, points, radius, mat, seg=48, rows=96, paint=None, shape=None, cap=True):
    """
    曲線に沿った管。radius は数か、t（0〜1）の関数。paint(p, a, t, r)・shape(a, t) → 半径の倍率。
    """
    pts = spline(points, rows)
    rad = radius if callable(radius) else (lambda t: radius)
    verts, cols = [], []
    for i, (p, d, nrm, bin_) in enumerate(frames(pts)):
        t = i / (rows - 1)
        for j in range(seg):
            a = j / seg * TAU
            r = rad(t) * (shape(a, t) if shape else 1.0)
            v = p + (nrm * math.cos(a) + bin_ * math.sin(a)) * r
            verts.append(v)
            if paint:
                cols.append(paint(v, a, t, r))
    faces = grid_faces(rows, seg)
    if cap:
        faces.append(tuple(range(seg - 1, -1, -1)))
        faces.append(tuple((rows - 1) * seg + j for j in range(seg)))
    return mesh(name, verts, faces, mat, cols if paint else None)


def round_ends(r, cap=0.08, power=0.5):
    """両はしが丸くすぼまる太さ。"""
    def f(t):
        e = min(t, 1 - t) / cap
        return r * (1.0 if e >= 1 else max(0.0, 1 - (1 - e) ** 2) ** power)
    return f


def blob(name, center, radii, mat, bumps=0.0, scale=1.6, seed=0.0, paint=None, shape=None, detail=5):
    """でこぼこのある丸いかたまり。"""
    import bmesh
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1.0)
    verts, cols = [], []
    for v in bm.verts:
        d = v.co.normalized()
        k = 1 + bumps * fbm(d, scale, seed)
        p = Vector((d.x * radii[0] * k, d.y * radii[1] * k, d.z * radii[2] * k))
        if shape:
            p = Vector(shape(p, d))
        if paint:
            cols.append(paint(p, d))
        verts.append(p + Vector(center))
    faces = [tuple(x.index for x in f.verts) for f in bm.faces]
    bm.free()
    return mesh(name, verts, faces, mat, cols if paint else None)


def sheet(name, fn, mat, nu=40, nv=24, thick=0.02, paint=None, wrap=False):
    """fn(u, v)（u, v は 0〜1）で作る面に、厚みをつける。葉・皮・切り身など。"""
    verts, cols = [], []
    for i in range(nu):
        for j in range(nv):
            u, v = i / (nu - 1), j / (nv if wrap else nv - 1)
            p = Vector(fn(u, v))
            verts.append(p)
            if paint:
                cols.append(paint(p, u, v))
    ob = mesh(name, verts, grid_faces(nu, nv, close_v=wrap), mat, cols if paint else None)
    if thick:
        s = ob.modifiers.new('solid', 'SOLIDIFY')
        s.thickness = thick
        s.offset = 0
        b = ob.modifiers.new('sub', 'SUBSURF')
        b.levels = b.render_levels = 1
    return ob


def disc(name, radius, thick, mat, paint, rings=60, seg=120, bevel=0.35, shape=None):
    """輪切り。上の面を paint(x, y, r) で塗る（r は 0〜1）。側面は r=1 の色。中心が原点、厚みは z。"""
    verts, cols, faces = [], [], []
    h = thick / 2
    b = min(thick * bevel, radius * 0.2)
    prof = [(i / rings * (radius - b), h) for i in range(rings + 1)]
    for k in range(1, 7):
        a = k / 6 * math.pi / 2
        prof.append((radius - b + b * math.sin(a), h - b + b * math.cos(a)))
    side = [(radius, h - b - (thick - 2 * b) * k / 4) for k in range(1, 5)]
    under = [(radius - b + b * math.cos(k / 6 * math.pi / 2), -(h - b) - b * math.sin(k / 6 * math.pi / 2)) for k in range(1, 7)]
    prof += side + under + [(0, -h)]
    for r, z in prof:
        for j in range(seg):
            th = j / seg * TAU
            x, y = r * math.cos(th), r * math.sin(th)
            k = shape(th) if shape else 1.0
            verts.append((x * k, y * k, z))
            cols.append(paint(x, y, clamp(r / radius), z))
    faces = grid_faces(len(prof), seg)
    return mesh(name, verts, faces, mat, cols)


def box(name, size, mat, bevel=0.06, paint=None, cuts=0, center=(0, 0, 0), segs=4):
    """角の丸い箱。"""
    import bmesh
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    if cuts:
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = center
    if paint:
        at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        for i, v in enumerate(me.vertices):
            at.data[i].color = (*paint(v.co), 1)
    if bevel:
        b = ob.modifiers.new('bevel', 'BEVEL')
        b.width = bevel
        b.segments = segs
        b.limit_method = 'ANGLE'
        b.angle_limit = math.radians(40)
    for poly in me.polygons:
        poly.use_smooth = True
    me.materials.append(mat)
    return ob


def place(ob, loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
    """度で向きを決めて置く。"""
    ob.location = Vector(loc)
    ob.rotation_euler = [math.radians(a) for a in rot]
    ob.scale = (scale, scale, scale) if isinstance(scale, (int, float)) else scale
    return ob


def group(obs, loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
    """まとめて動かす（親を置く）。"""
    e = bpy.data.objects.new('group', None)
    bpy.context.scene.collection.objects.link(e)
    for o in obs:
        if o.parent is None:
            o.parent = e
    place(e, loc, rot, scale)
    return e


# ---------------------------------------------------------------- 撮影

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(7)


def area(name, loc, target, size, power, color=(1, 1, 1)):
    li = bpy.data.lights.new(name, 'AREA')
    li.size = size
    li.energy = power
    li.color = color
    ob = bpy.data.objects.new(name, li)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    d = Vector(target) - Vector(loc)
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    return ob


def bounds_points():
    """置いた物の、すべての点（世界の座標）。"""
    dg = bpy.context.evaluated_depsgraph_get()
    pts = []
    for ob in bpy.context.scene.objects:
        if ob.type != 'MESH' or ob.name.startswith('_'):
            continue
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        mw = ev.matrix_world
        step = max(1, len(me.vertices) // 6000)
        pts.extend(mw @ me.vertices[i].co for i in range(0, len(me.vertices), step))
        ev.to_mesh_clear()
    return pts


def _world(top=(0.95, 0.96, 1.0), bottom=(0.34, 0.27, 0.23), strength=0.72):
    """まわりの光：上は明るい白、下は暗い暖色（物の下半分が白っぽくならず、丸みが出る）。"""
    sc = bpy.context.scene
    w = bpy.data.worlds.new('_w')
    sc.world = w
    if hasattr(w, 'use_nodes'):
        w.use_nodes = True
    nt = w.node_tree
    bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = -1
    mr.inputs['From Max'].default_value = 1
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
    nt.links.new(mr.outputs[0], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], bg.inputs[0])
    ramp.color_ramp.interpolation = 'EASE'
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = (*bottom, 1)
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = (*top, 1)
    bg.inputs[1].default_value = strength


def _render(path, samples, threshold=0.02):
    sc = bpy.context.scene
    sc.cycles.samples = samples
    sc.cycles.adaptive_threshold = threshold
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def shoot(path, size=512, samples=96, elev=26.0, azim=-90.0, fill=0.9, aspect=1.0, shadow=0.42, exposure=0.0, lens=85, threads=0, light=1.0, floor=None):
    """
    共通の照明とカメラで撮る。物の大きさに合わせて、画面いっぱいに寄せる。背景は透明。
    floor は影の落ちる床の高さ（決めなければ、いちばん低い点）。
    床の影は、小さく別に撮ってぼかし、薄くして下に敷く（四角く切れないよう、画面のはしでは消す）。
    """
    from PIL import Image, ImageFilter
    sc = bpy.context.scene
    bpy.context.view_layer.update()
    foods = [o for o in sc.objects if o.type == 'MESH']
    pts = bounds_points()
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    mid = (lo + hi) / 2
    span = max((hi - lo).length, 0.01)

    # 照明：左上の大きなやわらかい光、右の弱い光、後ろからの縁の光。明るさは物の大きさに合わせる。
    k = span / 2.6
    kk = k * k * light
    area('_key', mid + Vector((-3.0, -3.0, 5.0)) * k, mid, 3.0 * k, 520 * kk, (1.0, 0.965, 0.91))
    area('_fill', mid + Vector((4.6, -3.2, 2.0)) * k, mid, 3.6 * k, 110 * kk, (0.90, 0.95, 1.0))
    area('_rim', mid + Vector((1.8, 4.6, 3.4)) * k, mid, 2.6 * k, 340 * kk, (1.0, 0.98, 0.94))
    _world()

    cam = bpy.data.cameras.new('_cam')
    cam.lens = lens
    co = bpy.data.objects.new('_cam', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    sc.render.resolution_x = int(size * aspect)
    sc.render.resolution_y = size
    sc.render.resolution_percentage = 100
    el, az = math.radians(elev), math.radians(azim)
    d = Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)))
    dist = span * 4
    target = mid.copy()
    for _ in range(14):
        co.location = target + d * dist
        co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.view_layer.update()
        uv = [world_to_camera_view(sc, co, p) for p in pts]
        x0, x1 = min(p.x for p in uv), max(p.x for p in uv)
        y0, y1 = min(p.y for p in uv), max(p.y for p in uv)
        s = max(x1 - x0, y1 - y0) / fill
        right = co.matrix_world.to_3x3() @ Vector((1, 0, 0))
        up = co.matrix_world.to_3x3() @ Vector((0, 1, 0))
        fw = cam.sensor_width / cam.lens * dist * (1 if aspect >= 1 else aspect)
        fh = fw / aspect if aspect >= 1 else cam.sensor_width / cam.lens * dist
        target += right * ((x0 + x1) / 2 - 0.5) * fw + up * ((y0 + y1) / 2 - 0.5) * fh
        dist *= s

    r = sc.render
    r.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    sc.cycles.max_bounces = 7
    sc.cycles.transparent_max_bounces = 8
    if threads:
        r.threads_mode = 'FIXED'
        r.threads = threads
    r.film_transparent = True
    r.image_settings.file_format = 'PNG'
    r.image_settings.color_mode = 'RGBA'
    r.image_settings.color_depth = '8'
    for vt in ('Khronos PBR Neutral', 'Standard'):
        try:
            sc.view_settings.view_transform = vt
            break
        except TypeError:
            continue
    sc.view_settings.exposure = exposure
    _render(path, samples)
    if shadow <= 0:
        return

    # 影：食べものはカメラに映さず、床に落ちる影だけを小さく撮る
    s = span * 6
    fl = mesh('_floor', [(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [(0, 1, 2, 3)], material('_floor', '#ffffff', rough=1.0, spec=0.0))
    fl.location = (mid.x, mid.y, (lo.z if floor is None else floor) - 0.002 * span)
    fl.is_shadow_catcher = True
    for o in foods:
        o.visible_camera = False
    small = max(96, size // 4)
    r.resolution_x, r.resolution_y = int(small * aspect), small
    _render(path + '.shadow.png', 32, 0.05)
    front = Image.open(path).convert('RGBA')
    sh = Image.open(path + '.shadow.png').convert('RGBA').getchannel('A').resize(front.size, Image.BICUBIC)
    sh = sh.filter(ImageFilter.GaussianBlur(size * 0.016))
    w_, h_ = front.size
    px = sh.load()
    for y in range(h_):
        for x in range(w_):
            e = min(x / w_, 1 - x / w_, y / h_, 1 - y / h_) / 0.13
            v = px[x, y] / 255
            v = clamp((v - 0.10) / 0.90) ** 1.25 * shadow
            px[x, y] = int(255 * v * (1.0 if e >= 1 else smooth(0, 1, e)))
    base = Image.new('RGBA', front.size, (58, 40, 22, 0))
    base.putalpha(sh)
    Image.alpha_composite(base, front).save(path)
    import os
    os.remove(path + '.shadow.png')


# ---------------------------------------------------------------- 平らな板（穴あき）と、まとめた小さな粒

def plate2d(name, loops, thick, mat, bevel=0.03, paint=None):
    """平らな形（外の輪と、穴の輪。点の列）を厚みのある板にする。"""
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '2D'
    cu.fill_mode = 'BOTH'
    cu.extrude = max(thick / 2 - bevel, 0.001)
    cu.bevel_depth = bevel
    cu.bevel_resolution = 4
    cu.offset = -bevel
    for pts in loops:
        sp = cu.splines.new('POLY')
        sp.points.add(len(pts) - 1)
        for i, (x, y) in enumerate(pts):
            sp.points[i].co = (x, y, 0, 1)
        sp.use_cyclic_u = True
    tmp = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(tmp)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg))
    bpy.data.objects.remove(tmp)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if paint:
        at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        for i, v in enumerate(me.vertices):
            at.data[i].color = (*paint(v.co), 1)
    me.materials.clear()
    me.materials.append(mat)
    return ob


def circle(r, cx=0.0, cy=0.0, n=64, sx=1.0, sy=1.0, rot=0.0):
    out = []
    for i in range(n):
        a = i / n * TAU
        x, y = r * sx * math.cos(a), r * sy * math.sin(a)
        out.append((cx + x * math.cos(rot) - y * math.sin(rot), cy + x * math.sin(rot) + y * math.cos(rot)))
    return out


def beads(name, items, mat, detail=2, shape=None):
    """小さな粒をひとつの形にまとめる。items は (中心, (rx, ry, rz), 向き(Euler の度) か None, 色)。"""
    import bmesh
    from mathutils import Euler
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1.0)
    base = [v.co.copy() for v in bm.verts]
    tris = [tuple(x.index for x in f.verts) for f in bm.faces]
    bm.free()
    verts, faces, cols = [], [], []
    for c, r, rot, col in items:
        m = Euler([math.radians(a) for a in rot]).to_matrix() if rot else None
        o = len(verts)
        for b in base:
            q = Vector(shape(b)) if shape else b
            p = Vector((q.x * r[0], q.y * r[1], q.z * r[2]))
            verts.append((m @ p if m else p) + Vector(c))
            cols.append(col)
        faces.extend(tuple(o + i for i in t) for t in tris)
    return mesh(name, verts, faces, mat, cols)


def tubes(name, items, mat, seg=10, rows=16):
    """細い管をひとつの形にまとめる。items は (点の列, 太さ（数か t の関数）, 色（rgb か t の関数）)。"""
    verts, faces, cols = [], [], []
    for pts, rad, col in items:
        o = len(verts)
        line = spline(pts, rows)
        for i, (p, d, nrm, bin_) in enumerate(frames(line)):
            t = i / (rows - 1)
            r = rad(t) if callable(rad) else rad
            c = col(t) if callable(col) else col
            for j in range(seg):
                a = j / seg * TAU
                verts.append(p + (nrm * math.cos(a) + bin_ * math.sin(a)) * r)
                cols.append(c)
        faces.extend(tuple(o + i for i in f) for f in grid_faces(rows, seg))
        faces.append(tuple(o + i for i in range(seg - 1, -1, -1)))
        faces.append(tuple(o + (rows - 1) * seg + i for i in range(seg)))
    return mesh(name, verts, faces, mat, cols)


def merge_blobs(name, parts, mat, voxel=0.045, smooth_steps=8):
    """丸いかたまりをいくつか、ひとつながりの形に溶かし合わせる（しょうがなど）。parts は (中心, 半径3つ, 向き)。"""
    ob = beads(name, [(c, r, rot, (1, 1, 1)) for c, r, rot in parts], mat, detail=4)
    m = ob.modifiers.new('remesh', 'REMESH')
    m.mode = 'VOXEL'
    m.voxel_size = voxel
    m.use_smooth_shade = True
    s = ob.modifiers.new('smooth', 'SMOOTH')
    s.factor = 0.6
    s.iterations = smooth_steps
    return ob
