# Travelux airliner builder for Blender (run inside Blender).
# Builds one narrow-body airliner with a livery into the scene "Plane".
import bpy, bmesh, math, os
from mathutils import Vector as V

DIR = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else \
    r"C:\Users\tafle\OneDrive\Рабочий стол\готовые туры\travelux\earth"

def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i+2], 16)/255 for i in (0, 2, 4)]
    return tuple(((x+0.055)/1.055)**2.4 if x > 0.04045 else x/12.92 for x in c) + (1.0,)

# ---------- parameters ----------
GEO = dict(L=37.6, R=1.98, span=17.0, eng_y=5.75)
LIVERY = dict(
    name="travelux",
    body="#E9ECEE", belly="#B9C0C6",
    tail_bottom="#0C4137", tail_top="#0F7A5E",
    nacelle="#0C4137", wing="#AEB5BB",
    wordmark=True, logo=True,
)
# colour schemes inspired by real liveries (colours only, own TR logo, no airline marks)
LIVERIES = dict(
    lime=(dict(L=40.5, R=1.98, span=17.6, eng_y=5.9),       # S7-like: all-lime body
          dict(name="lime", body="#B9CF22", belly="#A2B81C", radome="#B9CF22",
               tail_bottom="#8EA614", tail_top="#C7DC3A", nacelle="#B9CF22", wing="#AEB5BB",
               wordmark=True, logo=True)),
    sky=(dict(L=34.5, R=1.98, span=16.6, eng_y=5.6),        # KLM-like: sky-blue top, white belly, navy pinstripe
         dict(name="sky", body="#0A9FDB", belly="#F1F3F5", belly_z=(-0.93, -0.97), radome=None,
              cheatline="#0A2A5E", cheatline_z=-1.0, cheatline_h=0.035,
              tail_bottom="#0A86C2", tail_top="#2DB8EC", nacelle="#0A9FDB", wing="#AEB5BB",
              wordmark="wordmark-white.png", logo=True)),
    navy=(dict(L=38.8, R=1.98, span=17.3, eng_y=5.8),       # Lufthansa-like: white body, deep navy tail and engines
          dict(name="navy", body="#F2F3F5", belly="#D9DDE1",
               tail_bottom="#05164D", tail_top="#0D2A78", nacelle="#05164D", wing="#AEB5BB",
               wordmark="wordmark-navy.png", logo=True)),
)

def build(geo=GEO, livery=LIVERY, scene_name="Plane"):
    ps = bpy.data.scenes.get(scene_name) or bpy.data.scenes.new(scene_name)
    bpy.context.window.scene = ps
    col = ps.collection
    # remove previous plane parts in this scene only
    for o in list(col.objects):
        if o.get("tlx_part"):
            bpy.data.objects.remove(o, do_unlink=True)

    def loft(name, rings, cap_start=False, cap_end=False, smooth=True):
        n = len(rings[0]); verts = [tuple(p) for r in rings for p in r]; faces = []
        for i in range(len(rings)-1):
            for j in range(n):
                faces.append((i*n+j, i*n+(j+1) % n, (i+1)*n+(j+1) % n, (i+1)*n+j))
        if cap_start:
            c = len(verts); verts.append(tuple(sum((V(p) for p in rings[0]), V())/n))
            for j in range(n): faces.append((c, (j+1) % n, j))
        if cap_end:
            c = len(verts); verts.append(tuple(sum((V(p) for p in rings[-1]), V())/n)); b = (len(rings)-1)*n
            for j in range(n): faces.append((c, b+j, b+(j+1) % n))
        me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.validate()
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
        for p in me.polygons: p.use_smooth = smooth
        o = bpy.data.objects.new(name, me); col.objects.link(o); o["tlx_part"] = 1
        return o

    def yt(u, t): return 5*t*(0.2969*math.sqrt(max(u, 0))-0.126*u-0.3516*u*u+0.2843*u**3-0.1015*u**4)
    NA = 10
    US = [0.5*(1-math.cos(math.pi*k/NA)) for k in range(NA+1)]
    def section(le, chord, t, xd, td):
        le = V(le); xd = V(xd).normalized(); td = V(td).normalized(); pts = []
        for k in range(NA, -1, -1): u = US[k]; pts.append(le+xd*u*chord+td*yt(u, t)*chord)
        for k in range(1, NA+1): u = US[k]; pts.append(le+xd*u*chord-td*yt(u, t)*chord)
        return pts

    Lf = geo["L"]; R = geo["R"]; k = Lf/37.6
    def rz(s):
        s = s/k
        if s < 7: r = R*math.sqrt(max(1-(1-s/7)**2, 0.0004)); zc = -0.35*(1-s/7)**2
        elif s <= 23: r = R; zc = 0
        else:
            t = (s-23)/14.6; e = t*t*(3-2*t); r = R*(1-e)+0.22*e; zc = (R-r)*0.86
        return r, zc
    SEG = 24
    TOPR = 1.05*R
    def nose(s):
        # airliner nose: blunt radome below, windshield slope above (crease at s=1.6)
        # smooth blend (smooth max) of radome bulb and windshield slope: no hard crease
        rad = -0.35+0.8*math.sqrt(max(0.0, 1-(1-min(s, 1.6)/1.6)**2))
        u = (s-1.6)/4.9
        if u >= 1: slope = TOPR
        elif u >= 0: slope = 0.45+(TOPR-0.45)*(1-(1-u)**2.6)
        else: slope = 0.45+(TOPR-0.45)*2.6/4.9*(s-1.6)
        kk = 0.5; h = max(kk-abs(rad-slope), 0)/kk
        top = max(rad, slope)+h*h*kk/4
        bot = -0.35-(TOPR-0.35)*math.sqrt(max(0.0, 1-(1-s/5.5)**2)) if s < 5.5 else -TOPR
        w = R*math.sqrt(max(0.0004, 1-(1-s/7)**2)) if s < 7 else R
        return (top+bot)/2, w, (top-bot)/2
    st = [0.03, 0.12, 0.3, 0.55, 0.85, 1.2, 1.6, 2.0, 2.5, 3.0, 3.6, 4.3, 5.0, 5.8, 6.6, 7.5, 10, 14, 18, 23, 25, 27, 29, 31, 33, 35, 36.6, 37.6]
    rings = []
    for s in st:
        if s < 7.5: zc, a, b = nose(s)
        else: r, zc = rz(s*k); a = r; b = 1.05*r
        s *= k
        rings.append([V((-s, a*math.cos(2*math.pi*j/SEG), zc+b*math.sin(2*math.pi*j/SEG))) for j in range(SEG)])
    fus = loft("Fuselage", rings, True, True)
    # APU exhaust at tail tip
    r_end, z_end = rz(Lf)
    apu = loft("APU", [[V((-Lf+0.05, 0.19*math.cos(a), z_end+0.19*math.sin(a))) for a in [2*math.pi*j/16 for j in range(16)]],
                       [V((-Lf-0.35, 0.15*math.cos(a), z_end+0.15*math.sin(a))) for a in [2*math.pi*j/16 for j in range(16)]],
                       [V((-Lf-0.35, 0.11*math.cos(a), z_end+0.11*math.sin(a))) for a in [2*math.pi*j/16 for j in range(16)]],
                       [V((-Lf-0.15, 0.10*math.cos(a), z_end+0.10*math.sin(a))) for a in [2*math.pi*j/16 for j in range(16)]]], False, True)

    # wing (right side, mirrored later)
    span = geo["span"]; tw = 0.51; td = 0.096; ws = span/17.0
    def wle(y): return (-13.5*k-(y-1.6)*tw, y, -1.1+(y-1.6)*td)
    W = [(1.2, 7.3, .15), (6.3*ws, 4.3, .13), (12*ws, 2.8, .115), (16.6*ws, 1.6, .10), (17.0*ws, 1.45, .10)]
    wr = [section(wle(y), c, t, (-1, 0, 0), (0, 0, 1)) for y, c, t in W]
    x0, y0, z0 = wle(span)
    wr.append(section((x0-0.25, span+0.22, z0+0.32), 1.2, .10, (-1, 0, 0), (0, -0.6, 1)))
    wr.append(section((x0-0.45, span+0.32, z0+0.85), 0.95, .10, (-1, 0, 0), (0, -1, 0.15)))
    wr.append(section((x0-1.35, span+0.42, z0+2.3), 0.55, .10, (-1, 0, 0), (0, -1, 0.05)))
    wing = loft("Wing", wr, True, True)

    rS, zS = rz(33.3*k)
    def hle(y): return (-32.6*k-(y-0.3)*0.62, y, zS+0.15+(y-0.3)*0.105)
    stab = loft("Stabilizer", [section(hle(0.3), 4.2, .11, (-1, 0, 0), (0, 0, 1)), section(hle(6.4), 1.7, .10, (-1, 0, 0), (0, 0, 1))], True, True)

    r29, z29 = rz(29.0*k); zf = z29+1.05*r29-0.35
    fin = loft("Fin", [section((-28.4*k, 0, zf-0.6), 7.0, .11, (-1, 0, 0), (0, 1, 0)),
                       section((-29.0*k, 0, zf), 6.4, .11, (-1, 0, 0), (0, 1, 0)),
                       section((-29*k-6.3*0.78, 0, zf+6.3), 2.2, .10, (-1, 0, 0), (0, 1, 0))], True, True)

    # ---- engine (high-bypass turbofan) ----
    ey = geo["eng_y"]; lx, _, lz = wle(ey); xf = lx+2.9; cz = lz-1.45
    ES = 24
    def ring(dx, r, n=ES): return [V((xf-dx, ey+r*math.cos(2*math.pi*j/n), cz+r*math.sin(2*math.pi*j/n))) for j in range(n)]
    nprof = [(0.65, 0.84), (0.06, 0.88), (0.0, 0.95), (0.14, 1.03), (0.9, 1.08), (2.3, 1.05), (3.4, 0.92), (3.9, 0.84), (3.93, 0.79), (3.5, 0.77)]
    nac = loft("Nacelle", [ring(dx, r) for dx, r in nprof], True, True)
    nseg = len(nprof)-1
    for p in nac.data.polygons:
        i = p.index
        if i < nseg*ES:
            s = i//ES
            p.material_index = 2 if s == 0 else 1 if s in (1, 2) else 2 if s == 8 else 0
        else:
            p.material_index = 2
    spin = loft("Spinner", [ring(0.22, 0.02, 24), ring(0.32, 0.16, 24), ring(0.45, 0.27, 24), ring(0.6, 0.3, 24)], True, True)
    # fan blades
    bv = []; bf = []
    NB = 24
    for b in range(NB):
        th = 2*math.pi*b/NB
        for (r, beta, ch) in [(0.28, math.radians(55), 0.22), (0.83, math.radians(28), 0.30)]:
            tang = V((0, -math.sin(th), math.cos(th))); rad = V((0, math.cos(th), math.sin(th)))
            cdir = (V((-1, 0, 0))*math.sin(beta) + tang*math.cos(beta)).normalized()
            c = V((xf-0.5, ey, cz)) + rad*r
            bv += [tuple(c-cdir*ch/2), tuple(c+cdir*ch/2)]
        i = b*4; bf.append((i, i+1, i+3, i+2))
    me = bpy.data.meshes.new("FanBlades"); me.from_pydata(bv, [], bf)
    fan = bpy.data.objects.new("FanBlades", me); col.objects.link(fan); fan["tlx_part"] = 1
    core = loft("Core", [ring(3.55, 0.6, 24), ring(4.55, 0.52, 24), ring(4.6, 0.44, 24), ring(5.35, 0.06, 24)], True, True)
    for p in core.data.polygons: p.material_index = 0 if p.index < 24 else 1
    # slim pylon: root buried in the nacelle, smooth aft fairing, top buried in the wing
    pyl = loft("Pylon", [section((xf-0.5, ey, cz+0.7), 3.3, .14, (-1, 0, 0), (0, 1, 0)),
                         section((xf-0.6, ey, cz+1.0), 3.9, .13, (-1, 0, 0), (0, 1, 0)),
                         section((xf-1.0, ey, cz+1.25), 3.9, .12, (-1, 0, 0), (0, 1, 0)),
                         section((lx-0.4, ey, lz-0.05), 3.3, .11, (-1, 0, 0), (0, 1, 0))], True, True)

    # wing-to-body belly fairing
    fr = []
    for i in range(17):
        t = i/16; sfa = (10.2+11.6*t)*k; bump = math.sin(math.pi*t)**0.6
        a = R*(0.55+0.44*bump); b = 0.95+0.42*bump; zc0 = -1.0
        fr.append([V((-sfa, a*math.cos(2*math.pi*j/24), zc0+b*math.sin(2*math.pi*j/24))) for j in range(24)])
    fair = loft("BellyFairing", fr, True, True)
    # flap-track fairings (canoes) under the wing
    canoes = []
    for yy in (4.2, 8.6, 12.2):
        if yy*1.0 > span-2: continue
        cx_, _, cz_ = wle(yy)
        ch = 7.3+(4.3-7.3)*(yy-1.2)/5.1 if yy < 6.3 else 4.3+(1.45-4.3)*(yy-6.3)/(17-6.3)
        x1 = cx_-0.35*ch; L_ = ch*0.95+0.6
        rr = []
        for i, (tt, r_) in enumerate([(0, 0.02), (0.12, 0.14), (0.4, 0.2), (0.75, 0.16), (1.0, 0.02)]):
            rr.append([V((x1-tt*L_, yy+r_*0.8*math.cos(2*math.pi*j/10), cz_-0.12-r_*0.6+r_*math.sin(2*math.pi*j/10))) for j in range(10)])
        canoes.append(loft(f"Canoe{yy}", rr, True, True))

    for o in [wing, stab, nac, pyl, spin, fan, core]+canoes:
        m = o.modifiers.new("Mirror", "MIRROR"); m.use_axis = (False, True, False)
    for o in (fus,):
        s = o.modifiers.new("Sub", "SUBSURF"); s.levels = 1; s.render_levels = 2
    # render-only smoothing (site export uses viewport level 0)
    for o in [nac, spin, pyl, fair]+canoes:
        s = o.modifiers.new("Sub", "SUBSURF"); s.levels = 0; s.render_levels = 2

    # ---------- materials ----------
    def pm(name, col_, met, rough, coat=0.0):
        m = bpy.data.materials.get(name) or bpy.data.materials.new(name); m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = col_; b.inputs["Metallic"].default_value = met
        b.inputs["Roughness"].default_value = rough; b.inputs["Coat Weight"].default_value = coat
        return m
    lv = livery; tag = lv["name"]
    m_wing = pm(f"{tag}_wing", srgb(lv["wing"]), 0.3, 0.35)
    m_nac = pm(f"{tag}_nacelle", srgb(lv["nacelle"]), 0.2, 0.25, 0.6)
    m_lip = pm("plane_lip", srgb("#D8DCE0"), 1.0, 0.15)
    m_dark = pm("plane_dark", srgb("#0A0B0D"), 0.6, 0.45)
    m_blade = pm("plane_blade", srgb("#3A3E44"), 1.0, 0.3)
    m_core = pm("plane_core", srgb("#6E737A"), 1.0, 0.35)
    m_plug = pm("plane_plug", srgb("#3C3F44"), 1.0, 0.4)
    m_body_plain = pm(f"{tag}_body_plain", srgb(lv["body"]), 0.1, 0.22, 0.5)

    def tex_mat(name, kind):
        m = bpy.data.materials.get(name) or bpy.data.materials.new(name); m.use_nodes = True
        nt = m.node_tree; L = nt.links; nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial"); bs = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bs.inputs["Metallic"].default_value = 0.1; bs.inputs["Coat Weight"].default_value = 0.6
        L.new(bs.outputs[0], out.inputs[0])
        tc = nt.nodes.new("ShaderNodeTexCoord"); sp = nt.nodes.new("ShaderNodeSeparateXYZ"); L.new(tc.outputs["Object"], sp.inputs[0])
        X, Y, Z = sp.outputs[0], sp.outputs[1], sp.outputs[2]
        def f(op, *a, clamp=False):
            n = nt.nodes.new("ShaderNodeMath"); n.operation = op; n.use_clamp = clamp
            for i, v in enumerate(a):
                if isinstance(v, (int, float)): n.inputs[i].default_value = v
                else: L.new(v, n.inputs[i])
            return n.outputs[0]
        def mix(fac, a, b):
            n = nt.nodes.new("ShaderNodeMix"); n.data_type = 'RGBA'
            for sock, v in ((0, fac), (6, a), (7, b)):
                if isinstance(v, (int, float)): n.inputs[sock].default_value = v
                elif isinstance(v, tuple): n.inputs[sock].default_value = v
                else: L.new(v, n.inputs[sock])
            return n.outputs[2]
        def decal(img, xc, z0, w, side_only=0.3):
            # planar decal on both sides, reads nose->tail on each side
            sg = f('SIGN', Y)
            u = f('ADD', f('MULTIPLY', f('DIVIDE', f('SUBTRACT', xc, X), w), sg), 0.5)
            h = w*img.size[1]/img.size[0]
            v = f('DIVIDE', f('SUBTRACT', Z, z0), h)
            cv = nt.nodes.new("ShaderNodeCombineXYZ"); L.new(u, cv.inputs[0]); L.new(v, cv.inputs[1])
            ti = nt.nodes.new("ShaderNodeTexImage"); ti.image = img; ti.extension = 'CLIP'; ti.interpolation = 'Cubic'
            L.new(cv.outputs[0], ti.inputs[0])
            a = f('MULTIPLY', ti.outputs["Alpha"], f('GREATER_THAN', f('ABSOLUTE', Y), side_only))
            return ti.outputs["Color"], a
        if kind == "body":
            # passenger windows: rounded ovals, 0.533 m pitch
            p = 0.533
            # overwing exits centred on window positions, so each exit has its window
            EX1 = 7.6+p*14.5; EX2 = 7.6+p*16.5
            inx = f('MULTIPLY', f('LESS_THAN', X, -7.6*k), f('GREATER_THAN', X, -26.8*k))
            cx = f('SUBTRACT', f('FRACT', f('DIVIDE', f('SUBTRACT', X, -7.6*k), p)), 0.5)
            dx = f('MULTIPLY', cx, p)
            ve = f('ADD', f('POWER', f('DIVIDE', f('ABSOLUTE', dx), 0.115), 2.4),
                   f('POWER', f('DIVIDE', f('ABSOLUTE', f('SUBTRACT', Z, 0.62)), 0.165), 2.4))
            side = f('GREATER_THAN', f('ABSOLUTE', Y), 0.8)
            win = f('MULTIPLY', f('MULTIPLY', f('MULTIPLY', f('SUBTRACT', 1.0, ve), 12.0, clamp=True), inx), side, clamp=True)
            # cockpit windshield: one continuous band wrapping the nose, thin posts between panes
            s = f('MULTIPLY', X, -1.0)
            ay = f('ABSOLUTE', Y)
            psi = f('MULTIPLY', f('ARCTAN2', ay, f('SUBTRACT', 3.8*k, s)), 180/math.pi)  # 0 = front, 90 = side
            pn = f('DIVIDE', psi, 100.0)
            zl = f('ADD', 0.52, f('MULTIPLY', pn, 0.03))
            zu = f('SUBTRACT', 1.2, f('MULTIPLY', f('POWER', pn, 2.0), 0.14))
            front = f('LESS_THAN', s, 5.0*k)
            def band(e, emax):
                b1 = f('MULTIPLY', f('GREATER_THAN', Z, f('SUBTRACT', zl, e)), f('LESS_THAN', Z, f('ADD', zu, e)))
                return f('MULTIPLY', f('MULTIPLY', b1, f('LESS_THAN', psi, emax)), front)
            g0 = band(0.0, 102.0)
            def notpost(a, w=1.1): return f('GREATER_THAN', f('ABSOLUTE', f('SUBTRACT', psi, a)), w)
            posts = f('MULTIPLY', f('MULTIPLY', f('GREATER_THAN', psi, 0.9), notpost(34.0)), f('MULTIPLY', notpost(64.0), notpost(87.0)))
            cock = f('MULTIPLY', g0, posts)
            frame = f('SUBTRACT', band(0.035, 103.6), g0, clamp=True)
            # radome seam: curved line just below the windshield, lighter radome
            seam_s = f('ADD', 1.72*k, f('MULTIPLY', f('POWER', f('MAXIMUM', f('DIVIDE', f('SUBTRACT', 0.48, Z), 1.75), 0.0), 1.6), 0.5))
            zok = f('LESS_THAN', Z, 0.5)
            seam = f('MULTIPLY', f('SUBTRACT', 1.0, f('DIVIDE', f('ABSOLUTE', f('SUBTRACT', s, seam_s)), 0.014), clamp=True), zok)
            radome = f('MULTIPLY', f('LESS_THAN', s, seam_s), zok)
            glass = f('MAXIMUM', win, cock)
            # doors: rounded-rectangle seams (metric SDF)
            def rrect(sc, zc, hw, hh, r):
                qx = f('SUBTRACT', f('ABSOLUTE', f('ADD', X, sc*k)), hw-r)
                qy = f('SUBTRACT', f('ABSOLUTE', f('SUBTRACT', Z, zc)), hh-r)
                outd = f('SQRT', f('ADD', f('POWER', f('MAXIMUM', qx, 0.0), 2.0), f('POWER', f('MAXIMUM', qy, 0.0), 2.0)))
                ind = f('MINIMUM', f('MAXIMUM', qx, qy), 0.0)
                return f('SUBTRACT', f('ADD', outd, ind), r)
            def seamline(d, th=0.011): return f('MULTIPLY', f('SUBTRACT', 1.0, f('DIVIDE', f('ABSOLUTE', d), th), clamp=True), side)
            doors = f('MAXIMUM', f('MAXIMUM', seamline(rrect(5.2, 0.16, 0.41, 0.93, 0.17)), seamline(rrect(29.0, 0.35, 0.38, 0.9, 0.16))),
                      f('MAXIMUM', seamline(rrect(EX1, 0.5, 0.25, 0.48, 0.12)), seamline(rrect(EX2, 0.5, 0.25, 0.48, 0.12))))
            # small round window in the front door
            dwin = f('MULTIPLY', f('LESS_THAN', f('SQRT', f('ADD', f('POWER', f('ADD', X, 5.2*k), 2.0), f('POWER', f('SUBTRACT', Z, 0.72), 2.0))), 0.1), side)
            glass = f('MAXIMUM', glass, dwin)
            mr = nt.nodes.new("ShaderNodeMapRange"); L.new(Z, mr.inputs[0]); mr.inputs[1].default_value, mr.inputs[2].default_value = lv.get("belly_z", (-0.75, -1.05))
            base = mix(mr.outputs[0], srgb(lv["body"]), srgb(lv["belly"]))
            if lv.get("radome", "#C9CED3"):
                base = mix(f('MULTIPLY', radome, 0.35), base, srgb(lv.get("radome", "#C9CED3")))
            if lv.get("cheatline"):
                cl = f('MULTIPLY', f('LESS_THAN', f('ABSOLUTE', f('SUBTRACT', Z, lv["cheatline_z"])), lv["cheatline_h"]), side)
                base = mix(cl, base, srgb(lv["cheatline"]))
            if lv.get("wordmark"):
                img = bpy.data.images.load(os.path.join(DIR, "livery", lv["wordmark"] if isinstance(lv["wordmark"], str) else "wordmark.png"), check_existing=True)
                img.reload()
                c, a = decal(img, -9.75*k, -0.86, 7.0)
                base = mix(a, base, c)
            # subtle skin panel seams: fuselage section joints + longitudinal lap joints
            pan = None
            for sj in (6.6, 9.9, 13.2, 21.6, 24.9, 28.2, 31.4):
                ln = f('SUBTRACT', 1.0, f('DIVIDE', f('ABSOLUTE', f('ADD', X, sj*k)), 0.007), clamp=True)
                pan = ln if pan is None else f('MAXIMUM', pan, ln)
            lap = f('MAXIMUM', f('SUBTRACT', 1.0, f('DIVIDE', f('ABSOLUTE', f('SUBTRACT', Z, 1.48)), 0.007), clamp=True),
                    f('SUBTRACT', 1.0, f('DIVIDE', f('ABSOLUTE', f('ADD', Z, 1.3)), 0.007), clamp=True))
            lap = f('MULTIPLY', lap, f('MULTIPLY', f('LESS_THAN', X, -6.0*k), f('GREATER_THAN', X, -32.0*k)))
            pan = f('MAXIMUM', pan, lap)
            base = mix(f('MULTIPLY', pan, 0.18), base, srgb("#6C747B"))
            base = mix(f('MULTIPLY', doors, 0.75), base, srgb("#5E666E"))
            base = mix(f('MULTIPLY', seam, 0.6), base, srgb("#7D858C"))
            base = mix(frame, base, srgb("#1B2026"))
            base = mix(glass, base, srgb("#05080B"))
            L.new(base, bs.inputs["Base Color"])
            # roughness: soft large-scale variation on paint, glossy glass
            nz = nt.nodes.new("ShaderNodeTexNoise"); L.new(tc.outputs["Object"], nz.inputs["Vector"])
            nz.inputs["Scale"].default_value = 0.35; nz.inputs["Detail"].default_value = 4
            pr = nt.nodes.new("ShaderNodeMapRange"); L.new(nz.outputs["Fac"], pr.inputs[0]); pr.inputs[3].default_value = 0.14; pr.inputs[4].default_value = 0.3
            rough = f('ADD', f('MULTIPLY', pr.outputs[0], f('SUBTRACT', 1.0, glass)), f('MULTIPLY', glass, 0.04))
            L.new(rough, bs.inputs["Roughness"])
            # seams slightly recessed
            bump = nt.nodes.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.25; bump.inputs["Distance"].default_value = 0.004
            L.new(f('MAXIMUM', f('MULTIPLY', pan, -1.0), f('MULTIPLY', doors, -1.0)), bump.inputs["Height"]); L.new(bump.outputs[0], bs.inputs["Normal"])
        elif kind == "wing":
            # slat / flap / aileron seams from chord fraction
            ay = f('ABSOLUTE', Y)
            xle = f('SUBTRACT', -13.5*k, f('MULTIPLY', f('SUBTRACT', ay, 1.6), 0.51))
            d = f('SUBTRACT', xle, X)
            c1 = nt.nodes.new("ShaderNodeMapRange"); L.new(ay, c1.inputs[0]); c1.inputs[1].default_value = 1.2; c1.inputs[2].default_value = 6.3; c1.inputs[3].default_value = 7.3; c1.inputs[4].default_value = 4.3
            c2 = nt.nodes.new("ShaderNodeMapRange"); L.new(ay, c2.inputs[0]); c2.inputs[1].default_value = 6.3; c2.inputs[2].default_value = 17.0; c2.inputs[3].default_value = 4.3; c2.inputs[4].default_value = 1.45
            ch = f('ADD', f('MULTIPLY', c1.outputs[0], f('LESS_THAN', ay, 6.3)), f('MULTIPLY', c2.outputs[0], f('GREATER_THAN', ay, 6.3)))
            fr_ = f('DIVIDE', d, ch)
            def cl(v, w): return f('SUBTRACT', 1.0, f('DIVIDE', f('ABSOLUTE', v), w), clamp=True)
            inspan = f('MULTIPLY', f('GREATER_THAN', ay, 2.2), f('LESS_THAN', ay, span-0.4))
            slat = f('MULTIPLY', cl(f('SUBTRACT', d, f('MULTIPLY', ch, 0.13)), 0.012), inspan)
            flap = f('MULTIPLY', cl(f('SUBTRACT', d, f('MULTIPLY', ch, 0.72)), 0.012), inspan)
            spanl = None
            for yy in (6.3, 11.6, 15.2):
                v = f('MULTIPLY', cl(f('SUBTRACT', ay, yy), 0.012), f('GREATER_THAN', fr_, 0.72))
                spanl = v if spanl is None else f('MAXIMUM', spanl, v)
            lines = f('MAXIMUM', f('MAXIMUM', slat, flap), spanl)
            lead = f('MULTIPLY', f('LESS_THAN', fr_, 0.13), inspan)
            base = mix(f('MULTIPLY', lead, 0.6), srgb(lv["wing"]), srgb("#C9CED3"))
            base = mix(f('MULTIPLY', lines, 0.5), base, srgb("#5E666E"))
            L.new(base, bs.inputs["Base Color"])
            bs.inputs["Metallic"].default_value = 0.35; bs.inputs["Coat Weight"].default_value = 0.0
            nz = nt.nodes.new("ShaderNodeTexNoise"); L.new(tc.outputs["Object"], nz.inputs["Vector"]); nz.inputs["Scale"].default_value = 0.6
            pr = nt.nodes.new("ShaderNodeMapRange"); L.new(nz.outputs["Fac"], pr.inputs[0]); pr.inputs[3].default_value = 0.25; pr.inputs[4].default_value = 0.42
            L.new(pr.outputs[0], bs.inputs["Roughness"])
            bump = nt.nodes.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.3; bump.inputs["Distance"].default_value = 0.004
            L.new(f('MULTIPLY', lines, -1.0), bump.inputs["Height"]); L.new(bump.outputs[0], bs.inputs["Normal"])
        else:  # fin
            mr = nt.nodes.new("ShaderNodeMapRange"); L.new(Z, mr.inputs[0]); mr.inputs[1].default_value = zf; mr.inputs[2].default_value = zf+6.3
            base = mix(mr.outputs[0], srgb(lv["tail_bottom"]), srgb(lv["tail_top"]))
            if lv.get("logo"):
                img = bpy.data.images.load(os.path.join(DIR, "livery", "tr-logo.png"), check_existing=True)
                c, a = decal(img, -29.0*k-3.0*0.78-2.15, zf+1.38, 4.8, side_only=0.0)
                base = mix(a, base, c)
            L.new(base, bs.inputs["Base Color"]); bs.inputs["Roughness"].default_value = 0.22
        return m

    m_body = tex_mat(f"{tag}_body", "body")
    m_fin = tex_mat(f"{tag}_fin", "fin")

    def setm(o, mats):
        o.data.materials.clear()
        for m in mats: o.data.materials.append(m)
    m_wingtex = tex_mat(f"{tag}_wingtex", "wing")
    m_belly = pm(f"{tag}_belly", srgb(lv["belly"]), 0.1, 0.25, 0.4)
    setm(fus, [m_body]); setm(apu, [m_core]); setm(wing, [m_wingtex]); setm(stab, [m_wing]); setm(fin, [m_fin])
    setm(fair, [m_belly])
    for c_ in canoes: setm(c_, [m_wing])
    setm(nac, [m_nac, m_lip, m_dark]); setm(spin, [m_dark]); setm(fan, [m_blade]); setm(core, [m_core, m_plug]); setm(pyl, [m_nac])

    root = bpy.data.objects.get("Airliner") or bpy.data.objects.new("Airliner", None)
    if root.name not in col.objects: col.objects.link(root)
    for o in [fus, apu, wing, stab, fin, nac, spin, fan, core, pyl, fair]+canoes: o.parent = root
    return root

if __name__ == "__main__":
    build()
