# Terre Vive - figures and placeholder card art of the 0.4.0 cards (Blender 5.x).
# Run inside Blender with globals ROOT = repository root and, for the art,
# ART = output folder and IDS = card ids to render. Needs isles_kit.blend.
# Figures follow docs/CHARACTER_ART.md: 1 unit = hex radius, feet at z 0,
# facing +Y; one mesh per colour, OwnerAccent recoloured by the game.
#   npx @gltf-transform/cli quantize units_pozzi.glb units_pozzi.glb
import bpy, bmesh, math, os, random
from mathutils import Vector as V, Matrix as M, Euler

SCENE = 'TerreVive_Pozzi'
old = bpy.data.scenes.get(SCENE)
if old:
    for o in list(old.collection.all_objects): bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.scenes.remove(old)
sc = bpy.data.scenes.new(SCENE)

def lin(h):
    c = [int(h[i:i+2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]

def material(name):
    """'#rrggbb' matte, 'Glow#rrggbb' luminous, 'OwnerAccent', 'EyeShine'."""
    key = 'Pz_' + name if name.startswith('#') else name.replace('#', '_')
    mat = bpy.data.materials.get(key) or bpy.data.materials.new(key)
    hexa = '#f0bd45' if name == 'OwnerAccent' else '#ffffff' if name == 'EyeShine' else name[-7:]
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (*lin(hexa), 1)
    bsdf.inputs['Roughness'].default_value = 0.85
    if name.startswith('Glow') or name == 'EyeShine':
        bsdf.inputs['Emission Color'].default_value = (*lin(hexa), 1)
        bsdf.inputs['Emission Strength'].default_value = 1.2
    return mat

class Fig:
    def __init__(s, name):
        s.name, s.parts, s.pivots = name, {}, {'Body': V((0, 0, 0))}
    def bm(s, part, col):
        return s.parts.setdefault((part, col), bmesh.new())
    def ball(s, col, at, r, part='Body', rot=(0, 0, 0), seg=10, rings=7):
        r = (r, r, r) if isinstance(r, (int, float)) else r
        m = M.Translation(V(at)) @ Euler(rot).to_matrix().to_4x4() @ M.Diagonal((*r, 1))
        bmesh.ops.create_uvsphere(s.bm(part, col), u_segments=seg, v_segments=rings, radius=1, matrix=m)
    def limb(s, col, a, b, r1, r2, part='Body', seg=10):
        a, b = V(a), V(b); d = b - a
        m = M.Translation((a + b) / 2) @ V((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
        bmesh.ops.create_cone(s.bm(part, col), cap_ends=True, segments=seg, radius1=r1, radius2=max(r2, .002), depth=d.length, matrix=m)
    def path(s, col, pts, r1, r2, part='Body', seg=8):
        n = len(pts) - 1
        for i in range(n):
            a, b = r1 + (r2 - r1) * i / n, r1 + (r2 - r1) * (i + 1) / n
            s.limb(col, pts[i], pts[i + 1], a, b, part, seg)
            if i: s.ball(col, pts[i], a, part, seg=seg, rings=5)
    def box(s, col, at, size, part='Body', rot=(0, 0, 0)):
        m = M.Translation(V(at)) @ Euler(rot).to_matrix().to_4x4() @ M.Diagonal((*size, 1))
        bmesh.ops.create_cube(s.bm(part, col), size=1, matrix=m)
    def ring(s, col, at, r, thick, part='Body', rot=(0, 0, 0), seg=14, arc=1.0, taper=1.0, rise=0.0):
        m = M.Translation(V(at)) @ Euler(rot).to_matrix().to_4x4(); n = int(seg * arc)
        pts = [m @ V((math.cos(math.tau * i / seg) * r * (1 - .25 * rise * i / seg), math.sin(math.tau * i / seg) * r * (1 - .25 * rise * i / seg), rise * i / seg)) for i in range(n + 1)]
        for i in range(n): s.limb(col, pts[i], pts[i + 1], thick * (1 + (taper - 1) * i / n), thick * (1 + (taper - 1) * (i + 1) / n), part, 7)
    def eyes(s, y, z, dx, r, x=0):
        for k in (-1, 1):
            s.ball('#1d1a22', (x + k * dx, y, z), (r, r * .6, r * 1.15), seg=8, rings=6)
            s.ball('EyeShine', (x + k * dx + r * .3, y + r * .5, z + r * .45), r * .33, seg=6, rings=4)
    def human(s, skin, coat, trousers, boots, wide=1.0):
        for k in (-1, 1):
            s.ball(boots, (k * .1 * wide, .03, .055), (.075, .11, .06)); s.limb(trousers, (k * .1 * wide, 0, .08), (k * .09 * wide, 0, .26), .06, .07)
        s.limb(coat, (0, 0, .2), (0, 0, .52), .21 * wide, .12 * wide, seg=14); s.ball(coat, (0, 0, .5), (.14 * wide, .12, .08))
        s.ball(skin, (0, .01, .7), (.205, .195, .195), seg=16, rings=10); s.ball(skin, (0, .205, .665), .025, seg=6, rings=4)
        s.eyes(.185, .71, .08, .034)
    def build(s, at=(0, 0, 0), collection=None):
        col = collection or sc.collection
        root = bpy.data.objects.new(s.name, None); col.objects.link(root); nodes = {}
        for part, pivot in s.pivots.items():
            e = bpy.data.objects.new(part, None); col.objects.link(e); e.parent = root; e.location = pivot; nodes[part] = e
        for (part, colour), bm in s.parts.items():
            bmesh.ops.translate(bm, verts=bm.verts, vec=-s.pivots[part])
            me = bpy.data.meshes.new(f'{s.name}_{part}'); bm.to_mesh(me); bm.free()
            me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(50)); me.materials.append(material(colour))
            o = bpy.data.objects.new(f'{s.name}_{part}_{colour}', me); col.objects.link(o); o.parent = nodes[part]
        root.location = at
        return root

def cartografa():
    f = Fig('n-cartografa'); f.human('#eab98f', '#3f6f9c', '#6b4a35', '#4a3327')
    f.ball('#7a4426', (0, -.045, .76), (.225, .205, .185), seg=14); f.ball('#7a4426', (0, -.2, .86), .09); f.ball('#7a4426', (-.17, .08, .8), (.07, .08, .11)); f.ball('#7a4426', (.17, .08, .8), (.07, .08, .11))
    f.ball('#c8503c', (.03, -.02, .93), (.2, .18, .055), rot=(0, .18, 0)); f.ball('#c8503c', (.05, -.02, .985), .025)
    f.ring('OwnerAccent', (0, 0, .535), .125, .038); f.limb('OwnerAccent', (.08, .1, .53), (.13, .15, .36), .035, .045)
    for k in (-1, 1): f.path('#3f6f9c', [(k*.14, 0, .49), (k*.24, .1, .4), (k*.2, .24, .42)], .055, .045); f.ball('#eab98f', (k*.2, .26, .43), .042)
    f.box('#f3dfae', (0, .29, .44), (.42, .015, .27), rot=(.35, 0, 0)); f.box('#7fae5a', (-.07, .3, .46), (.12, .02, .1), rot=(.35, 0, .2)); f.box('#4e9fc4', (.09, .3, .43), (.13, .02, .12), rot=(.35, 0, 0)); f.box('#c8503c', (.02, .305, .43), (.03, .022, .03), rot=(.35, 0, .8))
    f.limb('#caa46a', (-.24, .29, .4), (-.24, .29, .52), .02, .02); f.limb('#caa46a', (.24, .29, .4), (.24, .29, .52), .02, .02)
    f.box('#8a5a34', (-.2, -.06, .3), (.1, .15, .14), rot=(0, .15, 0)); f.limb('#e9dcc0', (.12, -.17, .4), (.2, -.2, .78), .035, .035)
    return f

def ariete():
    f = Fig('n-ariete'); W, W2, D = '#f0e6d2', '#ddceb2', '#5b4636'
    for x in (-.17, .17):
        for y in (-.24, .2): f.limb(D, (x, y, .02), (x, y, .3), .05, .07); f.ball('#3a2c24', (x, y + .015, .035), (.06, .07, .04))
    f.ball(W, (0, -.03, .47), (.3, .42, .27), seg=16, rings=10); r = random.Random(4)
    for i in range(16):
        a = i * 2.4; z = r.uniform(-.1, .24); f.ball(W if i % 3 else W2, (math.cos(a) * .25, math.sin(a) * .33 - .04, .47 + z), r.uniform(.09, .13), seg=8, rings=6)
    f.ball(D, (0, .47, .6), (.14, .2, .15), rot=(-.45, 0, 0)); f.ball('#7a6250', (0, .61, .52), (.09, .08, .075)); f.ball(W, (0, .38, .73), (.14, .12, .09)); f.eyes(.565, .665, .085, .032)
    for k in (-1, 1): f.ring('#d9a441', (k * .17, .42, .64), .15, .062, rot=(0, k * math.pi / 2, 0), seg=14, arc=1.05, taper=.35, rise=.12)
    f.box('#8d99a4', (0, .5, .76), (.16, .06, .13), rot=(-.75, 0, 0)); f.ball('#d9a441', (0, .545, .785), .03, seg=6, rings=4)
    f.ball('OwnerAccent', (0, -.05, .56), (.315, .2, .22), seg=14); f.ring('#d9a441', (0, .3, .47), .2, .025, rot=(1.25, 0, 0)); f.ball('#d9a441', (0, .4, .3), .045)
    f.pivots['Tail'] = V((0, -.43, .5)); f.ball(W2, (0, -.49, .48), (.07, .09, .08), part='Tail')
    return f

def minatore():
    f = Fig('f-minatore'); f.human('#d99a72', '#7a3b2a', '#3d3236', '#2a2226', 1.25)
    f.ball('#e0672a', (0, .12, .58), (.17, .11, .15)); f.ball('#e0672a', (0, .15, .47), (.1, .07, .1)); f.ball('#f08a3c', (-.06, .21, .63), (.075, .04, .035)); f.ball('#f08a3c', (.06, .21, .63), (.075, .04, .035))
    f.ball('#d8a32e', (0, -.01, .815), (.225, .22, .13), seg=16); f.ring('#b8841e', (0, 0, .79), .222, .025, seg=16); f.limb('#5c5450', (0, .17, .87), (0, .25, .87), .055, .065); f.ball('Glow#fff0a8', (0, .255, .87), (.055, .025, .055), seg=8, rings=6)
    f.box('#4a3b38', (0, .19, .33), (.24, .04, .26)); f.ring('OwnerAccent', (0, 0, .3), .235, .035, seg=16); f.box('#d8a32e', (0, .24, .3), (.07, .03, .06))
    f.path('#7a3b2a', [(-.18, 0, .48), (-.3, .08, .38), (-.27, .2, .33)], .065, .055); f.ball('#d99a72', (-.27, .22, .33), .055)
    f.path('#7a3b2a', [(.18, 0, .48), (.32, .06, .46), (.33, .16, .56)], .065, .055); f.ball('#d99a72', (.33, .18, .57), .055)
    f.limb('#8a5a34', (.3, .2, .2), (.37, .16, .98), .025, .025); f.path('#8d99a4', [(.12, .2, .86), (.24, .18, .95), (.37, .16, .97), (.5, .14, .92), (.6, .12, .8)], .035, .03, seg=6); f.limb('#8d99a4', (.12, .2, .86), (.05, .21, .76), .034, .004); f.limb('#8d99a4', (.6, .12, .8), (.65, .11, .69), .03, .004)
    for x, y, r in ((-.33, .3, .06), (-.24, .37, .045), (-.4, .2, .04)): f.ball('#3a2c30', (x, y, r * .7), r, seg=6, rings=5); f.ball('Glow#ff8a3c', (x + .01, y + .01, r * 1.35), r * .6, seg=6, rings=4)
    return f

def rana():
    f = Fig('a-rana'); G, G2, B = '#4fae63', '#3a8f58', '#e8f0b8'
    f.ball(G, (0, 0, .27), (.33, .32, .24), seg=16, rings=10); f.ball(B, (0, .09, .22), (.27, .26, .18), seg=14); f.ball(G, (0, .1, .43), (.29, .24, .17), seg=16, rings=10); f.ball(B, (0, .14, .375), (.255, .215, .1), seg=14)
    for k in (-1, 1):
        f.ball(G, (k * .16, .1, .58), .115); f.ball('#f6e58a', (k * .165, .165, .595), (.08, .06, .085)); f.ball('#1d1a22', (k * .165, .21, .595), (.05, .03, .06), seg=8, rings=6); f.ball('EyeShine', (k * .165 + .018, .235, .62), .017, seg=6, rings=4)
        f.ball(G2, (k * .32, -.08, .17), (.12, .21, .16)); f.ball(G2, (k * .38, .1, .035), (.09, .16, .035)); f.limb(G, (k * .22, .2, .24), (k * .25, .32, .04), .055, .045)
        for t in (-1, 0, 1): f.ball('#f2b04a', (k * .25 + t * .05, .37, .022), .028, seg=6, rings=4)
        f.ball('#f2a58a', (k * .22, .26, .43), (.04, .02, .025), seg=6, rings=4)
    f.path('#2b6a44', [(-.17, .3, .42), (-.08, .345, .395), (.08, .345, .395), (.17, .3, .42)], .011, .011, seg=5)
    f.ball('#6cc7a0', (.0, .02, .605), (.17, .15, .02)); 
    for i in range(7): a = i * math.tau / 7; f.ball('#f7b6d2', (math.cos(a) * .065, .02 + math.sin(a) * .065, .65), (.05, .025, .055), rot=(0, 0, a), seg=6, rings=5)
    f.ball('Glow#ffe27a', (0, .02, .66), .035, seg=6, rings=5); f.ring('OwnerAccent', (0, .06, .33), .285, .032, seg=18)
    return f

def ape():
    f = Fig('v-ape'); Y, D = '#f4b92e', '#4a3222'
    for i, (y, z, r) in enumerate([(-.1, .42, .2), (-.2, .38, .205), (-.3, .33, .185), (-.39, .28, .14), (-.46, .24, .085)]): f.ball(D if i % 2 else Y, (0, y, z), (r, r * .62, r), rot=(.45, 0, 0), seg=14)
    f.limb(D, (0, -.49, .22), (0, -.58, .16), .035, .003); f.ball('#f7e3a4', (0, .02, .5), (.19, .15, .17)); 
    for i in range(9): a = i * math.tau / 9; f.ball('#f7e3a4', (math.cos(a) * .14, .1, .52 + math.sin(a) * .11), .055, seg=6, rings=5)
    f.ball(Y, (0, .17, .7), (.2, .18, .185), seg=16, rings=10); f.eyes(.32, .71, .085, .05)
    for k in (-1, 1):
        f.path(D, [(k * .07, .16, .86), (k * .12, .2, .98), (k * .17, .28, 1.03)], .014, .012, seg=5); f.ball(D, (k * .175, .29, 1.04), .028, seg=6, rings=5); f.ball('#f2925a', (k * .13, .3, .645), (.03, .02, .02), seg=6, rings=4)
        for y in (.1, 0, -.08): f.path(D, [(k * .12, y, .4), (k * .2, y + .04, .22), (k * .16, y + .06, .03)], .02, .016, seg=5)
        w = 'Wing_R' if k > 0 else 'Wing_L'; f.pivots[w] = V((k * .1, -.03, .62)); f.ball('#dff1f2', (k * .37, -.1, .78), (.29, .115, .014), part=w, rot=(.25, -k * .5, -k * .25)); f.ball('#c4e4e8', (k * .3, -.2, .64), (.2, .085, .012), part=w, rot=(.25, -k * .2, -k * .45))
    f.limb('#ffd75a', (0, .14, .85), (0, .14, .91), .1, .115, seg=10)
    for i in range(5): a = i * math.tau / 5 + .3; f.limb('#ffd75a', (math.cos(a) * .1, .14 + math.sin(a) * .1, .9), (math.cos(a) * .13, .14 + math.sin(a) * .13, 1.0), .03, .004, seg=5)
    f.ball('Glow#ff6a8a', (0, .25, .885), .025, seg=6, rings=5); f.ring('OwnerAccent', (0, .08, .58), .13, .03, rot=(-.4, 0, 0))
    return f

def rabdomante():
    f = Fig('d-rabdomante'); f.human('#b9794c', '#e2c58c', '#b98f58', '#7a5232')
    f.limb('#c9a565', (0, 0, .06), (0, 0, .34), .24, .17, seg=14); f.ball('#f4e6c4', (0, .1, .575), (.13, .1, .1)); f.ball('#f4e6c4', (0, .15, .49), (.07, .055, .1))
    f.ball('#3f8fa3', (0, -.02, .8), (.235, .22, .12), seg=16); f.ring('#57aebd', (0, 0, .79), .2, .05, rot=(.12, .1, 0), seg=16); f.ring('#3f8fa3', (0, -.01, .86), .15, .05, rot=(-.15, -.1, 0)); f.ball('Glow#6ad8ff', (0, .225, .83), .035, seg=8, rings=6)
    f.path('#3f8fa3', [(.12, -.16, .76), (.18, -.22, .55), (.16, -.24, .34)], .06, .035); f.ring('OwnerAccent', (0, 0, .37), .17, .035, seg=16); f.limb('OwnerAccent', (-.1, .14, .36), (-.13, .2, .18), .035, .05)
    for k in (-1, 1): f.path('#e2c58c', [(k*.14, 0, .49), (k*.25, .1, .42), (k*.16, .25, .45)], .058, .05); f.ball('#b9794c', (k*.15, .28, .455), .042); f.path('#7a5232', [(k*.15, .24, .46), (k*.1, .36, .47), (0, .43, .46)], .02, .02, seg=6)
    f.limb('#7a5232', (0, .43, .46), (0, .58, .41), .022, .012, seg=6); f.ball('Glow#6ad8ff', (0, .61, .33), (.045, .045, .055), seg=8, rings=6); f.limb('Glow#6ad8ff', (0, .61, .36), (0, .6, .43), .035, .002, seg=8)
    f.limb('#8a5a34', (-.22, -.1, .2), (-.22, -.1, .36), .06, .05)
    return f

def verme():
    f = Fig('d-verme'); A, A2, S = '#c98a4e', '#b06f3a', '#ecc984'
    f.ball(S, (0, -.08, .03), (.55, .5, .1), seg=18); 
    for i in range(9): a = i * math.tau / 9; f.ball('#dcb36a' if i % 2 else S, (math.cos(a) * .42, -.08 + math.sin(a) * .38, .06), (.11, .1, .07), seg=7, rings=5)
    pts = [V((0, -.22, .05)), V((0, -.3, .3)), V((0, -.28, .55)), V((0, -.16, .8)), V((0, .04, .95)), V((0, .25, .96))]
    for i, p in enumerate(pts):
        r = .27 - i * .012; f.ball(A if i % 2 else A2, p, (r, r, r * .8), rot=(-i * .33, 0, 0), seg=16)
    f.ring('OwnerAccent', (0, -.23, .68), .25, .035, rot=(-.6, 0, 0), seg=18); f.ball('#5a1f22', (0, .4, .93), (.15, .06, .15), rot=(-.1, 0, 0)); f.ring('#dba266', (0, .38, .94), .17, .055, rot=(1.45, 0, 0), seg=16)
    for i in range(10): a = i * math.tau / 10; f.limb('#fff4dc', (math.cos(a) * .15, .43, .94 + math.sin(a) * .15), (math.cos(a) * .07, .48, .94 + math.sin(a) * .07), .028, .003, seg=5)
    for k in (-1, 1): f.ball('#fff4dc', (k * .15, .22, 1.14), .062, seg=10); f.ball('#1d1a22', (k * .16, .27, 1.155), (.038, .025, .042), seg=8, rings=6); f.ball('EyeShine', (k * .16 + .012, .292, 1.17), .012, seg=6, rings=4)
    for p in pts[1:5]: f.limb('#7d4a28', p + V((0, -.17, .1)), p + V((0, -.3, .24)), .06, .004, seg=6)
    f.pivots['Tail'] = V((.3, .22, .04)); f.path(A, [(.3, .22, .02), (.34, .26, .2), (.42, .24, .32)], .09, .05, part='Tail'); f.limb('#7d4a28', (.42, .24, .32), (.5, .2, .42), .05, .004, part='Tail')
    return f

FIGURES = [cartografa, ariete, minatore, rana, ape, rabdomante, verme]

def export():
    bpy.context.window.scene = sc
    roots = [make().build() for make in FIGURES]
    bpy.context.view_layer.update()
    for o in sc.objects: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, 'src/assets/models/units_pozzi.glb'), export_format='GLB',
        use_active_scene=True, use_selection=True, export_yup=True, export_animations=False, export_texcoords=False, export_vertex_color='NONE')
    for i, r in enumerate(roots):
        r.location = (i * 1.4, 0, 0)
        print(r.name, sum(len(c.data.loop_triangles) or sum(len(p.vertices) - 2 for p in c.data.polygons) for c in r.children_recursive if c.type == 'MESH'))
    bpy.data.libraries.write(os.path.join(ROOT, 'assets/blender/units_pozzi.blend'), {sc}, compress=True)

# ---------- placeholder card art ----------

SKY = {'n': ('#f7dca0', '#7fb8c9'), 'f': ('#ffb35a', '#7a3346'), 'a': ('#cfeff0', '#3a86b4'), 'v': ('#fbe9a6', '#6fae86'), 'd': ('#ffe0a0', '#e09a58')}
LAND = {'n': 'neutra', 'f': 'fuoco', 'a': 'acqua', 'v': 'natura', 'd': 'deserto'}

def props(kind):
    f = Fig('props_' + kind); r = random.Random(11)
    if kind == 'f-cometa':
        c = V((-.05, 0, 1.02)); d = V((.62, -.35, .72)).normalized()
        f.ball('#6a3a2c', c, .27, seg=9, rings=7); f.ball('Glow#ffb03c', c + d * .09, .3, seg=12, rings=9)
        for i in range(26):
            t = i / 26; q = V((r.uniform(-1, 1), r.uniform(-1, 1), r.uniform(-1, 1))) * .2 * (1 - t * .5); s0 = c + d * (.1 + t * 1.5) + q
            f.limb('Glow' + ('#ffd35a', '#ff9a3c', '#ff6a2a')[i % 3], s0, s0 + d * r.uniform(.25, .5), .13 * (1 - t * .75), .004, seg=7)
        for i in range(12): a = i * .52; f.ball('Glow#ffb84a' if i % 2 else '#4a3034', (math.cos(a) * r.uniform(.4, .95), math.sin(a) * .5, r.uniform(.05, .75)), r.uniform(.03, .07), seg=6, rings=5)
        f.ball('Glow#ff8a3c', (0, .05, .02), (.55, .45, .04), seg=16)
    if kind == 'a-corrente':
        for j in range(6):  # nested curling wave, foam on the lip
            x0 = -.75 + j * .3; pts = [V((x0, .25, 0)), V((x0, -.18, .3)), V((x0, -.2, .75)), V((x0, .08, 1.08)), V((x0, .42, 1.1)), V((x0, .58, .88))]
            f.path(('#2f7fb4', '#3d97c8', '#54b3d8')[j % 3], [p + V((r.uniform(-.03, .03), 0, r.uniform(-.06, .1))) for p in pts], .24, .1, seg=10)
            for i in range(4): f.ball('#f2fbff', (x0 + r.uniform(-.15, .15), .55 + r.uniform(-.12, .1), .85 + r.uniform(-.1, .22)), r.uniform(.05, .11), seg=8, rings=6)
        for i in range(26): f.ball('#e4f6ff', (r.uniform(-1, 1), r.uniform(.2, .75), r.uniform(.02, .12)), r.uniform(.04, .1), seg=7, rings=5)
        for i in range(12): f.ball('Glow#bff0ff', (r.uniform(-.9, .9), r.uniform(.4, .8), r.uniform(.4, 1.5)), r.uniform(.015, .035), seg=6, rings=5)
    if kind == 'v-germoglio':
        f.path('#5fae4c', [(0, 0, .02), (.05, .02, .35), (-.03, .03, .65), (.02, .05, .95)], .06, .035)
        for k, z, s0 in ((-1, .45, 1), (1, .62, .95), (-1, .85, .75), (1, .98, .7)): f.ball('#7cc653' if k > 0 else '#94d760', (k * .27 * s0, .06, z + .1), (.25 * s0, .1 * s0, .035), rot=(.35, -k * .5, 0), seg=14)
        f.ball('Glow#fff2a0', (.02, .06, 1.08), .08, seg=10); 
        for i in range(6): a = i * math.tau / 6; f.ball('#fff6e4', (.02 + math.cos(a) * .1, .07, 1.08 + math.sin(a) * .1), (.065, .03, .045), rot=(0, -a, 0), seg=8, rings=6)
        for i in range(16):
            a = i * 2.4; d = .3 + .035 * i; p = V((math.cos(a) * d, math.sin(a) * d * .8, 0)); h = r.uniform(.1, .22); f.limb('#5fae4c', p, p + V((0, 0, h)), .012, .01, seg=5)
            for k in (-1, 1): f.ball('#94d760', p + V((k * .05, 0, h)), (.055, .03, .014), rot=(0, -k * .5, 0), seg=7, rings=5)
        for i in range(14): f.ball('Glow#fff6b0', (r.uniform(-.85, .85), r.uniform(-.3, .5), r.uniform(.3, 1.6)), r.uniform(.012, .026), seg=6, rings=5)
    return f

def art(card):
    e = card[0]; made = {m().name: m for m in FIGURES}
    if sc.name != bpy.context.window.scene.name: bpy.context.window.scene = sc
    for o in list(sc.collection.all_objects): bpy.data.objects.remove(o, do_unlink=True)
    kit = [n for n in ('Land_%s_A' % LAND[e], 'Land_%s_B' % LAND[e], 'Land_neutra_A', 'SeaRock_0', 'SeaRock_1', 'SeaRock_2')]
    have = {n: next((o for o in bpy.data.objects if o.name.split('.')[0] == n), None) for n in kit}
    def place(name, at, size, turn=0):
        src = have[name]
        if not src: return
        o = src.copy(); sc.collection.objects.link(o); o.location = at; o.scale = (size,) * 3; o.rotation_euler = (0, 0, turn)
    S = 2.1; top = .46 * S
    place(kit[0], (0, 0, -top), S, .3)
    for i, (x, y) in enumerate(((-3.7, -2.3), (3.6, -2.7), (.4, -5.6), (-3.4, -7.4), (4.6, -7.2))): place(kit[1] if i % 2 else kit[2], (x, y, -top - .25), S * .9, i)
    for i, (x, y) in enumerate(((-5.6, -10), (5.8, -11), (1.4, -12))): place('SeaRock_%d' % i, (x, y, -1.2), 2.6, i)
    if card in made: made[card]().build().scale = (1.25,) * 3
    else: props(card).build()
    # Sea and a painted sky.
    def quad(name, verts, cols, glow):
        me = bpy.data.meshes.new(name); me.from_pydata(verts, [], [(0, 1, 2, 3)]); at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        for i, c in enumerate(cols): at.data[i].color = (*lin(c), 1)
        mat = bpy.data.materials.new(name); mat.use_nodes = True; nt = mat.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'
        nt.links.new(a.outputs['Color'], b.inputs['Emission Color' if glow else 'Base Color']); b.inputs['Roughness'].default_value = .45
        if glow: b.inputs['Emission Strength'].default_value = 1; b.inputs['Base Color'].default_value = (0, 0, 0, 1); b.inputs['Roughness'].default_value = 1
        me.materials.append(mat); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o
    low, high = SKY[e]
    quad('Sky', [(-16, -20, -3), (16, -20, -3), (16, -20, 13), (-16, -20, 13)], [low, low, high, high], True)
    quad('Sea', [(-30, -20, -1.0), (30, -20, -1.0), (30, 12, -1.0), (-30, 12, -1.0)], ['#8fd0cc', '#8fd0cc', '#2f8f9c', '#2f8f9c'], False)
    sun = Fig('SunDisc'); sun.ball('Glow#fff3cf', (-3.1, -19, 4.4), (1.1, .1, 1.1), seg=32, rings=16); cr = random.Random(card)
    for i in range(16): sun.ball('Glow#fff6e6', (cr.uniform(-8, 8), -18.5, cr.uniform(3, 7.5)), (cr.uniform(.6, 1.5), .1, cr.uniform(.14, .32)), seg=14)
    sun.build()
    def light(kind, energy, colour, rot, **kw):
        l = bpy.data.lights.new('Pz' + kind, kind); l.energy = energy; l.color = lin(colour)
        for k, v in kw.items(): setattr(l, k, v)
        o = bpy.data.objects.new('Pz' + kind, l); sc.collection.objects.link(o); o.rotation_euler = rot
    light('SUN', 3.6, '#ffe2b0', (math.radians(-48), 0, math.radians(-38)), angle=.12)
    w = bpy.data.worlds.get('PzWorld') or bpy.data.worlds.new('PzWorld'); w.use_nodes = True; bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (*lin('#b8cfe0'), 1); bg.inputs[1].default_value = .75; sc.world = w
    cam = bpy.data.cameras.new('PzCam'); cam.lens = 50; co = bpy.data.objects.new('PzCam', cam); sc.collection.objects.link(co)
    co.location = (.5, 3.55, 1.2) if card in made else (.5, 4.5, 1.3); aim = V((.02, 0, .52 if card in made else .7)); co.rotation_euler = (aim - co.location).to_track_quat('-Z', 'Y').to_euler(); sc.camera = co
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 960, 1200, 100
    try: sc.render.engine = 'BLENDER_EEVEE'
    except TypeError: sc.render.engine = 'BLENDER_EEVEE_NEXT'
    sc.view_settings.view_transform = 'Standard'; sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = os.path.join(ART, card + '.png'); bpy.ops.render.render(write_still=True)

if globals().get('EXPORT'): export()
for card in globals().get('IDS', []): art(card)
