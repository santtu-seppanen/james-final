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
from render_drinks import GRAPEFRUIT, LEMON, LIME, ORANGE, add, citrus, finish, glass_like, lathe, linear, liquid_material, material, rounded, solid, studio, tube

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
    'cola': [(.52, 0), (.62, .12), (.64, .55), (.50, 1.15), (.58, 1.75), (.56, 2.05), (.34, 2.55), (.21, 2.85), (.20, 3.35)],
    'syrup': [(.60, 0), (.66, .1), (.62, .5), (.66, 1.6), (.62, 1.95), (.30, 2.3), (.19, 2.45), (.18, 3.0)],
}

def liqueur(shape, liquid, cap, colours, title, small='', cloud=.12):
    z0, z1 = {'cola': (1.55, 2.08), 'curacao': (.25, 1.05), 'syrup': (.65, 1.55), 'flask': (.45, 1.7), 'slim': (.4, 1.75), 'square': (.4, 1.85)}.get(shape, (.45, 1.9))
    return dict(shape=shape, liquid=liquid, cap=cap, cloud=cloud, label=(*colours, title, small, z0, z1))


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
    'tonic': dict(shape='small', liquid=['#e2f2ff', '#f6fbff'], cap='#f2c400', label=('#ffd21c', '#141418', '#ffffff', 'TONIC', 'WATER', .3, 1.2)),
    'syrup': liqueur('syrup', ['#e8c068', '#f6dc9c'], '#e8e4de', ('#fbf6ea', '#6a4410', '#c8901c'), 'SUGAR\nSYRUP'),
    'grenadine': liqueur('syrup', ['#c0042c', '#f41c4c'], '#e01870', ('#2a0a18', '#ffd8e4', '#ff3c78'), 'GRENADINE', 'SYRUP'),
    'bottle': dict(shape='tall', liquid=['#8a93a3', '#b4bcc8'], cap='#8a8f98', label=('#2a2c34', '#f0f2f6', '#8a93a3', '?', '', .6, 1.8)),
    # Juices come in cartons, so nobody takes one for a spirit.
    'applejuice': dict(carton=('#2f8a2a', '#ffffff', '#b8e060', 'APPLE', 'apple')),
    'orangejuice': dict(carton=('#f07c0c', '#ffffff', '#ffd23c', 'ORANGE', ORANGE)),
    'pineapplejuice': dict(carton=('#1f7a50', '#ffe44a', '#ffc814', 'PINEAPPLE', 'pineapple')),
    'cranberry': dict(carton=('#a00c30', '#ffffff', '#f04a68', 'CRANBERRY', 'cranberry')),
    'lemonjuice': dict(carton=('#f4c414', '#4a3204', '#fff08a', 'LEMON', LEMON)),
    'grapefruitjuice': dict(carton=('#ee5a5c', '#ffffff', '#ffb0a0', 'GRAPEFRUIT', GRAPEFRUIT)),
    # liqueurs, wines and the other spirits
    'cognac': liqueur('flask', ['#7a2804', '#b85a10'], '#c89a30', ('#f6ecd4', '#3a1c08', '#a07820'), 'COGNAC', 'V.S.O.P'),
    'cachaca': liqueur('tall', ['#e4eccc', '#f4f8e4'], '#1f7a3a', ('#ffe23c', '#14501e', '#1f8a3a'), 'CACHAÇA'),
    'pisco': liqueur('slim', ['#e8ecd8', '#f6f8ec'], '#b8482a', ('#f4ead8', '#8a2a14', '#c8642a'), 'PISCO'),
    'mezcal': liqueur('square', ['#e8e4c8', '#f6f4e4'], '#6a4a24', ('#d8c4a0', '#241608', '#8a3a14'), 'MEZCAL', 'ARTESANAL'),
    'aguardiente': liqueur('tall', ['#e2f0f8', '#f4faff'], '#d01c28', ('#fdfcf8', '#1a2a6a', '#e0b020'), 'AGUAR-\nDIENTE'),
    'calvados': liqueur('flask', ['#a85008', '#e08a1c'], '#2a4a20', ('#eee6c8', '#24401c', '#a8301c'), 'CALVADOS'),
    'coffeeliqueur': liqueur('flask', ['#1c0a02', '#4a1e06'], '#e0b020', ('#e8c070', '#2a1004', '#a01c10'), 'COFFEE', 'LIQUEUR'),
    'cremedecassis': liqueur('slim', ['#2a0428', '#6a0c48'], '#1c1420', ('#f0e4f0', '#4a0a40', '#8a1c6a'), 'CRÈME DE\nCASSIS'),
    'cremedemure': liqueur('slim', ['#14041c', '#44103c'], '#6a1c58', ('#e8dcec', '#32083a', '#6a1c78'), 'CRÈME DE\nMÛRE'),
    'cremedecacao': liqueur('tall', ['#3a1a06', '#8a4a18'], '#4a2410', ('#f0e0c4', '#4a2008', '#a86a24'), 'CRÈME DE\nCACAO'),
    'cremedementhe': liqueur('tall', ['#04702c', '#14b04a'], '#0a4a20', ('#eefaf0', '#08501e', '#14a048'), 'CRÈME DE\nMENTHE'),
    'cremedeviolette': liqueur('slim', ['#2a1478', '#6a44c8'], '#c8c0e0', ('#f4f0fc', '#32186a', '#7a54c0'), 'CRÈME DE\nVIOLETTE'),
    'triplesec': liqueur('square', ['#e4f0f4', '#f6fcff'], '#e8740c', ('#fdf6ec', '#c85a04', '#1a4a8a'), 'TRIPLE\nSEC'),
    'bluecuracao': liqueur('curacao', ['#0450b8', '#10a8e8'], '#0a2a80', ('#fdfcf8', '#08307a', '#f08a14'), 'BLUE\nCURAÇAO'),
    'lilletblanc': liqueur('slim', ['#d8a830', '#f4d470'], '#e8e0c8', ('#fbf8ee', '#1c2a5a', '#b89030'), 'LILLET', 'BLANC'),
    'amaretto': liqueur('square', ['#8a2804', '#c85a0c'], '#14100c', ('#f2e2c0', '#4a1404', '#a02014'), 'AMARETTO'),
    'galliano': liqueur('slim', ['#e0a800', '#ffd820'], '#b81828', ('#fff6d8', '#8a1018', '#d0a010'), 'GALLIANO', 'VANILLA'),
    'maraschino': liqueur('tall', ['#e8eef0', '#fafcfc'], '#c01c2c', ('#f4e4c8', '#8a0a18', '#1f6a3a'), 'MARA-\nSCHINO'),
    'peachschnapps': liqueur('tall', ['#f8c8a0', '#fde4cc'], '#f0704c', ('#ffe8dc', '#a83a1c', '#f08050'), 'PEACH', 'SCHNAPPS'),
    'cherryliqueur': liqueur('flask', ['#4a0208', '#9a0a18'], '#14100c', ('#f4ead8', '#6a0410', '#b01424'), 'CHERRY', 'LIQUEUR'),
    'raspberryliqueur': liqueur('flask', ['#6a0430', '#c01458'], '#c8a040', ('#fce8f0', '#7a0838', '#d02a6a'), 'RASPBERRY', 'LIQUEUR'),
    'benedictine': liqueur('curacao', ['#9a4804', '#e09018'], '#8a1420', ('#f0dcb0', '#3a1404', '#8a1420'), 'BÉNÉ-\nDICTINE'),
    'fernet': liqueur('tall', ['#140802', '#381a06'], '#c01c28', ('#f2e8d0', '#1a1208', '#b01c24'), 'FERNET'),
    'amaro': liqueur('square', ['#2a0c02', '#6a2806'], '#1f4a2a', ('#e8d8b0', '#14301a', '#a8481c'), 'AMARO'),
    'aperol': liqueur('tall', ['#e83800', '#ff7410'], '#e8e0d0', ('#fff4e8', '#0a2a6a', '#f06010'), 'APEROL', 'APERITIVO'),
    'campari': liqueur('square', ['#a40008', '#e0101c'], '#e8e4de', ('#f8f4ec', '#14100c', '#c80a14'), 'CAMPARI', 'BITTER'),
    'chartreuse': liqueur('flask', ['#6a9a04', '#b8d818'], '#2a5a14', ('#f2f0c0', '#1c3a08', '#5a8a10'), 'CHAR-\nTREUSE', 'VERTE'),
    'absinthe': liqueur('slim', ['#3a8a10', '#9ad830'], '#14100c', ('#181c14', '#c8f060', '#6ab020'), 'ABSINTHE'),
    'drambuie': liqueur('flask', ['#8a3a02', '#d88010'], '#b01c24', ('#1c1a18', '#f0d890', '#b01c24'), 'DRAMBUIE'),
    'sweetvermouth': liqueur('slim', ['#4a0a04', '#9a2410'], '#a80c28', ('#f4e8d0', '#6a0a10', '#c09020'), 'VERMOUTH', 'ROSSO'),
    'dryvermouth': liqueur('slim', ['#d8d078', '#f0ecb0'], '#2a5a34', ('#fbfaf0', '#24482c', '#8a9a30'), 'VERMOUTH', 'EXTRA DRY'),
    'portwine': liqueur('tall', ['#1c0208', '#5a0618'], '#c89a30', ('#efe4cc', '#4a0414', '#a07820'), 'PORT', 'RUBY'),
    'apricotbrandy': liqueur('flask', ['#c85a04', '#f89c20'], '#2a5a20', ('#fff0d4', '#8a3404', '#e07010'), 'APRICOT', 'BRANDY'),
    'coconutrum': liqueur('square', ['#e8eef4', '#fbfdff'], '#e8e4de', ('#fdfdfd', '#4a2c14', '#14a0c0'), 'COCONUT', 'RUM'),
    'baileys': liqueur('flask', ['#b08058', '#d8b490'], '#2a1408', ('#f4ead4', '#3a1c0c', '#8a6a2a'), 'IRISH\nCREAM', cloud=.95),
    'salmiakki': liqueur('square', ['#08080a', '#18161c'], '#d8dade', ('#e8e8ec', '#0c0c10', '#6a6a78'), 'SALMIAKKI', cloud=.8),
    'orgeat': liqueur('syrup', ['#e0d0a8', '#f6ecd0'], '#8a5a24', ('#8a5a2a', '#fff6e0', '#e8c878'), 'ORGEAT', 'ALMOND', cloud=.95),
    'falernum': liqueur('syrup', ['#c8b860', '#eee0a0'], '#1f7a50', ('#e8f4e8', '#14503a', '#e0901c'), 'FALERNUM'),
    'raspberrysyrup': liqueur('syrup', ['#a80438', '#e81c60'], '#2a7a2a', ('#fdf0f4', '#8a0430', '#e0286a'), 'RASPBERRY', 'SYRUP'),
    'elderflowercordial': liqueur('slim', ['#d8d468', '#f4f0a8'], '#f4f4ee', ('#f6faee', '#2a5a2a', '#90b040'), 'ELDER-\nFLOWER', 'CORDIAL'),
    'coke': liqueur('cola', ['#1c0701', '#4a1604'], '#d0101c', ('#c8081c', '#ffffff', '#f4f4f6'), 'COLA', 'ORIGINAL TASTE'),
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
    lines = title.split('\n')
    longest = max(lines, key=lambda line: d.textlength(line, font=font(face, 100)))
    size = fitted(d, longest, face, int(h * (.34 if len(lines) == 1 else .2)), w * .84)
    for i, line in enumerate(lines):
        d.text((w / 2, h * (.47 + .2 * (i - (len(lines) - 1) / 2))), line, font=size, fill=ink, anchor='mm')
    d.ellipse([w / 2 - h * .05, h * .18, w / 2 + h * .05, h * .28], fill=accent)
    if small:
        d.text((w / 2, h * .76), small, font=fitted(d, small, 'Arial Bold.ttf', int(h * .11), w * .8), fill=ink, anchor='mm')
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
    lathe('liquid', wet, liquid_material(d['liquid'], d.get('cloud', .12), .16, top))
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


def cranberries(x, y):
    red = solid('berry', (.50, .004, .03, 1), .16, .1)
    for dx, dz, r, front in [(-.25, .68, .25, 0), (.22, .66, .24, .02), (0, .92, .24, .1), (0, .60, .23, -.14)]:
        ball((x + dx, y - front, dz), r, (1, 1, 1), red)
    green = solid('leaf', (.07, .40, .03, 1), .35)
    leaf((x + .05, y - .15, 1.12), (x + .5, y - .18, 1.34), .12, green)
    leaf((x - .05, y - .15, 1.12), (x - .42, y - .18, 1.38), .11, green)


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
    elif fruit == 'cranberry':
        cranberries(.02, -y - .3)
    elif fruit == 'pineapple':
        pineapple(.05, -y - .3)
    else:
        citrus(*fruit, .50, (.06, -y - .12, .92), Euler((math.radians(86), math.radians(8), math.radians(14))))
    return ridge + .14, h * .5, h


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
    size = squeeze() if d.get('squeeze') else carton(d) if d.get('carton') else glass_bottle(d)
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
