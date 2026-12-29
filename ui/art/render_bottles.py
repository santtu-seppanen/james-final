"""Renders the bottle pictures (shot mode) in src/assets/bottles, in the same
studio as the drinks. The labels are our own, not the makers'. Not run by the
build.

    uv venv --python 3.13 /tmp/art && uv pip install --python /tmp/art/bin/python bpy pillow numpy
    /tmp/art/bin/python art/render_bottles.py OUT_DIR [name ...]
"""
import math, os, sys
import bpy, bmesh
import numpy as np
from mathutils import Euler
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from render_drinks import LIME, ORANGE, add, citrus, finish, glass_like, lathe, linear, liquid_material, material, rounded, solid, studio, tube

DEST = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'assets', 'bottles')
FONTS = '/System/Library/Fonts/Supplemental/'

# (radius, z) from the foot to the lip.
SHAPES = {
    'tall': [(.60, 0), (.64, .08), (.64, 2.35), (.60, 2.55), (.42, 2.74), (.24, 2.86), (.20, 3.0), (.20, 3.45)],
    'square': [(.68, 0), (.72, .08), (.72, 2.1), (.68, 2.25), (.34, 2.45), (.22, 2.6), (.20, 3.35)],
    'slim': [(.50, 0), (.54, .08), (.54, 1.95), (.48, 2.25), (.24, 2.65), (.18, 2.85), (.17, 3.5)],
    'flask': [(.62, 0), (.70, .1), (.74, .8), (.70, 1.7), (.62, 2.1), (.40, 2.4), (.22, 2.62), (.19, 3.35)],
    'curacao': [(.52, 0), (.66, .12), (.74, .55), (.66, 1.2), (.40, 1.95), (.21, 2.45), (.17, 3.55)],
    'small': [(.50, 0), (.56, .08), (.56, 1.35), (.52, 1.6), (.28, 2.05), (.21, 2.35), (.20, 2.75)],
    'syrup': [(.60, 0), (.66, .1), (.62, .5), (.66, 1.6), (.62, 1.95), (.30, 2.3), (.19, 2.45), (.18, 3.0)],
}

# liquid colours bottom to top, cap colour, label: (paper, ink, accent, title, small print, z from, z to)
BOTTLES = {
    'vodka': dict(shape='tall', liquid=['#e3f1ff', '#f4faff'], cap='#c9ced6', label=('#f4f7fb', '#14398a', '#2a6fd6', 'VODKA', '40 %  ·  0,7 l', .45, 1.95)),
    'gin': dict(shape='square', liquid=['#d8f0ee', '#eefaf8'], cap='#b81828', label=('#f6f1e6', '#9a1420', '#1f6a4c', 'GIN', 'LONDON DRY', .4, 1.8)),
    'rum': dict(shape='tall', liquid=['#eadfae', '#f6efd0'], cap='#d7d9dc', label=('#f7f4ea', '#1a1a1e', '#c01c28', 'RUM', 'CARTA BLANCA', .45, 1.85)),
    'whiskey': dict(shape='square', liquid=['#b85c08', '#e8941c'], cap='#14100c', label=('#17130f', '#f2e9d8', '#d8a23a', 'WHISKEY', 'OAK AGED', .35, 1.75)),
    'tequila': dict(shape='flask', liquid=['#d89a18', '#f4c84a'], cap='#8a1c10', label=('#ffd34a', '#3a1608', '#c02a14', 'TEQUILA', 'REPOSADO', .5, 1.65)),
    'jaloviina': dict(shape='flask', liquid=['#b04c04', '#e88414'], cap='#d4a434', label=('#f2d9a8', '#3a1c08', '#a4540c', 'JALOVIINA', '*  *  *', .45, 1.7)),
    'carillo': dict(shape='tall', liquid=['#a40614', '#e01c2c'], cap='#e8e4de', label=('#1c2f7a', '#ffffff', '#d8202c', 'CARILLO', 'BITTER  ·  21 %', .4, 1.85)),
    'bols': dict(shape='curacao', liquid=['#0636b0', '#1470e8'], cap='#c8ccd4', label=('#f2f4f8', '#0a2a80', '#e0701c', 'BOLS', 'BLUE', .25, 1.0)),
    'cranberry': dict(shape='slim', liquid=['#70041c', '#b80a30'], cap='#a80c28', label=('#fbf6f2', '#8a0826', '#d8143c', 'CRANBERRY', 'JUICE', .4, 1.7)),
    'tonic': dict(shape='small', liquid=['#e2f2ff', '#f6fbff'], cap='#f2c400', label=('#ffd21c', '#141418', '#ffffff', 'TONIC', 'WATER', .3, 1.2)),
    'syrup': dict(shape='syrup', liquid=['#c0042c', '#f41c4c'], cap='#e01870', label=('#2a0a18', '#ffd8e4', '#ff3c78', 'GRENADINE', 'SYRUP', .65, 1.55)),
    'bottle': dict(shape='tall', liquid=['#8a93a3', '#b4bcc8'], cap='#8a8f98', label=('#2a2c34', '#f0f2f6', '#8a93a3', '?', '', .6, 1.8)),
    'apple': dict(carton=('#2f8a2a', '#ffffff', '#b8e060', 'APPLE', 'apple')),
    'orange': dict(carton=('#f07c0c', '#ffffff', '#ffd23c', 'ORANGE', ORANGE)),
    'pineapple': dict(carton=('#1f7a50', '#ffe44a', '#ffc814', 'PINEAPPLE', 'pineapple')),
    'coke': dict(can=True),
    'limejuice': dict(squeeze=True),
}


def font(name, px):
    return ImageFont.truetype(FONTS + name, px)


def fitted(draw, text, name, px, width):
    while px > 12 and draw.textlength(text, font=font(name, px)) > width:
        px -= 4
    return font(name, px)


def label_art(w, h, paper, ink, accent, title, small, serif=True):
    im = Image.new('RGBA', (w, h), paper)
    d = ImageDraw.Draw(im)
    d.rectangle([0, h * .045, w, h * .09], fill=accent)
    d.rectangle([0, h * .91, w, h * .955], fill=accent)
    face = 'Georgia Bold.ttf' if serif else 'Arial Black.ttf'
    d.text((w / 2, h * .46), title, font=fitted(d, title, face, int(h * .34), w * .86), fill=ink, anchor='mm')
    d.ellipse([w / 2 - h * .05, h * .18, w / 2 + h * .05, h * .28], fill=accent)
    if small:
        d.text((w / 2, h * .72), small, font=fitted(d, small, 'Arial Bold.ttf', int(h * .11), w * .8), fill=ink, anchor='mm')
    return im


def printed(name, image, rough=.35, glow=.32, metal=0):
    """A material showing a PIL image through the UVs."""
    flat = np.asarray(image.convert('RGBA').transpose(Image.FLIP_TOP_BOTTOM), np.float32) / 255
    im = bpy.data.images.new(name, image.width, image.height)
    im.pixels.foreach_set(flat.ravel())
    im.pack()
    m, nodes, links, p = material(name)
    tex = nodes.new('ShaderNodeTexImage')
    tex.image, tex.extension = im, 'EXTEND'
    links.new(tex.outputs[0], p.inputs['Base Color'])
    links.new(tex.outputs[0], p.inputs['Emission Color'])
    p.inputs['Emission Strength'].default_value = glow
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    return m


def quad(bm, uv, points, uvs):
    f = bm.faces.new([bm.verts.new(p) for p in points])
    for loop, at in zip(f.loops, uvs):
        loop[uv].uv = at
    return f


def band(radius, z0, z1, mat, half_angle, steps=96):
    """A label wrapped round the front (towards -y)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new()
    for i in range(steps):
        u0, u1 = i / steps, (i + 1) / steps
        a0, a1 = (-math.pi / 2 + (2 * u - 1) * half_angle for u in (u0, u1))
        p0, p1 = (radius * math.cos(a0), radius * math.sin(a0)), (radius * math.cos(a1), radius * math.sin(a1))
        quad(bm, uv, [(*p0, z0), (*p1, z0), (*p1, z1), (*p0, z1)], [(u0, 0), (u1, 0), (u1, 1), (u0, 1)])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    add('label', bm, mat)


def cap(radius, z, height, color, rough=.3):
    mat = solid('cap', linear(color), rough)
    mat.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = .5
    lathe('cap', [(0, z), (radius, z), (radius + .012, z + .03), (radius + .012, z + height - .04), (radius - .03, z + height), (0, z + height)], mat)


def glass_bottle(d):
    shape = rounded(SHAPES[d['shape']])
    lip_r, lip_z = shape[-1]
    wall = .05
    inner = [(max(r - wall, .05), max(z, .16)) for r, z in shape]
    lathe('glass', [(0, .07), (shape[0][0] * .7, .05), (shape[0][0] - .06, 0)] + shape
          + [(lip_r + .025, lip_z + .02), (lip_r - wall, lip_z + .03)] + inner[::-1] + [(0, .18)], glass_like('glass'))
    # Filled up into the neck, a little air under the cap.
    top = lip_z - .32
    r_top = float(np.interp(top, [p[1] for p in inner], [p[0] for p in inner]))
    wet = [(0, .155)] + [(r + .006, z) for r, z in inner if z < top] + [(r_top + .006, top), (0, top)]
    lathe('liquid', wet, liquid_material(d['liquid'], .12, .16, top))
    cap(lip_r + .035, lip_z - .04, .30, d['cap'])
    paper, ink, accent, title, small, z0, z1 = d['label']
    radius = max(float(np.interp(z, [p[1] for p in shape], [p[0] for p in shape])) for z in np.linspace(z0, z1, 12)) + .008
    half = math.radians(78)
    art = label_art(int(900 * 2 * half * radius / (z1 - z0)), 900, paper, ink, accent, title, small, serif=d['shape'] != 'small')
    band(radius, z0, z1, printed('label', art), half)
    return lip_z + .3, top * .5, top


def fruit_art(w, h, paper, ink, accent, title):
    im = Image.new('RGBA', (w, h), paper)
    d = ImageDraw.Draw(im)
    d.pieslice([-w * .5, h * .60, w * 1.5, h * 1.5], 180, 360, fill=accent)
    d.text((w / 2, h * .17), title, font=fitted(d, title, 'Arial Black.ttf', int(h * .17), w * .88), fill=ink, anchor='mm')
    d.text((w / 2, h * .29), 'JUICE  ·  100 %', font=fitted(d, 'JUICE  ·  100 %', 'Arial Bold.ttf', int(h * .06), w * .8), fill=ink, anchor='mm')
    return im


def ball(location, radius, scale, mat, facets=False):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3 if facets else 5, radius=radius)
    ob = add('fruit', bm, mat, 1 if facets else 180)
    ob.location, ob.scale = location, scale


def leaf(base, tip, width, mat):
    bm = bmesh.new()
    (x0, y0, z0), (x1, y1, z1) = base, tip
    mx, mz = (x0 + x1) / 2, (z0 + z1) / 2
    bm.faces.new([bm.verts.new(p) for p in [(x0, y0, z0), (mx + width, y0 - .03, mz), (x1, y1, z1), (mx - width, y0 - .03, mz)]])
    add('leaf', bm, mat)


def apple(x, y):
    red = solid('apple', (.55, .012, .02, 1), .18, .1)
    ball((x, y, .86), .46, (1.05, .9, .95), red)
    tube([(x, y - .05, 1.24), (x + .03, y - .08, 1.40), (x + .09, y - .1, 1.50)], .025, solid('stem', (.09, .04, .01, 1)))
    leaf((x + .04, y - .12, 1.38), (x + .45, y - .14, 1.56), .11, solid('leaf', (.07, .40, .03, 1), .35))


def pineapple(x, y):
    ball((x, y, .80), .46, (.85, .7, 1.12), solid('pineapple', (.85, .42, .01, 1), .35, .1), facets=True)
    green = solid('crown', (.05, .30, .04, 1), .4)
    for dx, dz, w in [(-.36, .40, .07), (-.18, .58, .08), (0, .68, .09), (.19, .55, .08), (.37, .38, .07)]:
        leaf((x + dx * .2, y - .1, 1.24), (x + dx, y - .14, 1.24 + dz), w, green)


def carton(d):
    paper, ink, accent, title, fruit = d['carton']
    x, y, h, ridge = .72, .55, 2.75, 3.3
    front = printed('front', fruit_art(720, int(720 * h / (2 * x)), paper, ink, accent, title), .4, .28)
    plain = solid('paper', linear(paper), .4)
    white = solid('spout', (.9, .9, .9, 1), .3)

    def part(name, mat, faces):
        bm = bmesh.new()
        uv = bm.loops.layers.uv.new()
        for points in faces:
            quad(bm, uv, points, [(0, 0), (1, 0), (1, 1), (0, 1)][:len(points)])
        add(name, bm, mat, 20)

    part('front', front, [[(-x, -y, 0), (x, -y, 0), (x, -y, h), (-x, -y, h)]])
    part('sides', plain, [
        [(x, -y, 0), (x, y, 0), (x, y, h), (x, -y, h)], [(-x, y, 0), (-x, -y, 0), (-x, -y, h), (-x, y, h)],
        [(x, y, 0), (-x, y, 0), (-x, y, h), (x, y, h)],
        [(-x, -y, h), (x, -y, h), (x, 0, ridge), (-x, 0, ridge)], [(x, y, h), (-x, y, h), (-x, 0, ridge), (x, 0, ridge)],
        [(x, -y, h), (x, y, h), (x, 0, ridge)], [(-x, y, h), (-x, -y, h), (-x, 0, ridge)],
        [(-x, 0, ridge), (x, 0, ridge), (x, 0, ridge + .14), (-x, 0, ridge + .14)],
    ])
    slope = math.atan2(ridge - h, y)
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=.2, depth=.14, location=(.22, -y * .5 - .04, (h + ridge) / 2 + .08),
                                        rotation=(slope, 0, 0))
    bpy.context.object.data.materials.append(white)
    if fruit == 'apple':
        apple(.05, -y - .3)
    elif fruit == 'pineapple':
        pineapple(.05, -y - .3)
    else:
        citrus(*fruit, .50, (.06, -y - .12, .92), Euler((math.radians(86), math.radians(8), math.radians(14))))
    return ridge + .14, h * .5, h


def can():
    r, h = .80, 2.75
    metal = solid('metal', (.75, .76, .80, 1), .25)
    metal.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 1
    lathe('ends', [(0, .1), (r * .7, .06), (r * .82, 0), (r, .18), (r, h - .18), (r * .82, h), (r * .76, h - .06), (0, h - .06)], metal)
    half = math.pi
    art = label_art(int(900 * 2 * half * r / (h - .36)), 900, '#c8081c', '#ffffff', '#f4f4f6', '', '', serif=False)
    d = ImageDraw.Draw(art)
    d.text((art.width / 2, 430), 'COLA', font=font('Georgia Bold Italic.ttf', 250), fill='#ffffff', anchor='mm')
    d.text((art.width / 2, 640), 'ORIGINAL TASTE', font=font('Arial Bold.ttf', 70), fill='#ffffff', anchor='mm')
    band(r + .006, .18, h - .18, printed('label', art, .25, .25, .3), half, 160)
    return h, h * .5, h


def squeeze():
    """The lime-shaped plastic squeeze bottle."""
    shape = [(0, 0), (.45, .02), (.78, .25), (.92, .8), (.86, 1.35), (.62, 1.85), (.34, 2.2), (.24, 2.35), (.24, 2.55), (0, 2.55)]
    lathe('body', rounded(shape), solid('plastic', (.09, .42, .02, 1), .28, .15))
    cap(.28, 2.50, .36, '#1c7a12', .4)
    half = math.radians(62)
    art = label_art(int(700 * 2 * half * .93 / .85), 700, '#ffe63c', '#14601a', '#4aa81c', 'LIME', 'JUICE', serif=False)
    band(.93, .42, 1.27, printed('label', art), half)
    citrus(*LIME, .42, (.62, -.95, .42), Euler((math.radians(84), math.radians(10), math.radians(24))))
    return 2.86, 1.2, 2.0


def scene(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    d = BOTTLES[name]
    size = can() if d.get('can') else squeeze() if d.get('squeeze') else carton(d) if d.get('carton') else glass_bottle(d)
    studio(*size)


if __name__ == '__main__':
    out = os.path.abspath(sys.argv[1])
    os.makedirs(out, exist_ok=True)
    for name in sys.argv[2:] or BOTTLES:
        scene(name)
        bpy.context.scene.render.filepath = os.path.join(out, name + '.png')
        bpy.ops.render.render(write_still=True)
        finish(os.path.join(out, name + '.png'), os.path.join(DEST, name + '.webp'), 1.02, thumbs=False)
        print('rendered', name, flush=True)
