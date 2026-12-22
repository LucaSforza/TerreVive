# Terre Vive - "isles" board view kit generator (Blender 5.x).
# Low-poly, vertex-coloured, no textures. Coordinates below are GAME space
# (x right, y up, z toward player 0); converted to Blender (x, -z, y) at the end.
# Vertex alpha = 1 - glow (the view's shared material adds rgb * glow as emission).
# Run inside Blender with ROOT set to the repository root, then shrink the file:
#   npx @gltf-transform/cli quantize isles_kit.glb isles_kit.glb \
#     --quantize-color 8 --quantize-position 12 --quantize-normal 8
import bpy, math, random
from mathutils import Vector as V, Matrix as M

SCENE = 'TerreVive_Isles'
TOP = 0.46

def lin(h):
    c = [int(h[i:i+2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]

class B:
    def __init__(s, seed=1):
        s.v, s.f, s.c, s.r = [], [], [], random.Random(seed)
    def prim(s, verts, faces, cols, center=None, up=False, glow=0.0, vary=0.05):
        o = len(s.v); s.v += [V(p) for p in verts]
        for f, col in zip(faces, cols):
            p = [V(verts[i]) for i in f]
            n = V((0, 0, 0))
            for i in range(len(p)):
                n += p[i].cross(p[(i + 1) % len(p)])
            mid = sum(p, V((0, 0, 0))) / len(p)
            ref = V((0, 1, 0)) if up else mid - center
            f = list(f)
            if n.dot(ref) < 0: f.reverse()
            k = 1 + s.r.uniform(-vary, vary)
            s.f.append([o + i for i in f])
            s.c.append([min(1, x * k) for x in lin(col)] + [1 - glow])
    def lathe(s, prof, seg, cols, at=(0, 0, 0), m=None, jit=0, rot=0, glow=0, vary=0.05, sx=1, sz=1):
        """prof: [(r, y)] bottom to top; cols: one per band (+ optional cap)."""
        m = m or M(); verts, faces, fc = [], [], []
        J = [[1 + s.r.uniform(-jit, jit) for _ in range(seg)] for _ in prof]
        for (r, y), jr in zip(prof, J):
            for i in range(seg):
                a = rot + i * math.tau / seg
                verts.append(m @ V((math.sin(a) * r * jr[i] * sx, y, math.cos(a) * r * jr[i] * sz)) + V(at))
        for k in range(len(prof) - 1):
            for i in range(seg):
                j = (i + 1) % seg
                faces.append((k*seg+i, k*seg+j, (k+1)*seg+j, (k+1)*seg+i)); fc.append(cols[min(k, len(cols)-1)])
        faces.append(tuple(range((len(prof)-1)*seg, len(prof)*seg))); fc.append(cols[-1])
        ym = (prof[0][1] + prof[-1][1]) / 2
        s.prim(verts, faces, fc, m @ V((0, ym, 0)) + V(at), glow=glow, vary=vary)
    def cone(s, r, h, at, col, seg=6, m=None, rot=0, glow=0, r2=0.004):
        s.lathe([(r, 0), (r2, h)], seg, [col], at, m, rot=rot, glow=glow)
    def blob(s, r, at, col, sy=0.75, seg=7, jit=0.12, glow=0, col2=None, sx=1, sz=1):
        p = [(r*.55, -r*sy*.8), (r, -r*sy*.15), (r*.8, r*sy*.5), (r*.3, r*sy*.95)]
        s.lathe(p, seg, [col2 or col, col, col], at, jit=jit, rot=s.r.random()*6, glow=glow, sx=sx, sz=sz)
    def limb(s, a, b, r1, r2, col, seg=5, glow=0):
        a, b = V(a), V(b); d = b - a
        q = V((0, 1, 0)).rotation_difference(d.normalized()).to_matrix().to_4x4()
        s.lathe([(r1, 0), (r2, d.length)], seg, [col], a, q, glow=glow)
    def box(s, size, at, col, m=None, top=None, glow=0):
        x, y, z = (k / 2 for k in size); m = m or M()
        vs = [m @ V((i*x, j*y, k*z)) + V(at) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]
        fs = [(0,1,3,2), (4,6,7,5), (0,4,5,1), (2,3,7,6), (0,2,6,4), (1,5,7,3)]
        s.prim(vs, fs, [col, col, col, top or col, col, col], V(at), glow=glow)
    def slab(s, pts, y0, y1, side, top, glow=0, inset=0.0):
        """Vertical prism over a polygon [(x, z)]."""
        n = len(pts); cx = sum(p[0] for p in pts)/n; cz = sum(p[1] for p in pts)/n
        vs = [V((x, y0, z)) for x, z in pts] + [V((x+(cx-x)*inset, y1, z+(cz-z)*inset)) for x, z in pts]
        fs = [(i, (i+1) % n, n+(i+1) % n, n+i) for i in range(n)] + [tuple(range(n, 2*n))]
        s.prim(vs, fs, [side]*n + [top], V((cx, (y0+y1)/2, cz)), glow=glow)
    def crystal(s, r, h, at, col, m=None, glow=.5):
        s.lathe([(r*.55, 0), (r, h*.22), (r*.86, h*.72), (.004, h)], 6, [col, col, '#e2fffb'], at, m, rot=s.r.random(), glow=glow, vary=.16)
    # ---- islet body ----
    def rim(s, r, sub=3):
        """Points on a pointy-top hexagon outline (a corner toward +z)."""
        out = []
        for i in range(6):
            a, b = i*math.pi/3, (i+1)*math.pi/3
            for k in range(sub):
                t = k/sub
                out.append(((math.sin(a)*(1-t)+math.sin(b)*t)*r, (math.cos(a)*(1-t)+math.cos(b)*t)*r))
        return out
    def body(s, rock, rock2, turf=None, turf_side=None, r=0.965, top_y=TOP, drop=0.12):
        n = 18; ed = s.rim(1); ring = lambda rad, y, j=0: [V((x*rad*(1+s.r.uniform(-j, j)), y(i) if callable(y) else y, z*rad*(1+s.r.uniform(-j, j)))) for i, (x, z) in enumerate(ed)]
        lo = [s.r.uniform(.6, 1.25)*drop for _ in range(n)]
        R = [ring(.70, -.22, .05), ring(.83, .06, .05), ring(.905, .27, .03), ring(.90, top_y-.05)]
        if turf: R += [ring(r, lambda i: top_y - .03 - lo[i]), ring(r, top_y - .025), ring(r-.03, top_y)]
        else: R += [ring(r-.03, top_y-.03), ring(r-.05, top_y)]
        cols = [rock2, rock, rock] + ([turf_side, turf_side, turf] if turf else [rock, rock])
        vs = [p for q in R for p in q]; fs = []; fc = []
        for k in range(len(R)-1):
            for i in range(n):
                j = (i+1) % n
                fs.append((k*n+i, k*n+j, (k+1)*n+j, (k+1)*n+i)); fc.append(cols[k])
        s.prim(vs, fs, fc, V((0, -1.2, 0)) if False else V((0, .1, 0)), vary=.10)
        return R[-1]
    def top(s, ring, cols, height=lambda x, z: 0, rings=(.72, .4), vary=.045):
        """Closes the islet: concentric rings with an optional height field."""
        n = len(ring); vs = list(ring); y = ring[0].y
        for q in rings:
            vs += [V((p.x*q, y + height(p.x*q, p.z*q), p.z*q)) for p in ring]
        vs.append(V((0, y + height(0, 0), 0))); fs = []; fc = []
        for k in range(len(rings)):
            for i in range(n):
                j = (i+1) % n
                fs += [(k*n+i, k*n+j, (k+1)*n+j), (k*n+i, (k+1)*n+j, (k+1)*n+i)]; fc += [s.r.choice(cols), s.r.choice(cols)]
        k = len(rings)*n
        for i in range(n): fs.append((k+i, k+(i+1) % n, len(vs)-1)); fc.append(cols[0])
        s.prim(vs, fs, fc, up=True, vary=vary)
    # ---- props ----
    def pine(s, x, z, h, y=TOP):
        s.limb((x, y-.02, z), (x, y+h*.3, z), .035, .03, '#6b4527')
        for k, (r, c) in enumerate(((.21, '#24603a'), (.165, '#2f7a45'), (.11, '#48964f'))):
            s.cone(r*h/.8, h*.42, (x, y+h*(.18+.24*k), z), c, 7, rot=s.r.random())
    def tree(s, x, z, h, y=TOP):
        s.limb((x, y-.02, z), (x+.02, y+h*.6, z), .045, .03, '#7a5030')
        s.blob(h*.33, (x, y+h*.75, z), '#7fb648', seg=8, col2='#5a9340'); s.blob(h*.2, (x+.1, y+h*.95, z+.04), '#a3cf5c', seg=7)
    def flowers(s, spots, cols, y=TOP):
        for x, z in spots:
            c = s.r.choice(cols); s.cone(.012, .07, (x, y, z), '#5c9a3e', 3, r2=.01); s.lathe([(.01, 0), (.034, .02), (.012, .035)], 5, [c, '#ffe28a'], (x, y+.065, z))
    def tuft(s, x, z, col, h=.13, y=TOP, n=4):
        for _ in range(n):
            t = M.Rotation(s.r.uniform(-.4, .4), 4, 'X') @ M.Rotation(s.r.uniform(-.4, .4), 4, 'Z')
            s.cone(.016, h*s.r.uniform(.7, 1.2), (x+s.r.uniform(-.04, .04), y-.01, z+s.r.uniform(-.04, .04)), col, 3, t)
    def shroom(s, x, z, h, cap, y=TOP, glow=0):
        s.limb((x, y-.01, z), (x, y+h*.7, z), h*.14, h*.1, '#f0e2c4'); s.lathe([(h*.42, 0), (h*.36, h*.2), (h*.1, h*.36)], 7, [cap], (x, y+h*.62, z), glow=glow)
    def stone(s, x, z, r, col='#9a9284', y=TOP): s.blob(r, (x, y+r*.35, z), col, .7, 6, .18, col2='#7d766a')
    def done(s, name, scene, x):
        me = bpy.data.meshes.new(name); me.from_pydata([(p.x, -p.z, p.y) for p in s.v], [], s.f)
        at = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
        i = 0
        for poly, c in zip(me.polygons, s.c):
            for li in poly.loop_indices: at.data[li].color = c
        me.color_attributes.active_color = at; me.materials.append(MAT)
        ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob); ob.location.x = x
        me.calc_loop_triangles(); print(name, len(me.loop_triangles)); return ob

old = bpy.data.scenes.get(SCENE)
if old:
    for o in list(old.objects): 
        me = o.data; bpy.data.objects.remove(o)
        if isinstance(me, bpy.types.Mesh): bpy.data.meshes.remove(me)
    bpy.data.scenes.remove(old)
sc = bpy.data.scenes.new(SCENE)
MAT = bpy.data.materials.get('IslesPaint') or bpy.data.materials.new('IslesPaint')
MAT.use_nodes = True
nt = MAT.node_tree; bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); bs.inputs['Roughness'].default_value = 1
vc = next((n for n in nt.nodes if n.type == 'VERTEX_COLOR'), None) or nt.nodes.new('ShaderNodeVertexColor')
vc.layer_name = 'Color'; nt.links.new(vc.outputs['Color'], bs.inputs['Base Color'])

ROCK, ROCK2 = '#a5784f', '#6f4e38'
FL = ['#ffffff', '#ffd24d', '#ff9fc0', '#c79bf0', '#ff7f6b']
objs = []
def put(b, name): objs.append(b.done(name, sc, len(objs) * 2.3))

for var in (0, 1):
    L = 'AB'[var]; sd = 1 if var == 0 else -1
    # neutral: sunny meadow with a dirt path
    b = B(10+var); ring = b.body(ROCK, ROCK2, '#a9cf5f', '#7fae45'); b.top(ring, ['#a9cf5f', '#b7d868', '#9cc457'])
    for k in range(6):
        t = k/5; b.slab([(p[0]*.11+sd*(-.1+.22*math.sin(t*3)), p[1]*.10-.62+t*1.24) for p in b.rim(1, 1)], TOP-.02, TOP+.012, '#c79a62', '#dcb67c')
    b.flowers([(sd*.55, .3), (sd*.62, .1), (-sd*.6, -.32), (-sd*.45, .5), (sd*.3, -.62), (-sd*.7, -.1)], FL)
    if var == 0: b.tree(.6, -.28, .5)
    else: b.blob(.17, (.6, TOP+.08, -.22), '#7fb648', col2='#5a9340'); b.blob(.11, (.5, TOP+.06, -.4), '#a3cf5c')
    b.stone(-sd*.62, .22, .09); b.tuft(-sd*.35, -.62, '#86b84a'); b.tuft(sd*.15, .68, '#86b84a')
    put(b, 'Land_neutra_'+L)
    # nature: deep forest
    b = B(20+var); ring = b.body('#8a6444', '#59402f', '#4f9149', '#35703c'); b.top(ring, ['#4f9149', '#5a9d4c', '#478543'])
    b.pine(sd*.62, -.26, .82); b.pine(sd*.66, .12, .6); b.pine(-sd*.6, -.34, .66 if var else .55)
    b.shroom(-sd*.6, .25, .2, '#e0674a'); b.shroom(-sd*.48, .42, .13, '#f0a05a'); b.shroom(-sd*.72, .08, .11, '#e0674a')
    b.tuft(sd*.35, .58, '#6fb552', .16); b.tuft(-sd*.2, -.66, '#6fb552', .16); b.stone(sd*.4, -.52, .08, '#7f9070')
    put(b, 'Land_natura_'+L)
    # fire: cooled plates over glowing lava
    b = B(30+var); ring = b.body('#3b3034', '#251d22', None, None)
    b.slab([(p[0]*.89, p[1]*.89) for p in b.rim(1, 1)], TOP-.06, TOP-.02, '#ff6a1c', '#ff7a22', glow=.9)
    inner = [(x*b.r.uniform(.42, .5), z*b.r.uniform(.42, .5)) for x, z in b.rim(1, 1)]
    b.slab(inner, TOP-.05, TOP+.02, '#4a3a3c', '#5a474a', inset=.05)
    ed = b.rim(.935, 2)
    for i in range(12):
        a, c = ed[i], ed[(i+1) % 12]; q = .57
        pts = [a, c, (c[0]*q, c[1]*q), (a[0]*q, a[1]*q)]; cx = sum(p[0] for p in pts)/4; cz = sum(p[1] for p in pts)/4; k = b.r.uniform(.83, .9)
        b.slab([(cx+(x-cx)*k, cz+(z-cz)*k) for x, z in pts], TOP-.06, TOP+b.r.uniform(0, .05), '#3b2f33', b.r.choice(['#4c3c40', '#574548', '#433539']), inset=.06)
    for x, z, h in ((sd*.64, -.22, .5), (sd*.7, .06, .3), (sd*.5, -.42, .26), (-sd*.66, .24, .24)):
        b.lathe([(.12, 0), (.085, h*.5), (.01, h)], 5, ['#3a2d32', '#55434a'], (x, TOP-.02, z), M.Rotation(b.r.uniform(-.15, .15), 4, 'Z'), jit=.15)
    b.crystal(.045, .2, (-sd*.6, TOP, .02), '#ff9a3c', glow=.8); b.crystal(.035, .14, (-sd*.68, TOP, -.1), '#ff7a2a', glow=.8)
    put(b, 'Land_fuoco_'+L)
    # water: a pond with a planted bank
    b = B(40+var); ring = b.body('#8f8068', '#5d5347', '#74b25a', '#4f8f49')
    n = 18; vs = list(ring) + [V((p.x*.80, TOP+.012, p.z*.80)) for p in ring] + [V((p.x*.74, TOP-.05, p.z*.74)) for p in ring]
    fs = [(k*n+i, k*n+(i+1) % n, (k+1)*n+(i+1) % n, (k+1)*n+i) for k in (0, 1) for i in range(n)]
    b.prim(vs, fs, ['#7cba5e']*n + ['#cdb98a']*n, up=True)
    P = lambda q, y: [V((p.x*q, y, p.z*q)) for p in ring]
    b.prim(P(.76, TOP-.035)+P(.6, TOP-.035)+P(.0001, TOP-.035), [(k*n+i, k*n+(i+1) % n, (k+1)*n+(i+1) % n, (k+1)*n+i) for k in (0, 1) for i in range(n)], ['#6fc6dc']*n + ['#3f9fd0']*n, up=True, glow=.12, vary=.03)
    for x, z, r in ((sd*.38, .36, .12), (-sd*.42, -.3, .1), (sd*.18, -.5, .09)):
        b.lathe([(r, 0), (r*.95, .015)], 8, ['#4fa04c', '#6cbb58'], (x, TOP-.035, z))
    for i in range(6):
        a = i*math.pi/3; b.cone(.03, .1, (sd*.38+math.sin(a)*.03, TOP-.02, .36+math.cos(a)*.03), '#ff9fc4', 4, M.Rotation(.7, 4, V((math.cos(a), 0, -math.sin(a)))))
    for x, z in ((sd*.68, -.2), (sd*.62, -.34), (-sd*.7, .2)):
        for _ in range(3):
            X, Z, h = x+b.r.uniform(-.06, .06), z+b.r.uniform(-.06, .06), b.r.uniform(.3, .5)
            b.limb((X, TOP-.02, Z), (X, TOP+h, Z), .011, .009, '#5f9a48', 3); b.limb((X, TOP+h*.7, Z), (X, TOP+h*.98, Z), .024, .02, '#7a4a28', 5)
    b.stone(-sd*.64, -.12, .09); b.stone(-sd*.36, .62, .08); b.stone(sd*.72, .14, .07)
    put(b, 'Land_acqua_'+L)
    # desert: dunes
    b = B(50+var); ring = b.body('#c98f4e', '#8f6136', '#f0cb7c', '#dba95a')
    H = lambda x, z: max(0, (x*sd-.18))*.42*(1-abs(z)*.7) + max(0, -x*sd-.45)*.16
    b.top(ring, ['#f0cb7c', '#f4d48c', '#e8bf6c'], H, (.86, .68, .42))
    x, z = -sd*.62, -.2; y = TOP
    b.lathe([(.075, 0), (.085, .2), (.07, .42), (.02, .48)], 7, ['#4f9a55', '#5fae5c', '#79c266'], (x, y, z))
    b.limb((x, y+.18, z), (x-.13, y+.22, z), .035, .035, '#5fae5c'); b.limb((x-.13, y+.2, z), (x-.13, y+.36, z), .036, .022, '#79c266')
    b.limb((x, y+.24, z), (x+.12, y+.28, z), .03, .03, '#5fae5c'); b.limb((x+.12, y+.26, z), (x+.12, y+.38, z), .032, .02, '#79c266'); b.blob(.03, (x, y+.49, z), '#ff7f8f')
    b.stone(-sd*.6, .3, .1, '#c58d57'); b.stone(-sd*.48, .46, .06, '#c58d57'); b.tuft(sd*.2, .62, '#c9a24f', .15); b.tuft(-sd*.2, -.66, '#c9a24f', .15)
    if var: b.blob(.07, (sd*.55, TOP+.17, .1), '#f5ead2', .8, col2='#e4d5b4')
    put(b, 'Land_deserto_'+L)

STONE, STONE2 = '#a39d92', '#6e6961'
# elixir well: stone ring around a pool, crystal separate
b = B(60); ring = b.body(STONE, STONE2, '#8fa06c', '#6d8455'); b.top(ring, ['#a8a294', '#9a9488', '#93a070'])
for i in range(10):
    a = i*math.tau/10; b.box((.27, .17, .14), (math.sin(a)*.46, TOP+.07, math.cos(a)*.46), '#8d877c', M.Rotation(a, 4, 'Y'), top='#c4bdae')
b.lathe([(.42, 0), (.42, .07)], 12, ['#2fb8b8', '#56dcd4'], (0, TOP, 0), glow=.35)
for x, z, h in ((.66, -.28, .42), (-.68, -.2, .34), (.62, .36, .24), (-.58, .4, .28)):
    b.lathe([(.13, 0), (.11, h*.6), (.04, h)], 5, ['#847e74', '#aaa396'], (x, TOP-.02, z), M.Rotation(-x*.2, 4, 'Z'), jit=.15)
put(b, 'Well_Base')
b = B(61); b.crystal(.17, 1.02, (0, 0, 0), '#4fe0d8')
for a, t, r, h in ((.4, .42, .1, .66), (1.7, .5, .085, .56), (2.9, .4, .1, .7), (4.1, .52, .08, .5), (5.3, .45, .09, .6)):
    b.crystal(r, h, (math.sin(a)*.08, 0, math.cos(a)*.08), '#38c4cc', M.Rotation(t, 4, V((math.cos(a), 0, -math.sin(a)))))
put(b, 'Well_Crystal')

# god islet and the two lantern-statues
b = B(70); ring = b.body('#94836c', '#5e5245', '#7fae52', '#5b8a44', r=.985); b.top(ring, ['#7fae52', '#8cba5a', '#74a34c'])
b.lathe([(.74, 0), (.72, .13)], 8, [STONE, '#c2bbab'], (0, TOP-.02, 0), rot=math.pi/8); b.lathe([(.58, 0), (.55, .16)], 8, ['#958f84', '#cfc8b8'], (0, TOP+.1, 0), rot=math.pi/8)
for x, z in ((.8, .1), (-.78, -.16), (.5, -.62), (-.46, .64)): b.stone(x, z, .1, '#8d9478')
b.tuft(.7, .34, '#a3cf5c'); b.tuft(-.7, .26, '#a3cf5c')
put(b, 'God_Isle')

def statue(kind):
    b = B(80+kind); S, S2, S3 = ('#d8c8a4', '#b39f78', '#efe3c4') if kind == 0 else ('#a9adb0', '#7f8790', '#cdd2d2')
    trim = '#e8b84a' if kind == 0 else '#8a6bd0'
    # robe with folds: alternating radii
    prof = [(.40, 0), (.36, .22), (.29, .62), (.235, .98), (.27, 1.2), (.31, 1.42), (.17, 1.56)]
    seg = 16; vs = []; fs = []; fc = []
    for k, (r, y) in enumerate(prof):
        fold = .10*(1-k/4) if k < 4 else 0
        for i in range(seg):
            a = i*math.tau/seg; q = r*(1+(fold if i % 2 else -fold)); vs.append(V((math.sin(a)*q*1.12, y, math.cos(a)*q*.86)))
    for k in range(len(prof)-1):
        for i in range(seg):
            j = (i+1) % seg; fs.append((k*seg+i, k*seg+j, (k+1)*seg+j, (k+1)*seg+i)); fc.append([S2, S, S, trim, S3, S3][k])
    fs.append(tuple(range((len(prof)-1)*seg, len(prof)*seg))); fc.append(S3)
    b.prim(vs, fs, fc, V((0, .8, 0)))
    b.lathe([(.44, 0), (.41, .06)], 16, [trim], (0, 0, 0), sx=1.1, sz=.9)
    # cape, neck, head (front is -z, like the units)
    b.lathe([(.46, .02), (.40, .7), (.36, 1.38), (.2, 1.52)], 9, [S2, S2, S], (0, 0, .09), sz=.72)
    b.limb((0, 1.5, 0), (0, 1.72, 0), .08, .075, S3, 7)
    b.lathe([(.10, 0), (.165, .10), (.17, .24), (.11, .36), (.03, .40)], 9, [S3, S3, S, S2], (0, 1.64, -.01))
    b.box((.035, .09, .05), (0, 1.80, -.17), S3)
    for x in (-.065, .065): b.box((.055, .022, .03), (x, 1.835, -.158), '#fff0b0', glow=.9)
    # emblem and hem on the cape: each player sees their own god from behind
    tilt = M.Rotation(-.10, 4, 'X')
    b.box((.26, .26, .03), (0, .92, .375), trim, tilt @ M.Rotation(math.pi/4, 4, 'Z')); b.box((.13, .13, .03), (0, .92, .39), S3, tilt @ M.Rotation(math.pi/4, 4, 'Z'))
    b.lathe([(.475, .1), (.462, .2)], 9, [trim], (0, 0, .09), sz=.73)
    # arms holding the lantern heart in front of the chest
    for x in (-1, 1):
        b.blob(.13, (x*.31, 1.4, 0), S3, .8, 7, 0); b.limb((x*.33, 1.38, 0), (x*.36, 1.06, -.12), .085, .07, S); b.limb((x*.36, 1.07, -.11), (x*.1, 1.05, -.36), .075, .055, S3); b.blob(.06, (x*.09, 1.05, -.37), S3, .9, 6, 0)
    if kind == 0:  # sun crown
        b.lathe([(.27, 0), (.27, .05)], 16, [trim], (0, 1.88, .13), M.Rotation(math.pi/2, 4, 'X'))
        for i in range(13):
            a = -2.05 + i*4.1/12; h = .46 if i % 2 == 0 else .28; d = V((math.sin(a), math.cos(a), 0)); p = V((0, 1.88, .12)) + d*.24
            b.limb(p, p+d*h, .055, .004, '#f2cd6a' if i % 2 == 0 else trim, 4)
    else:  # antler crown with leaves
        for x in (-1, 1):
            pts = [V((x*.09, 1.98, .02)), V((x*.27, 2.16, .05)), V((x*.40, 2.42, .03)), V((x*.36, 2.70, 0))]
            for p, q, r in zip(pts, pts[1:], (.042, .034, .026)): b.limb(p, q, r, r*.75, '#d9c7a0')
            for p, q in ((pts[1], (x*.46, 2.2, -.02)), (pts[2], (x*.6, 2.56, .02)), (pts[2], (x*.24, 2.58, -.02)), (pts[1], (x*.2, 2.38, .04))): b.limb(p, q, .026, .005, '#d9c7a0', 4)
            b.blob(.09, (x*.26, 1.5, .05), '#6fa04c', .6, 6); b.blob(.07, (x*.14, 2.0, .08), '#86b55a', .7, 6)
        b.blob(.11, (.24, .12, -.24), '#6fa04c', .6, 6)
    return b
put(statue(0), 'God_A'); put(statue(1), 'God_B')
b = B(90); b.lathe([(.03, -.13), (.12, -.03), (.12, .04), (.03, .15)], 7, ['#fff2c0'], glow=.75); put(b, 'God_Heart')

for k in range(3):  # sea rocks
    b = B(100+k)
    for i in range(4 + k):
        r = b.r.uniform(.3, .75); x, z = b.r.uniform(-.8, .8), b.r.uniform(-.6, .6); h = b.r.uniform(.4, 1.3)*r*1.6
        b.lathe([(r, -.2), (r*.85, h*.45), (r*.45, h)], 6, ['#6b6460', '#948a80', '#8ea566' if i % 2 else '#a59b8e'], (x, 0, z), jit=.16, rot=b.r.random())
    put(b, 'SeaRock_%d' % k)

# ---- export: .glb for the game, .blend with this scene only ----
import os
ROOT = globals().get('ROOT')  # repository root, set by the caller
if ROOT:
    bpy.context.window.scene = sc
    for o in sc.objects: o.location = (0, 0, 0); o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, 'src/assets/models/isles_kit.glb'), export_format='GLB',
        use_active_scene=True, use_selection=True, export_yup=True, export_animations=False, export_texcoords=False,
        export_vertex_color='ACTIVE', export_all_vertex_colors=False)
    for i, o in enumerate(sc.objects): o.location = ((i % 6)*2.6, -(i//6)*2.9, 0)
    bpy.data.libraries.write(os.path.join(ROOT, 'assets/blender/isles_kit.blend'), {sc}, compress=True)
