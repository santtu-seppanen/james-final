"""Renders the drink pictures in src/assets/drinks with Blender's Cycles.

Everything is procedural: glass, liquid, ice and garnish are built from the
DRINKS table below, so a new drink is one more entry. Not run by the build.

    uv venv --python 3.13 /tmp/art && uv pip install --python /tmp/art/bin/python bpy pillow numpy
    /tmp/art/bin/python art/render_drinks.py OUT_DIR [name ...]

OUT_DIR gets the raw renders; the finished .webp files go to src/assets/drinks.
"""
import math, os, random, sys
import bpy, bmesh
import numpy as np
from mathutils import Euler, Vector
from PIL import Image, ImageEnhance

HERE = os.path.dirname(os.path.abspath(__file__))
DEST = os.path.join(HERE, '..', 'src', 'assets', 'drinks')
# Small copies for the config UI's profile page, which can't reach the kiosk's.
THUMBS = os.path.join(HERE, '..', '..', 'cloud', 'public', 'drinks')
RENDER_PX, OUT_PX, SAMPLES = 640, 320, 160

# Inner radius at the bottom and top, height, thickness of the base.
GLASSES = {
    'highball': dict(r0=0.62, r1=0.74, h=2.75, base=0.20),
    'tall': dict(r0=0.60, r1=0.88, h=2.55, base=0.22),
    'rocks': dict(r0=0.86, r1=1.04, h=1.75, base=0.26),
    'flute': dict(r0=0.40, r1=0.60, h=2.90, base=0.30),
    'coupe': dict(),
}

LIME = ((0.30, 0.55, 0.05), (0.62, 0.86, 0.22))
LEMON = ((0.95, 0.68, 0.03), (1.0, 0.86, 0.25))
ORANGE = ((0.95, 0.36, 0.01), (1.0, 0.55, 0.06))
GRAPEFRUIT = ((0.95, 0.45, 0.12), (0.98, 0.26, 0.20))
APPLE = ((0.55, 0.03, 0.02), (0.97, 0.90, 0.62))

# colors: bottom to top. cloud: 0 = clear spirit, 1 = juice you can't see through.
DRINKS = {
    # "AI drink": one nobody has poured yet, violet to turquoise, with sparkles.
    'ai': dict(glass='tall', colors=['#6a3cff', '#3f7bff', '#14d0e0'], cloud=.4, ice=4, bubbles=70, sparkles=True),
    'drink': dict(glass='tall', colors=['#ff2f6d', '#ff8a1f', '#ffc53d'], cloud=.25, ice=5, fruit=ORANGE, mint=True, straw='#ffffff'),
    'mikahakkinen': dict(glass='tall', colors=['#e8123f', '#ff5c7c', '#ffb3c0'], cloud=.1, ice=5, fruit=LIME, bubbles=70),
    'whiskey': dict(glass='rocks', colors=['#d9730f', '#f0a030'], cloud=0, ice=1, fill=.52),
    'vodka': dict(glass='rocks', colors=['#e3f1ff', '#f4faff'], cloud=0, ice=3, fill=.58, fruit=LEMON),
    'cranberry_lime': dict(glass='rocks', colors=['#e01440', '#ff4a66'], cloud=.15, ice=3, fruit=LIME, mint=True),
    'sea_breeze': dict(glass='tall', colors=['#ff8a70', '#f5365c', '#c40d38'], cloud=.2, ice=5, fruit=GRAPEFRUIT),
    'ginrickey': dict(glass='tall', colors=['#dff5d0', '#f0fbe6'], cloud=.05, ice=5, fruit=LIME, bubbles=90, mint=True),
    'moukku': dict(glass='highball', colors=['#ff9a4d', '#ffc07a'], cloud=.12, ice=5, fruit=LEMON, bubbles=70),
    'humppaleka': dict(glass='tall', colors=['#17a64a', '#9ad22c', '#ffe03a'], cloud=.45, ice=3, fruit=LIME, straw='#59d83c'),
    'gin_tonic': dict(glass='highball', colors=['#e2f2ff', '#f6fbff'], cloud=0, ice=5, fruit=LIME, bubbles=110, straw='#1c1c22'),
    'grey_drink': dict(glass='highball', colors=['#dfe5ea', '#f4f6f8'], cloud=.55, ice=4, fruit=GRAPEFRUIT, bubbles=50),
    'tequila_sunrise': dict(glass='highball', colors=['#e00f2e', '#ff5a1f', '#ffb01f', '#ffc83a'], cloud=.4, ice=4, fruit=ORANGE, cherry=True),
    'red_drink': dict(glass='highball', colors=['#c8082c', '#f02048'], cloud=.12, ice=5, fruit=LIME, straw='#1c1c22'),
    'rum_coke': dict(glass='highball', colors=['#7a2a0a', '#b04a16'], cloud=0, ice=5, fruit=LIME, bubbles=60, straw='#d3202c'),
    'screwdriver': dict(glass='highball', colors=['#ff9500', '#ffb524'], cloud=.6, ice=4, fruit=ORANGE),
    'margarita': dict(glass='coupe', colors=['#9fd62e', '#d9ef7a'], cloud=.4, ice=0, fruit=LIME, salt=True),
    # The profile drinks (cloud/src/catalog.js): file name = recipe id.
    'cosmopolitan': dict(glass='coupe', colors=['#e8104a', '#ff5580'], cloud=.25, ice=0, fruit=LIME),
    'madras': dict(glass='highball', colors=['#d90f3c', '#ff4a2a', '#ff9a1a'], cloud=.35, ice=5, fruit=ORANGE),
    'gintonic': dict(glass='tall', colors=['#dcecff', '#f4f9ff'], cloud=0, ice=5, fruit=LIME, bubbles=120),
    'french75': dict(glass='flute', colors=['#f2d668', '#fff0a8'], cloud=.05, fruit=LEMON, bubbles=90),
    'mimosa': dict(glass='flute', colors=['#ff9f0a', '#ffc640'], cloud=.45, fruit=ORANGE, bubbles=60),
    'gimlet': dict(glass='coupe', colors=['#b8e85a', '#e2f7a0'], cloud=.3, ice=0, fruit=LIME),
    'tomcollins': dict(glass='tall', colors=['#f6eaa0', '#fdf8d0'], cloud=.2, ice=5, fruit=LEMON, bubbles=90, cherry=True),
    'daiquiri': dict(glass='coupe', colors=['#e6f0b0', '#f8fbdc'], cloud=.45, ice=0, fruit=LIME),
    'mojito': dict(glass='highball', colors=['#a8dc6a', '#e4f6c8'], cloud=.15, ice=5, fruit=LIME, mint=True, bubbles=80, straw='#2f8f3a'),
    'cubalibre': dict(glass='tall', colors=['#3a1204', '#8a340c'], cloud=.05, ice=5, fruit=LIME, bubbles=70, straw='#1c1c22'),
    'darkstormy': dict(glass='highball', colors=['#e8b04a', '#c9781c', '#451a06'], cloud=.3, ice=5, fruit=LIME, bubbles=60),
    'moscowmule': dict(glass='rocks', colors=['#d9a441', '#f2d27a'], cloud=.4, ice=3, fruit=LIME, mint=True, bubbles=40),
    'paloma': dict(glass='highball', colors=['#ff6f6a', '#ffa090'], cloud=.35, ice=5, fruit=GRAPEFRUIT, bubbles=60, salt=True),
    'tequilasunrise': dict(glass='tall', colors=['#d10a2c', '#ff4d1c', '#ffa51a', '#ffd13a'], cloud=.4, ice=4, fruit=ORANGE, cherry=True, straw='#d3202c'),
    'baybreeze': dict(glass='highball', colors=['#e0245a', '#ff6a5a', '#ffd05a'], cloud=.3, ice=5, fruit=LIME),
    'rumpunch': dict(glass='tall', colors=['#c80f30', '#ff5a14', '#ffb81f'], cloud=.45, ice=5, fruit=ORANGE, mint=True, straw='#ffc400'),
    'capecodder': dict(glass='rocks', colors=['#b90a2e', '#ee2a50'], cloud=.15, ice=3, fruit=LIME),
    'lonkero': dict(glass='tall', colors=['#e6dcd6', '#f6efe9'], cloud=.6, ice=4, fruit=GRAPEFRUIT, bubbles=60),
    'karpalolonkero': dict(glass='tall', colors=['#f0607e', '#ffa8b8'], cloud=.4, ice=4, fruit=GRAPEFRUIT, bubbles=60),
    'jallukola': dict(glass='highball', colors=['#2c0e04', '#6e2a0a'], cloud=.05, ice=5, fruit=LEMON, bubbles=60),
    'jallujaffa': dict(glass='highball', colors=['#e87800', '#ffa416'], cloud=.4, ice=5, fruit=ORANGE, bubbles=50, straw='#1c1c22'),
    'vodkabattery': dict(glass='tall', colors=['#e8486a', '#ffb0a0', '#fff0b0'], cloud=.2, ice=5, fruit=LEMON, bubbles=80),
    'whiskeyginger': dict(glass='highball', colors=['#c9781c', '#f0bc50'], cloud=.05, ice=4, fruit=LIME, bubbles=70),
    'whiskeysour': dict(glass='rocks', colors=['#d98a14', '#f5c04a', '#fbe9b8'], cloud=.45, ice=2, fruit=LEMON, cherry=True),
    'applewhiskey': dict(glass='rocks', colors=['#b8781a', '#e0b84a'], cloud=.25, ice=3, apple=True),
    'applemule': dict(glass='highball', colors=['#c8c040', '#ece684'], cloud=.35, ice=5, fruit=LIME, mint=True, bubbles=50),
    'virginsunrise': dict(glass='highball', colors=['#e2143a', '#ff7a14', '#ffc028'], cloud=.6, ice=4, fruit=ORANGE, cherry=True, straw='#ffffff'),
    'tropicalcooler': dict(glass='tall', colors=['#ffa000', '#ffcc22', '#e8e860'], cloud=.55, ice=5, fruit=ORANGE, mint=True, straw='#22a0d8'),
    'applefizz': dict(glass='tall', colors=['#cfd848', '#eef29a'], cloud=.2, ice=5, apple=True, bubbles=100),
    'cranberryspritz': dict(glass='flute', colors=['#c4062a', '#f23458'], cloud=.1, fruit=LIME, bubbles=90),
}


def linear(hex_color):
    rgb = [int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in rgb] + [1]


def add(mesh_name, bm, material, smooth_angle=35):
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(smooth_angle):
            e.smooth = False
    me = bpy.data.meshes.new(mesh_name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(mesh_name, me)
    me.materials.append(material)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def lathe(name, profile, material, steps=128):
    """Spins (radius, z) points round the z axis; the profile starts and ends on it."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r < 1e-5:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(t), r * math.sin(t), z))
                          for t in (2 * math.pi * i / steps for i in range(steps))])
    for a, b in zip(rings, rings[1:]):
        for i in range(steps):
            k = (i + 1) % steps
            if len(a) == 1:
                bm.faces.new((a[0], b[k], b[i]))
            elif len(b) == 1:
                bm.faces.new((a[i], a[k], b[0]))
            else:
                bm.faces.new((a[i], a[k], b[k], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add(name, bm, material)


def material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree.nodes, m.node_tree.links, m.node_tree.nodes['Principled BSDF']


def glass_like(name, color=(1, 1, 1, 1), ior=1.45, rough=0.0):
    m, _, _, p = material(name)
    p.inputs['Base Color'].default_value = color
    p.inputs['Roughness'].default_value = rough
    p.inputs['IOR'].default_value = ior
    p.inputs['Transmission Weight'].default_value = 1
    return m


def solid(name, color, rough=.4, sss=0):
    m, _, _, p = material(name)
    p.inputs['Base Color'].default_value = color
    p.inputs['Roughness'].default_value = rough
    p.inputs['Subsurface Weight'].default_value = sss
    p.inputs['Subsurface Scale'].default_value = .1
    return m


def liquid_material(colors, cloud, z0, z1):
    """Colour by height. Clear drinks refract, cloudy ones also glow from inside."""
    m, nodes, links, p = material('liquid')
    pos = nodes.new('ShaderNodeNewGeometry')
    sep = nodes.new('ShaderNodeSeparateXYZ')
    rng = nodes.new('ShaderNodeMapRange')
    ramp = nodes.new('ShaderNodeValToRGB')
    rng.inputs['From Min'].default_value, rng.inputs['From Max'].default_value = z0, z1
    links.new(pos.outputs['Position'], sep.inputs[0])
    links.new(sep.outputs['Z'], rng.inputs['Value'])
    links.new(rng.outputs[0], ramp.inputs[0])
    stops = ramp.color_ramp.elements
    while len(stops) < len(colors):
        stops.new(.5)
    for i, c in enumerate(colors):
        stops[i].position = .06 + .8 * i / (len(colors) - 1)
        stops[i].color = linear(c)
    links.new(ramp.outputs[0], p.inputs['Base Color'])
    p.inputs['IOR'].default_value = 1.33
    p.inputs['Roughness'].default_value = .02 + .1 * cloud
    p.inputs['Transmission Weight'].default_value = 1 - .75 * cloud
    links.new(ramp.outputs[0], p.inputs['Emission Color'])
    p.inputs['Emission Strength'].default_value = .05 + .45 * cloud
    return m


def citrus_image(name, rind, flesh, px=512):
    y, x = np.mgrid[0:px, 0:px] / (px / 2) - 1
    r, a = np.hypot(x, y), np.arctan2(y, x)
    rng = np.random.default_rng(3)
    n = 9
    seg = (a / (2 * math.pi) * n) % 1
    edge = np.minimum(seg, 1 - seg) * 2 * math.pi / n * np.maximum(r, .01)  # distance to a segment wall
    streak = np.interp((a + math.pi) / (2 * math.pi) * 140, np.arange(141), rng.normal(1.05, .09, 141))
    streak = streak * (1 + .05 * np.sin(r * 9 + a * 5))
    pith = np.array([.97, .93, .74])
    img = np.ones((px, px, 4), np.float32)
    juicy = np.clip((edge - .018) / .02, 0, 1) * np.clip((.83 - r) / .03, 0, 1) * np.clip((r - .07) / .04, 0, 1)
    body = np.array(flesh)[None, None] * (streak * (.82 + .25 * r))[..., None]
    img[..., :3] = pith * (1 - juicy[..., None]) + body * juicy[..., None]
    peel = np.clip((r - .91) / .02, 0, 1)[..., None]
    img[..., :3] = np.clip(img[..., :3] * (1 - peel) + np.array(rind) * peel, 0, 1)
    im = bpy.data.images.new(name, px, px, float_buffer=False)
    im.pixels.foreach_set(img.ravel())
    im.pack()
    return im


def citrus(rind, flesh, radius, location, rotation):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=96, radius1=1, radius2=1, depth=.17)
    bmesh.ops.bevel(bm, geom=[e for e in bm.edges if abs(e.calc_face_angle(0)) > 1], offset=.035, segments=3, affect='EDGES')
    m, nodes, links, p = material('citrus')
    co, mp, tex = (nodes.new(t) for t in ('ShaderNodeTexCoord', 'ShaderNodeMapping', 'ShaderNodeTexImage'))
    mp.inputs['Location'].default_value = (.5, .5, 0)
    mp.inputs['Scale'].default_value = (.5, .5, 1)
    tex.image = citrus_image('citrus', rind, flesh)
    links.new(co.outputs['Object'], mp.inputs[0])
    links.new(mp.outputs[0], tex.inputs[0])
    links.new(tex.outputs[0], p.inputs['Base Color'])
    links.new(tex.outputs[0], p.inputs['Emission Color'])
    p.inputs['Emission Strength'].default_value = .4
    p.inputs['Roughness'].default_value = .22
    p.inputs['Coat Weight'].default_value = .5
    ob = add('citrus', bm, m)
    ob.scale = (radius,) * 3
    ob.location, ob.rotation_euler = location, rotation
    return ob


def ice_cube(size, location, rng, mat):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co += Vector(rng.uniform(-.06, .06) for _ in range(3))
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=.11, segments=4, affect='EDGES')
    ob = add('ice', bm, mat, 80)
    ob.scale = (size, size, size * rng.uniform(.85, 1.05))
    ob.location = location
    ob.rotation_euler = Euler((rng.uniform(-.45, .45), rng.uniform(-.45, .45), rng.uniform(0, 3)))
    tex = bpy.data.textures.new('ice', 'CLOUDS')
    tex.noise_scale = .5
    sub = ob.modifiers.new('sub', 'SUBSURF')
    sub.levels = sub.render_levels = 2
    dis = ob.modifiers.new('dis', 'DISPLACE')
    dis.texture, dis.strength = tex, .05


def mint(location, rng):
    mat = solid('mint', (.10, .50, .06, 1), .4, .2)
    for i in range(6):
        bm = bmesh.new()
        n, w = 12, 6
        grid = []
        for a in range(n + 1):
            t = a / n
            half = .30 * math.sin(math.pi * t ** .8) * (1 + .07 * math.sin(a * 2.6))
            grid.append([bm.verts.new((t, half * (b / w * 2 - 1),
                                       .16 * abs(b / w * 2 - 1) * math.sin(math.pi * t) - .25 * t * t + .012 * math.sin(a * 2.4 + abs(b - 3))))
                         for b in range(w + 1)])
        for a in range(n):
            for b in range(w):
                bm.faces.new((grid[a][b], grid[a + 1][b], grid[a + 1][b + 1], grid[a][b + 1]))
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.001)
        ob = add('leaf', bm, mat, 80)
        ob.modifiers.new('thick', 'SOLIDIFY').thickness = .02
        s = rng.uniform(.42, .6)
        ob.scale = (s, s, s)
        ob.location = Vector(location) + Vector((0, 0, .06 * i))
        ob.rotation_euler = Euler((rng.uniform(-.3, .3), rng.uniform(-1.0, -.35), i * 2.4 + rng.uniform(-.2, .2)))


def tube(points, radius, mat):
    cu = bpy.data.curves.new('tube', 'CURVE')
    cu.dimensions, cu.bevel_depth, cu.bevel_resolution, cu.use_fill_caps = '3D', radius, 8, True
    sp = cu.splines.new('POLY')
    sp.points.add(len(points) - 1)
    for p, co in zip(sp.points, points):
        p.co = (*co, 1)
    cu.materials.append(mat)
    ob = bpy.data.objects.new('tube', cu)
    bpy.context.scene.collection.objects.link(ob)


def panel(location, target, size, strength, color=(1, 1, 1), soft=.5, liquid_only=False):
    """A softbox: a glowing card that fades out towards its edges."""
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=1)
    m = bpy.data.materials.new('panel')
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    nodes.clear()
    out, em = nodes.new('ShaderNodeOutputMaterial'), nodes.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = (*color, 1)
    co, sep = nodes.new('ShaderNodeTexCoord'), nodes.new('ShaderNodeSeparateXYZ')
    links.new(co.outputs['Object'], sep.inputs[0])
    fades = []
    for axis in 'XY':
        ab, mr = nodes.new('ShaderNodeMath'), nodes.new('ShaderNodeMapRange')
        ab.operation, mr.interpolation_type = 'ABSOLUTE', 'SMOOTHERSTEP'
        mr.inputs['From Min'].default_value, mr.inputs['From Max'].default_value = 1, 1 - soft
        links.new(sep.outputs[axis], ab.inputs[0])
        links.new(ab.outputs[0], mr.inputs['Value'])
        fades.append(mr.outputs[0])
    mul, gain = nodes.new('ShaderNodeMath'), nodes.new('ShaderNodeMath')
    mul.operation = gain.operation = 'MULTIPLY'
    links.new(fades[0], mul.inputs[0])
    links.new(fades[1], mul.inputs[1])
    links.new(mul.outputs[0], gain.inputs[0])
    gain.inputs[1].default_value = strength
    glow = gain.outputs[0]
    if liquid_only:
        # Seen through the drink a ray has crossed five or more surfaces; through
        # empty glass at most four. Keeps the empty top from turning white.
        path, deep, mix = nodes.new('ShaderNodeLightPath'), nodes.new('ShaderNodeMapRange'), nodes.new('ShaderNodeMath')
        deep.inputs['From Min'].default_value, deep.inputs['From Max'].default_value = 4, 5
        deep.inputs['To Min'].default_value = .10
        mix.operation = 'MULTIPLY'
        links.new(path.outputs['Transmission Depth'], deep.inputs['Value'])
        links.new(deep.outputs[0], mix.inputs[0])
        links.new(glow, mix.inputs[1])
        glow = mix.outputs[0]
    links.new(glow, em.inputs['Strength'])
    links.new(em.outputs[0], out.inputs['Surface'])
    ob = add('panel', bm, m)
    ob.scale = (size[0] / 2, size[1] / 2, 1)
    ob.location = location
    ob.rotation_euler = (Vector(target) - Vector(location)).to_track_quat('-Z', 'Y').to_euler()
    ob.visible_camera = False


def build(name, d):
    rng = random.Random(name)
    clear = glass_like('glass', ior=1.45)
    if d['glass'] == 'coupe':
        h, rim = 2.6, 1.12
        bowl = [(0, 1.42), (.35, 1.46), (.68, 1.62), (.92, 1.88), (1.05, 2.2), (rim, h)]
        inner = [(0, 1.50), (.33, 1.54), (.64, 1.69), (.87, 1.93), (1.0, 2.22), (rim - .05, h)]
        foot = [(0, 0), (.80, 0), (.82, .03), (.78, .06), (.35, .12), (.09, .24), (.065, .5), (.065, 1.1), (.10, 1.32), (.2, 1.43)]
        bowl, inner = rounded(bowl), rounded(inner)
        lathe('glass', foot + bowl[2:] + [(rim - .025, h + .02)] + inner[::-1], clear)
        top = 2.36
        r_top = float(np.interp(top, [p[1] for p in inner], [p[0] for p in inner]))
        wet = [p for p in inner if p[1] < top] + [(r_top, top)]
        z0 = 1.5
    else:
        g = GLASSES[d['glass']]
        h, wall, rim = g['h'], .055, g['r1'] + .055
        r = lambda z: g['r0'] + (g['r1'] - g['r0']) * (z - g['base']) / (h - g['base'])
        z0 = g['base']
        outer0 = r(0) + wall + .02
        lathe('glass', [(0, .05), (outer0 * .75, .04), (outer0 - .09, 0), (outer0 - .02, .02), (outer0, .08), (r(z0 + .1) + wall, z0 + .1),
                        (rim, h - .03), (rim - .012, h), (g['r1'] + .012, h), (g['r1'], h - .03),
                        (r(z0 + .12), z0 + .12), (r(z0) - .04, z0 + .02), (r(z0) - .14, z0), (0, z0)], clear)
        top = z0 + (h - z0) * d.get('fill', .84)
        wet = [(0, z0), (r(z0) - .14, z0), (r(z0) - .04, z0 + .02), (r(z0 + .12), z0 + .12), (r(top), top)]
        r_top = r(top)
    # A hair into the glass wall, so there is no film of air between them.
    wet = [(p[0] + .008 if p[0] else 0, p[1] - .006) for p in wet[:-1]] + [(r_top + .008, top + .03), (r_top - .06, top), (0, top)]
    lathe('liquid', wet, liquid_material(d['colors'], d['cloud'], z0, top))

    n = d.get('ice', 0)
    if n:
        ice = glass_like('ice', (.97, .99, 1, 1), 1.2, .03)
        if n == 1:
            ice_cube(1.02, (.05, 0, top - .22), rng, ice)
        elif d['glass'] == 'rocks':
            for x, y, z in [(-.36, .15, -.12), (.38, -.12, -.06), (.0, .3, -.62)][:n]:
                ice_cube(.68, (x, y, top + z), rng, ice)
        else:
            for i in range(n):
                z = top + .02 - i * .43
                ice_cube(.60, ((-1) ** i * .19, rng.uniform(-.12, .12), z), rng, ice)

    if d.get('bubbles'):
        air = glass_like('bubble', ior=.8)
        for _ in range(d['bubbles']):
            z = rng.uniform(z0 + .08, top - .04)
            a, rr = rng.uniform(math.pi, 2 * math.pi), r_top * .84 * math.sqrt(rng.uniform(.4, .95))
            bm = bmesh.new()
            bmesh.ops.create_icosphere(bm, subdivisions=2, radius=rng.uniform(.010, .026))
            add('bubble', bm, air, 180).location = (rr * math.cos(a), rr * math.sin(a), z)

    if d.get('straw'):
        a, b = Vector((-.32, .25, z0 + .1)), Vector((.02 - r_top * .75, .30, h + .55))
        tube([a, b], .055, solid('straw', linear(d['straw']), .3))
    if d.get('fruit'):
        size = .50 if d['glass'] != 'rocks' else .54
        citrus(*d['fruit'], size * (.8 if d['glass'] == 'flute' else 1), (rim * .90, -.22, h + .10), Euler((math.radians(80), math.radians(12), math.radians(20))))
    if d.get('apple'):
        ob = citrus(*APPLE, .52, (rim * .90, -.22, h + .10), Euler((math.radians(80), math.radians(12), math.radians(20))))
        ob.scale = (.52, .52, .34)
    if d.get('mint'):
        mint((-r_top * .35, -.15, max(top + .12, h - .18)), rng)
    if d.get('cherry'):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=24, radius=.2)
        at = Vector((-.25, -.3, h + .02))
        add('cherry', bm, solid('cherry', (.55, .005, .015, 1), .08, .15), 180).location = at
        tube([at + Vector((.02 * i * i * .25, 0, .17 + .1 * i)) for i in range(7)], .014, solid('stem', (.12, .10, .02, 1)))
    if d.get('sparkles'):
        for x, z, size in [(1.15, h + .15, .34), (-1.15, h - .25, .22), (1.0, .9, .18)]:
            sparkle((x, -.2, z), size)
    if d.get('salt'):
        salt = solid('salt', (1, 1, 1, 1), .5)
        salt.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = (1, 1, 1, 1)
        salt.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = .35
        bm = bmesh.new()
        for _ in range(1500):
            a = rng.uniform(0, 2 * math.pi)
            rr, z = rim + rng.gauss(-.02, .025), h + rng.gauss(-.02, .035)
            before = set(bm.verts)
            bmesh.ops.create_cube(bm, size=rng.uniform(.018, .04))
            rot = Euler([rng.uniform(0, 3) for _ in range(3)]).to_matrix()
            for v in set(bm.verts) - before:
                v.co = rot @ v.co + Vector((rr * math.cos(a), rr * math.sin(a), z))
        add('salt', bm, salt, 1)
    return h, (z0 + top) / 2, top - z0


def sparkle(location, size):
    """A four-pointed star that shines by itself."""
    m, _, _, p = material('sparkle')
    p.inputs['Base Color'].default_value = (.9, .93, 1, 1)
    p.inputs['Emission Color'].default_value = (.85, .9, 1, 1)
    p.inputs['Emission Strength'].default_value = .9
    bm = bmesh.new()
    front, back = bm.verts.new((0, -.18, 0)), bm.verts.new((0, .18, 0))
    ring = []
    for i in range(8):
        a, r = math.pi / 2 + i * math.pi / 4, 1 if i % 2 == 0 else .22
        ring.append(bm.verts.new((r * math.cos(a), 0, r * math.sin(a))))
    for i in range(8):
        bm.faces.new((front, ring[i], ring[(i + 1) % 8]))
        bm.faces.new((back, ring[(i + 1) % 8], ring[i]))
    ob = add('sparkle', bm, m, 1)
    ob.location, ob.scale = location, (size,) * 3


def rounded(points, steps=6):
    """Catmull-Rom through the points, so a curved glass has no corners."""
    pts = [points[0], *points, points[-1]]
    out = []
    for a, b, c, d in zip(pts, pts[1:], pts[2:], pts[3:]):
        for i in range(steps):
            t = i / steps
            out.append(tuple(.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t ** 3)
                             for p, q, r, s in zip(a, b, c, d)))
    return out + [points[-1]]


def scene(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    studio(*build(name, DRINKS[name]))


def studio(h, wet_mid, wet_h):
    """Lights, camera and render settings for something `h` high."""
    sc = bpy.context.scene
    mid = h * .52

    # Dark field, like a bar photo: two tall strips draw the edges of the
    # glass, a card behind it lights the drink up, a soft key does the garnish.
    panel((-4.2, .6, 2.6), (0, 0, mid), (1.5, 6), 9, (.86, .93, 1), .9)
    panel((4.2, .9, 2.6), (0, 0, mid), (1.5, 6), 9, (1, .93, .84), .9)
    panel((0, 4.0, wet_mid), (0, 0, wet_mid), (3.4, wet_h * 1.9), 2.3, soft=.8, liquid_only=True)
    panel((-2.4, -5, 6), (0, 0, mid), (3.4, 3.4), 13, soft=.6)
    world = bpy.data.worlds.new('w')
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (.012, .013, .02, 1)

    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.lens = 85
    cam.location = (0, -12.0, h * .5 + 2.7)
    cam.rotation_euler = (Vector((0, 0, h * .53)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(cam)
    sc.camera = cam

    sc.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    try:
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        for dev in prefs.devices:
            dev.use = dev.type == 'METAL'
        sc.cycles.device = 'GPU'
    except TypeError:
        pass  # no GPU: slower, same picture
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = sc.cycles.transmission_bounces = 20
    sc.cycles.caustics_reflective = sc.cycles.caustics_refractive = True
    sc.cycles.sample_clamp_indirect = 6
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = RENDER_PX
    sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'


def finish(raw, dest, margin, thumbs=True):
    """Crop to the drink, centre it on a square and shrink to screen size."""
    im = Image.open(raw).convert('RGBA')
    box = im.getchannel('A').point(lambda a: 255 if a > 12 else 0).getbbox()
    im = im.crop(box)
    im = ImageEnhance.Brightness(im).enhance(1.18)
    side = round(max(im.size) * margin)
    square = Image.new('RGBA', (side, side))
    square.paste(im, ((side - im.width) // 2, (side - im.height) // 2))
    square.resize((OUT_PX, OUT_PX), Image.LANCZOS).save(dest, 'WEBP', quality=84, alpha_quality=90, method=6)
    if not thumbs:
        return
    os.makedirs(THUMBS, exist_ok=True)
    square.resize((112, 112), Image.LANCZOS).save(os.path.join(THUMBS, os.path.basename(dest)), 'WEBP', quality=80, method=6)


if __name__ == '__main__':
    out = os.path.abspath(sys.argv[1])
    os.makedirs(out, exist_ok=True)
    for name in sys.argv[2:] or DRINKS:
        scene(name)
        bpy.context.scene.render.filepath = os.path.join(out, name + '.png')
        bpy.ops.render.render(write_still=True)
        finish(os.path.join(out, name + '.png'), os.path.join(DEST, name + '.webp'),
               1.22 if DRINKS[name]['glass'] == 'rocks' else 1.02, name != 'ai')
        print('rendered', name, flush=True)
