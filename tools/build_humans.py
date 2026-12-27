#!/usr/bin/env python3
"""Builds the game's characters from the MakeHuman base mesh (CC0 assets).

  tools/build_humans.py MAKEHUMAN_CHECKOUT

Output, in web/assets/models:
  human_m.json/.bin, human_f.json/.bin   skinned parts, bones, face morphs
  skin_m.webp, skin_f.webp               painted skin texture (UV of the base)

The base mesh is morphed to an adult body, reduced to a game skeleton and split
into parts. Clothing is derived from the body: smoothed so that anatomy does not
show through, pushed out along the normals, and creased around the joints.
Needs numpy, scipy, opencv-python-headless and fast-simplification.
"""
import json, pathlib, sys
import numpy as np, cv2
import scipy.sparse as sp
from scipy.spatial import cKDTree
import fast_simplification

DATA = pathlib.Path(sys.argv[1]) / "makehuman" / "data"
OUT = pathlib.Path(__file__).resolve().parent.parent / "web" / "assets" / "models"
S = 0.1  # decimetres -> metres

# game bone -> (parent, MakeHuman joint for its origin)
BONES = [("hips", None, "root____head"), ("spine", "hips", "spine04____head"), ("chest", "spine", "spine02____head"),
         ("neck", "chest", "neck01____head"), ("head", "neck", "head____head"), ("jaw", "head", "jaw____head")]
FINGERS = ["thumb", "index", "middle", "ring", "pinky"]
for s in "LR":
    BONES += [(f"clav{s}", "chest", f"clavicle.{s}____head"), (f"uarm{s}", f"clav{s}", f"upperarm01.{s}____head"),
              (f"farm{s}", f"uarm{s}", f"lowerarm01.{s}____head"), (f"hand{s}", f"farm{s}", f"wrist.{s}____head")]
    for i, f in enumerate(FINGERS, 1):
        for j in (1, 2, 3):
            BONES.append((f"{f}{j}{s}", f"hand{s}" if j == 1 else f"{f}{j-1}{s}", f"finger{i}-{j}.{s}____head"))
    BONES += [(f"thigh{s}", "hips", f"upperleg01.{s}____head"), (f"shin{s}", f"thigh{s}", f"lowerleg01.{s}____head"),
              (f"foot{s}", f"shin{s}", f"foot.{s}____head"), (f"toe{s}", f"foot{s}", f"toe3-1.{s}____head")]
NAMES = [b[0] for b in BONES]

def game_bone(mh):
    b, _, s = mh.partition(".")
    if b.startswith("finger"): return f"{FINGERS[int(b[6]) - 1]}{b[8]}{s}"
    if b.startswith("toe"): return "toe" + s
    for k, v in dict(clavicle="clav", shoulder01="clav", upperarm="uarm", lowerarm="farm", wrist="hand", metacarpal="hand",
                     upperleg="thigh", lowerleg="shin", foot="foot").items():
        if b.startswith(k): return v + s
    if b.startswith("pelvis") or b in ("root", "spine05"): return "hips"
    if b in ("spine04", "spine03"): return "spine"
    if b in ("spine02", "spine01", "breast"): return "chest"
    if b.startswith("neck"): return "neck"
    if b == "jaw" or b.startswith("tongue") or b in ("special04", "oris01", "oris02", "oris06", "oris07"): return "jaw"
    return "head"

def load_obj():
    v, vt, faces, group = [], [], {}, None
    for l in open(DATA / "3dobjs" / "base.obj"):
        t = l.split()
        if not t: continue
        if t[0] == "v": v.append([float(x) for x in t[1:4]])
        elif t[0] == "vt": vt.append([float(x) for x in t[1:3]])
        elif t[0] == "g": group = t[1]
        elif t[0] == "f": faces.setdefault(group, []).append([[int(i) - 1 for i in p.split("/")[:2]] for p in t[1:]])
    return np.array(v), np.array(vt), faces

def target(name, n):
    d = np.zeros((n, 3))
    for l in open(DATA / "targets" / (name + ".target")):
        if l[0] != "#" and l.strip():
            i, x, y, z = l.split()
            d[int(i)] = float(x), float(y), float(z)
    return d

def tris(quads): return np.array([t for q in quads for t in ([q[0], q[1], q[2]], [q[0], q[2], q[3]])])

def normals(v, f):
    n = np.zeros_like(v)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

def laplacian(n, f):
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    a = sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n))
    a = ((a + a.T) > 0).astype(float).tocsr()
    return sp.diags(1 / np.maximum(np.asarray(a.sum(1)).ravel(), 1)) @ a

def smooth(v, f, it, k=.6):
    L = laplacian(len(v), f)
    for _ in range(it): v = v + k * (L @ v - v)
    return v

def hem(v, f, it=30, k=.5):
    """straightens the open edges of a cloth part"""
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1)
    u, c = np.unique(e, axis=0, return_counts=True); b = u[c == 1]
    n = len(v); a = sp.coo_matrix((np.ones(len(b)), (b[:, 0], b[:, 1])), (n, n)); a = ((a + a.T) > 0).astype(float).tocsr()
    d = np.asarray(a.sum(1)).ravel(); on = d > 0; L = sp.diags(1 / np.maximum(d, 1)) @ a
    v = v.copy()
    for _ in range(it): v[on] += k * ((L @ v) - v)[on]
    # let the neighbours follow so that the edge does not fold
    ring = np.zeros(n, bool); ring[np.unique(f[on[f].any(1)])] = True; ring &= ~on; A = laplacian(n, f)
    for _ in range(6): v[ring] += .5 * ((A @ v) - v)[ring]
    return v

def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

def noise(p, seed):
    """cheap smooth 3D noise from a few random plane waves, about -1..1"""
    r = np.random.default_rng(seed); o = 0
    for _ in range(7):
        d = r.normal(size=3); d /= np.linalg.norm(d)
        o = o + np.sin(p @ d * r.uniform(.7, 1.5) * 6.28 + r.uniform(0, 6.28))
    return o / 3.2

class Build:
    def __init__(s, sex):
        s.sex = sex
        s.v0, s.vt, s.groups = load_obj()
        n = len(s.v0)
        m = "male" if sex == "m" else "female"
        mix = {f"macrodetails/universal-{m}-young-averagemuscle-averageweight": .45,
               f"macrodetails/universal-{m}-young-maxmuscle-averageweight": .55,
               f"macrodetails/caucasian-{m}-young": 1.0, "head/head-age-incr": .25 if sex == "m" else .05}
        if sex == "m": mix.update({"chin/chin-width-incr": .35, "head/head-square": .3, "chin/chin-prominent-incr": .25})
        else: mix.update({"head/head-oval": .3})
        for k, w in mix.items(): s.v0 = s.v0 + w * target(k, n)
        skel = json.load(open(DATA / "rigs" / "default.mhskel"))
        s.joint = {k: s.v0[i].mean(0) for k, i in skel["joints"].items()}
        W = np.zeros((n, len(BONES)))
        for mh, lst in json.load(open(DATA / "rigs" / "default_weights.mhw"))["weights"].items():
            a = np.array(lst); np.add.at(W[:, NAMES.index(game_bone(mh))], a[:, 0].astype(int), a[:, 1])
        s.W = W / np.maximum(W.sum(1, keepdims=True), 1e-9)
        q = np.array([[c[0] for c in f] for f in s.groups["body"]])
        ground = s.v0[np.unique(q)][:, 1].min()
        s.fix = lambda p: (p - [0, ground, 0]) * S
        s.v = s.fix(s.v0)
        s.J = {b: s.fix(s.joint[j]) for b, _, j in BONES}
        s.J["headTop"] = s.v[np.unique(q)][:, 1].max() * np.array([0, 1, 0]) + [0, 0, s.J["head"][2]]
        s.q = q
        s.quv = np.array([[c[1] for c in f] for f in s.groups["body"]])
        s.f = tris(q); s.n = normals(s.v, s.f)
        s.bin, s.parts = bytearray(), {}

    def w(s, *names): return sum(s.W[:, i] for i, k in enumerate(NAMES) if k.startswith(names))

    def arr(s, a, dt):
        while len(s.bin) % 4: s.bin.append(0)
        o = len(s.bin); s.bin.extend(np.asarray(a, dt).tobytes()); return o

    def part(s, name, v, W, f, uv=None, morphs=None, col=None):
        used = np.unique(f); re = np.full(len(v), -1); re[used] = np.arange(len(used))
        v, W, f = v[used], W[used], re[f]
        nr = normals(v, f)
        si = np.argsort(-W, 1)[:, :4]; sw = np.take_along_axis(W, si, 1); sw /= np.maximum(sw.sum(1, keepdims=True), 1e-9)
        sw8 = np.round(sw * 255).astype(int); sw8[:, 0] += 255 - sw8.sum(1)
        p = dict(verts=len(v), index=len(f) * 3, pos=s.arr(v, "<f4"), nor=s.arr(np.round(nr * 32767), "<i2"),
                 si=s.arr(si, "u1"), sw=s.arr(sw8, "u1"), idx=s.arr(f.ravel(), "<u2"))
        if uv is not None: p["uv"] = s.arr(uv[used], "<f4")
        if col is not None: p["col"] = s.arr(np.clip(col[used] * 255, 0, 255), "u1")
        if morphs: p["morphs"] = {k: s.arr(d[used] * S, "<f4") for k, d in morphs.items()}
        s.parts[name] = p
        print(f"  {name}: {len(v)} vertices, {len(f)} triangles")

    def split_uv(s, sel):
        """body faces with UV seams split: returns vertex map, uv, triangles"""
        key, vm, uv, q2 = {}, [], [], []
        for a, b in zip(s.q[sel], s.quv[sel]):
            r = []
            for i, j in zip(a, b):
                if (i, j) not in key: key[(i, j)] = len(vm); vm.append(i); uv.append(s.vt[j])
                r.append(key[(i, j)])
            q2.append(r)
        return np.array(vm), np.array(uv), tris(q2)

    def cloth(s, v, amount, seed):
        """creases: strong near elbows, knees, hips and boot tops"""
        o = np.zeros(len(v))
        for b, r in (("farm", .13), ("shin", .16), ("thigh", .16), ("foot", .2), ("uarm", .12), ("hand", .12)):
            for x in "LR": o = np.maximum(o, np.exp(-(np.linalg.norm(v - s.J[b + x], axis=1) / r) ** 2))
        o = np.maximum(o, .75 * np.exp(-((v[:, 1] - s.J["spine"][1]) / .1) ** 2))
        p = v * [16, 34, 16]
        a = 1 - np.abs(noise(p, seed)); b = 1 - np.abs(noise(p * 1.9 + 7, seed + 1))
        return amount * (.35 + o) * (a ** 2 * .7 + b ** 2 * .3)

    def run(s):
        v, W, f = s.v, s.W, s.f
        whead, whand = s.w("head", "jaw", "neck"), s.w("hand", "thumb", "index", "middle", "ring", "pinky")
        wfoot = s.w("foot", "toe")
        qm = lambda w: w[s.q].mean(1)
        n = len(v)
        # --- skin parts -----------------------------------------------------
        lm = {k: target("expression/units/caucasian/" + t, n) for k, t in dict(
            blinkL="eye-left-closure", blinkR="eye-right-closure", open="mouth-open", smile="mouth-corner-puller", wide="mouth-retraction", purse="mouth-pursing").items()}
        morphs = dict(blink=lm["blinkL"] + lm["blinkR"], open=lm["open"], smile=lm["smile"], purse=lm["purse"],
                      frown=target("expression/units/caucasian/eyebrows-left-down", n) + target("expression/units/caucasian/eyebrows-right-down", n))
        sel = qm(whead) > .3
        vm, uv, hf = s.split_uv(sel)
        s.part("head", v[vm], W[vm], hf, uv, {k: d[vm] for k, d in morphs.items()})
        for g, nm in (("helper-upper-teeth", "teethU"), ("helper-lower-teeth", "teethL"), ("helper-tongue", "tongue")):
            t = tris([[c[0] for c in q] for q in s.groups[g]])
            Wt = np.zeros_like(W); Wt[:, NAMES.index("head" if nm == "teethU" else "jaw")] = 1
            s.part(nm, v, Wt, t, morphs=dict(open=lm["open"]) if nm != "teethU" else None)
        eyes = {}
        for x, g in (("L", "helper-l-eye"), ("R", "helper-r-eye")):
            p = v[np.unique([[c[0] for c in q] for q in s.groups[g]])]
            c = (p.max(0) + p.min(0)) / 2; eyes[x] = dict(c=c.tolist(), r=float((p.max(0) - p.min(0)).max() / 2))
        sel = qm(whand) > .45
        vm, uv, gf = s.split_uv(sel)
        s.part("hands", v[vm], W[vm], gf, uv)
        gl = s.n * (.0022 + .0012 * noise(v * 60, 3)[:, None])
        s.part("gloves", v + gl, W, tris(s.q[qm(whand) > .22]))
        # --- uniform --------------------------------------------------------
        body = tris(s.q[(qm(whead) < .75) & (qm(whand) < .6) & (qm(wfoot) < .7)])
        sm = smooth(v, f, 14)
        smn = normals(sm, f)
        limb = s.w("thigh", "shin", "uarm", "farm")
        loose = .010 + .012 * limb
        low = np.clip((s.J["shinL"][1] - v[:, 1]) / .3, 0, 1) * s.w("shin")
        loose = loose + .012 * low + .012 * s.w("hips", "spine")
        # trouser legs are tucked into the boots
        tuck = 1 - .85 * sstep(s.J["footL"][1] + .125, s.J["footL"][1] + .06, v[:, 1]) * s.w("shin", "foot")
        loose = loose * tuck
        # sleeves and trouser legs keep their volume where smoothing shrank them
        un = sm + smn * (loose + np.linalg.norm(sm - v, axis=1) * .8 * tuck + s.cloth(v, .013, 11) * tuck)[:, None]
        un = hem(smooth(un, body, 1, .35), body)
        s.part("uniform", un, W, body)
        suit = sm + smn * (.007 + .008 * limb + np.linalg.norm(sm - v, axis=1) * .8 * tuck + s.cloth(v, .010, 23) * tuck)[:, None]
        s.part("suit", hem(smooth(suit, body, 1, .35), body), W, body)
        # --- boots ----------------------------------------------------------
        top = s.J["footL"][1] + .13
        bq = s.q[(v[s.q][:, :, 1].mean(1) < top) & (qm(s.w("shin", "foot", "toe")) > .5)]
        bf = tris(bq)
        bv = smooth(v, bf, 45, .7); bn = normals(bv, bf)
        bv = bv + bn * (.012 + np.linalg.norm(bv - v, axis=1) * .55)[:, None]
        # below the ankle the shape is a boot, not a foot: every vertex moves
        # along its ray from the centre line onto a boot shaped cross-section
        for x in "LR":
            J, T = s.J["foot" + x], s.J["toe" + x]; m = (np.sign(v[:, 0]) == np.sign(J[0])) & (v[:, 1] < J[1] + .06)
            z0, z1 = v[m & (v[:, 1] < .05)][:, 2].min() - .012, v[m][:, 2].max() + .012
            t = np.clip((bv[:, 2] - z0) / (z1 - z0), 0, 1)
            cxx = J[0] + (T[0] - J[0]) * np.clip((bv[:, 2] - J[2]) / (T[2] - J[2]), -.4, 1.35)
            hw = np.interp(t, [0, .06, .2, .45, .7, .88, .97, 1], [.018, .034, .040, .042, .051, .047, .031, .012])
            top_y = np.interp(t, [0, .1, .3, .42, .55, .7, .88, .97, 1], [.07, .14, .17, .150, .112, .086, .068, .052, .034])
            cyy = top_y * .42; d = np.c_[bv[:, 0] - cxx, bv[:, 1] - cyy]
            up = d[:, 1] > 0; ry = np.where(up, top_y - cyy, cyy + .004)
            rad = 1 / np.maximum((np.abs(d[:, 0] / hw) ** 2.6 + np.abs(d[:, 1] / ry) ** 2.6) ** (1 / 2.6), 1e-6)
            k = (sstep(J[1] + .035, J[1] - .012, v[:, 1]) * m); k = np.where(bv[:, 2] > J[2] + .06, m.astype(float), k)
            new = np.c_[cxx + d[:, 0] * rad, cyy + d[:, 1] * rad, bv[:, 2]]
            bv = bv * (1 - k[:, None]) + new * k[:, None]
        bv = hem(smooth(bv, bf, 2, .5), bf)
        sole = sstep(.030, .010, bv[:, 1])[:, None]
        cx = np.where(v[:, :1] > 0, s.J["footL"][0], s.J["footR"][0])
        bv = bv * (1 - sole) + (np.c_[bv[:, 0] * 1.0, np.full(n, -.004), bv[:, 2]]) * sole
        bv[:, 0] += (bv[:, 0] - cx[:, 0]) * sole[:, 0] * .10
        lace = np.exp(-(np.abs(v[:, 0] - cx[:, 0]) / .02) ** 2) * (v[:, 2] > s.J["footL"][2]) * (np.sin(v[:, 1] * 420) * .5 + .5) * .004
        bv[:, 2] += lace
        col = np.where(bv[:, 1:2] < .022, .45, 1.) * np.ones((1, 3))
        s.part("boots", bv, W, bf, col=np.c_[col, np.ones(n)])
        # --- body armour ----------------------------------------------------
        cy0, cy1 = s.J["spine"][1] - .01, s.J["neck"][1] + .012
        arm = s.w("uarm", "farm", "hand")
        yq = v[s.q][:, :, 1].mean(1)
        vq = (yq > cy0) & (yq < cy1) & (qm(arm) < .28) & (qm(whead) < .25) & (np.abs(v[s.q][:, :, 0]).mean(1) < abs(s.J["uarmL"][0]) * 1.02)
        vf = tris(s.q[vq])
        vv = smooth(v, f, 40); vn = normals(vv, f)
        vv = vv + vn * (.036 + np.linalg.norm(vv - v, axis=1) * .8)[:, None]
        WV = W.copy(); keep = [NAMES.index(k) for k in ("hips", "spine", "chest")]
        WV[:, :] = 0; WV[:, keep] = W[:, keep]; WV[:, keep[2]] += 1 - WV.sum(1)
        vv = hem(vv, vf, 40)
        s.part("vest", vv, WV, vf)
        # --- head gear ------------------------------------------------------
        hv = v[np.unique(hf if False else s.q[qm(whead) > .3])]
        skull = hv[hv[:, 1] > eyes["L"]["c"][1] + .02]
        c = np.array([0, eyes["L"]["c"][1] + .005, (skull[:, 2].max() + skull[:, 2].min()) / 2])
        R = np.array([np.abs(skull[:, 0]).max(), skull[:, 1].max() - c[1], (skull[:, 2].max() - skull[:, 2].min()) / 2])
        head_i = NAMES.index("head")
        def shell(name, grow, edge, th=.006, rim=0, nu=72, nv=26, ear=0):
            a = np.linspace(0, 2 * np.pi, nu, endpoint=False)          # 0 = front
            t = np.linspace(0, 1, nv)
            lo = edge(a)
            P = []
            for g in (0, -th):
                for ti in t:
                    el = np.pi / 2 + (lo - np.pi / 2) * ti
                    rr = R + grow + g
                    bump = ear * np.exp(-((np.abs(np.abs(((a + np.pi) % (2 * np.pi)) - np.pi) - 1.65)) / .33) ** 2) * sstep(.55, .85, ti)
                    flare = rim * sstep(.86, 1, ti)
                    P.append(np.c_[(rr[0] + bump + flare) * np.cos(el) * np.sin(a), rr[1] * np.sin(el), (rr[2] + flare) * np.cos(el) * np.cos(a)] + c)
            P = np.concatenate(P); F = []
            idx = lambda k, i, j: k * nv * nu + i * nu + j % nu
            for i in range(nv - 1):
                for j in range(nu):
                    a_, b_, c_, d_ = idx(0, i, j), idx(0, i + 1, j), idx(0, i + 1, j + 1), idx(0, i, j + 1)
                    F += [[a_, b_, c_], [a_, c_, d_]]
                    a_, b_, c_, d_ = idx(1, i, j), idx(1, i + 1, j), idx(1, i + 1, j + 1), idx(1, i, j + 1)
                    F += [[a_, c_, b_], [a_, d_, c_]]
            for j in range(nu):
                a_, b_, c_, d_ = idx(0, nv - 1, j), idx(1, nv - 1, j), idx(1, nv - 1, j + 1), idx(0, nv - 1, j + 1)
                F += [[a_, b_, c_], [a_, c_, d_]]
            W1 = np.zeros((len(P), len(NAMES))); W1[:, head_i] = 1
            uv = np.stack(np.broadcast_arrays(a[None, None] / 6.2832 * 3, t[None, :, None] * 1.2 + np.array([0, 2])[:, None, None]), -1).reshape(-1, 2)
            s.part(name, P, W1, np.array(F), uv)
        side = lambda a: np.abs(((a + np.pi) % (2 * np.pi)) - np.pi)
        # combat helmet: high at the brow, cut over the ears, low at the nape
        shell("helmet", np.array([.021, .024, .022]), lambda a: .34 - .42 * sstep(.75, 1.25, side(a)) - .22 * sstep(1.9, 2.5, side(a)), rim=.004, ear=.010)
        # pilot helmet: covers ears and nape, brow line open
        shell("pilothelmet", np.array([.026, .027, .026]), lambda a: .32 - 1.12 * sstep(.62, 1.05, side(a)) - .05 * sstep(2.2, 2.8, side(a)), th=.010, rim=.003, ear=.012)
        # cloth hood under helmets: closed face except a slit for the eyes
        ey = eyes["L"]["c"][1]
        hq = s.q[qm(whead) > .3]; cen = v[hq].mean(1)
        slit = (np.abs(cen[:, 1] - ey - .004) < .021) & (cen[:, 2] > eyes["L"]["c"][2] - .03) & (np.abs(cen[:, 0]) < .062)
        inner = cen[:, 2] < s.J["jaw"][2] - .5
        front = s.n[hq].mean(1)
        bm = tris(hq[~slit & ~inner])
        bvv = smooth(v, tris(hq), 6, .6)
        s.part("hood", hem(bvv + normals(bvv, tris(hq)) * (.0045 + np.linalg.norm(bvv - v, axis=1) * .9 + s.cloth(v, .002, 5))[:, None], bm, 12), W, bm)
        # --- battlefield level of detail -------------------------------------
        lod_v, lod_W, lod_f, lod_c = [], [], [], []
        def add(vv, WW, ff, color):
            u = np.unique(ff); re = np.full(len(vv), -1); re[u] = np.arange(len(u))
            a, b = fast_simplification.simplify(vv[u].astype(np.float32), re[ff].astype(np.int32), target_reduction=max(0, 1 - color[3] / len(ff)))
            i = cKDTree(vv[u]).query(a)[1]
            o = sum(len(x) for x in lod_v)
            lod_v.append(a); lod_W.append(WW[u][i]); lod_f.append(b + o); lod_c.append(np.tile(color[:3] + (1,), (len(a), 1)))
        # vertex colours are part ids the game turns into paint: r=cloth g=gear b=skin/boots
        add(un, W, body, (1, 0, 0, 760)); add(bv, W, bf, (0, 0, .25, 130)); add(vv, WV, vf, (0, 1, 0, 200))
        add(v, W, tris(s.q[qm(whand) > .45]), (0, 0, .5, 150)); add(bvv, W, tris(s.q[qm(whead) > .3]), (0, 0, 1, 170))
        hs = s.parts["helmet"]; hp = np.frombuffer(bytes(s.bin[hs["pos"]:hs["pos"] + hs["verts"] * 12]), "<f4").reshape(-1, 3)
        hi = np.frombuffer(bytes(s.bin[hs["idx"]:hs["idx"] + hs["index"] * 2]), "<u2").reshape(-1, 3)
        WH = np.zeros((len(hp), len(NAMES))); WH[:, head_i] = 1
        outer = hi[(hi < 72 * 26).all(1)]
        add(hp, WH, outer, (0, .6, 0, 150))
        s.part("lod", np.concatenate(lod_v), np.concatenate(lod_W), np.concatenate(lod_f), col=np.concatenate(lod_c))
        # --- write ----------------------------------------------------------
        meta = dict(bones=[dict(name=b, parent=NAMES.index(p) if p else -1, pos=[round(float(x), 5) for x in s.J[b]]) for b, p, _ in BONES],
                    parts=s.parts, eyes=eyes, skull=dict(c=c.tolist(), r=R.tolist()), headTop=float(s.J["headTop"][1]))
        OUT.mkdir(parents=True, exist_ok=True)
        (OUT / f"human_{s.sex}.bin").write_bytes(s.bin)
        (OUT / f"human_{s.sex}.json").write_text(json.dumps(meta, separators=(",", ":")))
        print(f"  human_{s.sex}.bin {len(s.bin) // 1024} KB")
        s.paint(eyes, c, R)

    def paint(s, eyes, c, R, N=1024):
        """skin texture: every texel knows its 3D position, so features are painted in space"""
        P = np.zeros((N, N, 3), np.float32); M = np.zeros((N, N), np.uint8)
        whead = s.w("head", "jaw", "neck", "hand", "thumb", "index", "middle", "ring", "pinky")
        for q, u in zip(s.q, s.quv):
            if whead[q].mean() < .2: continue
            uv = s.vt[u] * [N, -N] + [0, N]
            for t in ((0, 1, 2), (0, 2, 3)):
                a, p = uv[list(t)], s.v[q[list(t)]]
                x0, y0 = np.maximum(np.floor(a.min(0)).astype(int) - 1, 0); x1, y1 = np.minimum(np.ceil(a.max(0)).astype(int) + 2, N)
                X, Y = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
                d = (a[1, 1] - a[2, 1]) * (a[0, 0] - a[2, 0]) + (a[2, 0] - a[1, 0]) * (a[0, 1] - a[2, 1])
                if abs(d) < 1e-9: continue
                l0 = ((a[1, 1] - a[2, 1]) * (X - a[2, 0]) + (a[2, 0] - a[1, 0]) * (Y - a[2, 1])) / d
                l1 = ((a[2, 1] - a[0, 1]) * (X - a[2, 0]) + (a[0, 0] - a[2, 0]) * (Y - a[2, 1])) / d
                l2 = 1 - l0 - l1; ok = (l0 > -.15) & (l1 > -.15) & (l2 > -.15) & ((M[y0:y1, x0:x1] == 0) | ((l0 >= 0) & (l1 >= 0) & (l2 >= 0)))
                P[y0:y1, x0:x1][ok] = (l0[..., None] * p[0] + l1[..., None] * p[1] + l2[..., None] * p[2])[ok]; M[y0:y1, x0:x1][ok] = 1
        p = P.reshape(-1, 3); ey, ez = eyes["L"]["c"][1], eyes["L"]["c"][2]; ex = eyes["L"]["c"][0]
        ax = np.abs(p[:, 0]); fr = sstep(ez - .05, ez + .005, p[:, 2]); up = (p[:, 1] > ey - .25).astype(float)
        g = lambda x, y, sx, sy: np.exp(-((ax - x) / sx) ** 2 - ((p[:, 1] - y) / sy) ** 2) * fr
        rgb = np.tile(np.array([.80, .585, .465]), (len(p), 1))
        rgb *= (1 + .035 * noise(p * 28, 1) + .03 * noise(p * 75, 2) + .02 * noise(p * 260, 4))[:, None]
        mouth = ey - .073 if s.sex == "m" else ey - .068
        def tint(m, col): nonlocal rgb; m = np.clip(m, 0, 1)[:, None]; rgb = rgb * (1 - m) + np.array(col) * m
        tint(.32 * g(.038, ey - .035, .024, .022), (.80, .40, .33)); tint(.35 * g(0, ey - .036, .017, .014), (.80, .40, .34))
        tint(.30 * sstep(.066, .078, ax) * up * np.exp(-((p[:, 1] - ey + .01) / .04) ** 2), (.78, .38, .32))
        tint(.30 * g(ex, ey - .013, .017, .007), (.50, .32, .30)); tint(.35 * g(ex, ey + .004, .021, .010), (.55, .34, .29))
        lip = np.exp(-(ax / .0245) ** 4 - ((p[:, 1] - mouth) / (.0085 if s.sex == "m" else .0095)) ** 4) * fr
        tint(lip * (.55 if s.sex == "m" else .72), (.66, .30, .28) if s.sex == "m" else (.70, .24, .25))
        hairn = noise(p * [420, 90, 420], 9) * .5 + noise(p * [900, 160, 900], 10) * .5
        if s.sex == "m":
            jaw = sstep(ey - .043, ey - .062, p[:, 1]) * sstep(ey - .165, ey - .135, p[:, 1]) * sstep(ez - .085, ez - .055, p[:, 2]) * up
            st = np.maximum(jaw, g(0, ey - .058, .028, .006)) * (1 - lip)
            tint(st * (.36 + .16 * hairn), (.27, .20, .17))
        brow = np.exp(-((ax - ex - .003) / .021) ** 4 - ((p[:, 1] - (ey + .0185 + .004 * np.sin(np.clip((ax - .012) / .04, 0, 1) * 3.1))) / (.0042 if s.sex == "m" else .003)) ** 2) * fr
        tint(brow * (.85 + .25 * hairn), (.17, .115, .08))
        rad = p - c
        line = ey + .058 + .012 * noise(p * 40, 6) * .4 - .075 * sstep(.045, .066, ax) - .11 * sstep(ez - .06, ez - .115, p[:, 2])
        hair = sstep(-.004, .004, p[:, 1] - line) * up * (1 - .95 * np.exp(-((p[:, 1] - ey + .008) / .03) ** 2 - ((p[:, 2] - s.J["jaw"][2]) / .025) ** 2) * (ax > .062))
        tint(hair * (.88 + .12 * hairn), (.155, .105, .075) if s.sex == "m" else (.42, .28, .14))
        rgb[hair > .5] *= (1 + .22 * hairn[hair > .5])[:, None]
        img = np.clip(rgb, 0, 1).reshape(N, N, 3); img[M == 0] = (.72, .52, .42)
        cv2.imwrite(str(OUT / f"skin_{s.sex}.webp"), (img[:, :, ::-1] * 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 88])

for sex in "mf":
    print("human", sex); Build(sex).run()
