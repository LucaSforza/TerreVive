# Terre Vive - key art of the home page (Blender 5.x): the archipelago at
# golden hour, with the game's own islands and figures. Run inside Blender
# with globals ROOT = repository root and ART = output folder; writes
# home-wide.png and home-tall.png, converted to webp for src/assets/home.
import bpy, math, os, random
from mathutils import Vector as V

SCENE = 'TerreVive_Home'
sc = bpy.data.scenes.new(SCENE)
bpy.context.window.scene = sc

def lin(h):
    c = [int(h[i:i+2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

with bpy.data.libraries.load(os.path.join(ROOT, 'assets/blender/isles_kit.blend')) as (src, dst):
    dst.objects = list(src.objects)
kit = {o.name.split('.')[0]: o for o in dst.objects}
units = {}
for part in ('acqua', 'deserto', 'fuoco', 'natura', 'neutra', 'pozzi'):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, f'src/assets/models/units_{part}.glb'))
    for o in set(bpy.data.objects) - before:
        if o.parent is None: units[o.name.split('.')[0]] = o
        o.hide_render = True

def copy_tree(src, parent=None):
    o = src.copy(); o.hide_render = False; sc.collection.objects.link(o)
    if parent: o.parent = parent
    for c in src.children: copy_tree(c, o)
    return o

def at(col, row): return V((math.sqrt(3) * (col + .5 * (row % 2)), 1.5 * row, 0))
def put(name, p, size=1, turn=0):
    o = kit[name].copy(); sc.collection.objects.link(o); o.location = p; o.scale = (size,) * 3; o.rotation_euler = (0, 0, turn); return o
def land(kind, col, row, v='A', unit=None, turn=0, size=1.0, accent='#f0bd45'):
    r = random.Random(col * 31 + row); p = at(col, row)
    put(f'Land_{kind}_{v}', p, 1, r.randrange(6) * math.pi / 3)
    if unit:
        u = copy_tree(units[unit]); u.location = p + V((0, 0, TOP)); u.rotation_mode = 'XYZ'; u.rotation_euler = (0, 0, turn); u.scale = (size,) * 3
        for c in u.children_recursive:
            if c.type != 'MESH': continue
            if any(s.material and s.material.name.startswith('OwnerAccent') for s in c.material_slots):
                c.data = c.data.copy()
                for i, m in enumerate(c.data.materials):
                    if m and m.name.startswith('OwnerAccent'): c.data.materials[i] = ACC[accent]

ACC = {}
for h in ('#f0bd45', '#8f63d6'):
    m = bpy.data.materials.new('HomeAccent'); m.use_nodes = True; b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value = (*lin(h), 1); b.inputs['Roughness'].default_value = .7; ACC[h] = m
TOP = .46
P = '#8f63d6'
back = math.pi  # figures look towards +Y; the camera is on the -Y side
# Heroes in front, rivals behind, wells on the sides.
land('natura', 0, 0, 'A', 'v-cervo', back - .35, 1.25)
land('neutra', 1, 0, 'A', 'n-cartografa', back + .15, 1.3)
land('acqua', 2, 0, 'A', 'a-rana', back + .3, 1.3)
land('neutra', 0, 1, 'B', 'n-cavaliere', back - .2, 1.25)
land('fuoco', 1, 1, 'A', 'f-draghetto', back + .1, 1.45)
land('deserto', 3, 1, 'A', 'd-sfinge', back + .45, 1.25)
land('natura', -1, 2, 'B', 'v-ape', back - .4, 1.3)
land('neutra', 1, 2, 'B'); land('acqua', 2, 2, 'B', 'a-serpente', back + .2, 1.35, P)
land('fuoco', 1, 3, 'B', 'f-fenice', back, 1.5, P); land('deserto', 3, 3, 'B', 'd-verme', back + .3, 1.35, P)
land('natura', 0, 4, 'A'); land('neutra', 2, 4, 'A', 'n-ariete', back + .1, 1.25, P)
for c, r in ((-1, 0), (4, 2)):
    for n in ('Well_Base', 'Well_Crystal'): put(n, at(c, r))
g = at(1, 5) + V((.87, .6, 0))
for n in ('God_Isle', 'God_B'): put(n, g, 1.25)
r = random.Random(5)
for i, (x, y, s) in enumerate(((-9, 12, 1.1), (10.5, 9, 1.6), (-15, 24, 2.4), (15, 19, 2.6), (-3, 30, 1.6), (-6.5, 5, .7), (-24, 40, 3.4), (25, 34, 4), (9.4, 3.4, .7), (-4.6, 1.2, .6))): put(f'SeaRock_{i % 3}', (x, y, 0), s, r.uniform(0, 6))
for i, (x, y) in enumerate(((-9, 20), (17, 13), (-4.5, 10), (12.5, 24), (-14, 33))): put(('Land_natura_A', 'Land_neutra_A', 'Land_deserto_B')[i % 3], (x, y, 0), 1.5, i)

def mesh(name, verts, faces, cols, glow, rough=.35):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    for i, c in enumerate(cols): a.data[i].color = (*c, 1)
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); v = nt.nodes.new('ShaderNodeVertexColor'); v.layer_name = 'Col'
    nt.links.new(v.outputs['Color'], b.inputs['Emission Color' if glow else 'Base Color'])
    if glow: b.inputs['Emission Strength'].default_value = 1; b.inputs['Base Color'].default_value = (0, 0, 0, 1); b.inputs['Roughness'].default_value = 1
    else: b.inputs['Roughness'].default_value = rough
    me.materials.append(m); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o
def mix(a, b, t): t = min(1, max(0, t)); return tuple(x + (y - x) * t for x, y in zip(a, b))
# Faceted sea, deep in front and light near the horizon.
NX, NY = 120, 110; q = random.Random(2); vs, cs = [], []
for j in range(NY):
    for i in range(NX):
        y = -14 + 84 * (j / (NY - 1)) ** 1.5; x = (i / (NX - 1) - .5) * (44 + 2.4 * (y + 14)) + 2.5
        vs.append((x + q.uniform(-.15, .15), y + q.uniform(-.12, .12), q.uniform(-.05, .05)))
        c = mix(lin('#0f5f72'), lin('#2f9c9c'), (y + 10) / 16); c = mix(c, lin('#f0b98a'), (y - 14) / 50); cs.append(mix(c, (1, 1, 1), q.uniform(0, .05)))
mesh('HomeSea', vs, [(j * NX + i, j * NX + i + 1, (j + 1) * NX + i + 1, (j + 1) * NX + i) for j in range(NY - 1) for i in range(NX - 1)], cs, False)
SKY = [(-3, '#ffd9a0'), (3, '#ffc98a'), (10, '#f3a27c'), (20, '#8a86a8'), (36, '#2f5f7c'), (70, '#153a50')]
mesh('HomeSky', [(x, 72, z) for z, _ in SKY for x in (-130, 130)], [(2*i, 2*i+1, 2*i+3, 2*i+2) for i in range(len(SKY) - 1)], [lin(h) for _, h in SKY for _ in (0, 1)], True)
def disc(x, y, z, rx, rz, col):
    n = 40; return mesh('HomeDisc', [(x + math.cos(i * math.tau / n) * rx, y, z + math.sin(i * math.tau / n) * rz) for i in range(n)], [tuple(range(n))], [lin(col)] * n, True)
SUN = disc(18.6, 71, 9.5, 4.6, 4.6, '#fff0c4')
for i in range(22): x = r.uniform(-60, 65); z = r.uniform(7, 27); w = r.uniform(3, 8); disc(x, 70 - i * .05, z, w, w * .13, '#ffe2bd' if z < 16 else '#d9b7b0')

def light(kind, e, col, rot, **kw):
    l = bpy.data.lights.new('Home' + kind, kind); l.energy = e; l.color = lin(col)
    for k, v in kw.items(): setattr(l, k, v)
    o = bpy.data.objects.new('Home' + kind, l); sc.collection.objects.link(o); o.rotation_euler = rot
light('SUN', 3.9, '#ffd9a0', (math.radians(52), 0, math.radians(38)), angle=.06)
w = bpy.data.worlds.new('HomeWorld'); w.use_nodes = True; bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (*lin('#9fb6d6'), 1); bg.inputs[1].default_value = .7; sc.world = w
try: sc.render.engine = 'BLENDER_EEVEE'
except TypeError: sc.render.engine = 'BLENDER_EEVEE_NEXT'
sc.view_settings.view_transform = 'Standard'; sc.render.image_settings.file_format = 'PNG'; sc.render.resolution_percentage = 100

def shot(name, size, lens, pos, aim, shift=(0, 0)):
    cam = bpy.data.cameras.new(name); cam.lens = lens; cam.sensor_fit = 'HORIZONTAL'; cam.shift_x, cam.shift_y = shift
    o = bpy.data.objects.new(name, cam); sc.collection.objects.link(o); o.location = pos; o.rotation_euler = (V(aim) - V(pos)).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = o; sc.render.resolution_x, sc.render.resolution_y = size; sc.render.filepath = os.path.join(ART, name + '.png'); bpy.ops.render.render(write_still=True)
# Wide: the action sits right of centre, open sea on the left for the title.
shot('home-wide', (2240, 1260), 34, (-.45, -12.9, 4.5), (-.45, 3, 2.55))
# On phones the title covers the sky: the sun sets on the horizon instead.
SUN.location.z = -8.6
shot('home-tall', (1080, 1300), 42, (2, -9.8, 5), (2, 3, 2.35))
