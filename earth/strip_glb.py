# Split each exported plane .glb into geometry-only GLB + livery JPEG (for embedding in the page).
import json, struct, io, os
from PIL import Image
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets"))
SIZE = {"travelux": 2048}
for n in ["travelux", "lime", "sky", "navy"]:
    b = open(f"plane-{n}.glb", "rb").read(); off = 12
    while off < len(b):
        cl, ct = struct.unpack("<I4s", b[off:off+8]); d = b[off+8:off+8+cl]
        if ct == b"JSON": js = json.loads(d)
        else: bin_ = d
        off += 8 + cl
    iv = js["bufferViews"][js["images"][0]["bufferView"]]
    im = Image.open(io.BytesIO(bin_[iv["byteOffset"]:iv["byteOffset"]+iv["byteLength"]])).convert("RGB")
    sz = SIZE.get(n, 1280)
    if im.width != sz: im = im.resize((sz, sz), Image.LANCZOS)
    im.save(f"plane-{n}-tex.jpg", quality=86 if n == "travelux" else 84, optimize=True, progressive=True)
    mi = [i for i, m in enumerate(js["meshes"]) if all(p.get("material", 0) == 0 for p in m["primitives"])][0]
    prim = js["meshes"][mi]["primitives"][0]
    accs = sorted(set(list(prim["attributes"].values()) + [prim["indices"]]))
    newbin = b""; views = []; acc_new = []; amap = {}
    for a in accs:
        A = dict(js["accessors"][a]); V = js["bufferViews"][A["bufferView"]]
        chunk = bin_[V["byteOffset"]:V["byteOffset"]+V["byteLength"]]
        while len(newbin) % 4: newbin += b"\0"
        nv = {"buffer": 0, "byteOffset": len(newbin), "byteLength": len(chunk)}
        if "target" in V: nv["target"] = V["target"]
        views.append(nv); newbin += chunk
        A["bufferView"] = len(views)-1; amap[a] = len(acc_new); acc_new.append(A)
    prim2 = {"attributes": {k: amap[v] for k, v in prim["attributes"].items()}, "indices": amap[prim["indices"]], "material": 0}
    node = dict([nd for nd in js["nodes"] if nd.get("mesh") == mi][0]); node["mesh"] = 0; node.pop("children", None)
    g = {"asset": js["asset"], "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [node], "meshes": [{"primitives": [prim2]}],
         "materials": [{"name": "plane"}], "accessors": acc_new, "bufferViews": views, "buffers": [{"byteLength": len(newbin)}]}
    j = json.dumps(g, separators=(",", ":")).encode()
    while len(j) % 4: j += b" "
    while len(newbin) % 4: newbin += b"\0"
    open(f"plane-{n}-geo.glb", "wb").write(struct.pack("<4sII", b"glTF", 2, 28+len(j)+len(newbin)) +
        struct.pack("<I4s", len(j), b"JSON") + j + struct.pack("<I4s", len(newbin), b"BIN\0") + newbin)
    print(n, os.path.getsize(f"plane-{n}-tex.jpg")//1024, "KB tex")
