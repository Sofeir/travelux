# Bake each livery into one texture atlas and export a light .glb per plane for the site.
# Run inside Blender: exec(open(p, encoding="utf-8").read(), {"__file__": p, "__name__": "lib"})
import bpy, os, json

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "assets")
os.makedirs(OUT, exist_ok=True)

g = {"__file__": os.path.join(HERE, "build_plane.py"), "__name__": "lib"}
exec(open(g["__file__"], encoding="utf-8").read(), g)
VARIANTS = [("travelux", g["GEO"], g["LIVERY"])] + [(k, *v) for k, v in g["LIVERIES"].items()]
TEX = 2048

def bake_export(name, geo, lv, log):
    g["build"](geo, lv)
    sc = bpy.data.scenes["Plane"]; vl = sc.view_layers[0]
    for o in list(sc.collection.objects):
        if o.name.startswith("x_") or o.name.startswith("Plane_"): bpy.data.objects.remove(o, do_unlink=True)
    dg = bpy.context.evaluated_depsgraph_get()
    parts = [o for o in sc.collection.objects if o.get("tlx_part") and o.type == 'MESH']
    # freeze modifiers at viewport level (mirror + light subdivision)
    frozen = []
    for o in parts:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        no = bpy.data.objects.new("x_" + o.name, me); no.matrix_world = o.matrix_world.copy()
        sc.collection.objects.link(no); frozen.append(no)
    for o in parts: bpy.data.objects.remove(o, do_unlink=True)
    for o in list(sc.collection.objects):
        if o.name == "Airliner": bpy.data.objects.remove(o, do_unlink=True)
    # join into one object
    for o in vl.objects: o.select_set(False)
    for o in frozen: o.select_set(True)
    vl.objects.active = frozen[0]
    with bpy.context.temp_override(active_object=frozen[0], selected_editable_objects=frozen, selected_objects=frozen):
        bpy.ops.object.join()
    ob = frozen[0]; ob.name = f"Plane_{name}"; ob["tlx_part"] = 1
    # UV atlas
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.004, area_weight=0.0, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    # bake base colour into the atlas
    img = bpy.data.images.get(f"bake_{name}") or bpy.data.images.new(f"bake_{name}", TEX, TEX, alpha=False)
    img.scale(TEX, TEX)
    for m in ob.data.materials:
        nt = m.node_tree
        n = nt.nodes.get("BAKE") or nt.nodes.new("ShaderNodeTexImage"); n.name = "BAKE"; n.image = img
        for x in nt.nodes: x.select = False
        n.select = True; nt.nodes.active = n
    # metallic surfaces bake black in the diffuse pass: zero them for the bake
    metal = {}
    for m in ob.data.materials:
        for x in m.node_tree.nodes:
            if x.type == 'BSDF_PRINCIPLED' and not x.inputs["Metallic"].is_linked:
                metal[(m.name, x.name)] = x.inputs["Metallic"].default_value; x.inputs["Metallic"].default_value = 0.0
    c = sc.cycles; old_s = c.samples; c.samples = 16
    sc.render.bake.use_pass_direct = False; sc.render.bake.use_pass_indirect = False
    sc.render.bake.use_pass_color = True; sc.render.bake.margin = 6
    with bpy.context.temp_override(active_object=ob, selected_objects=[ob], selected_editable_objects=[ob], object=ob):
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, use_clear=True, margin=6)
    c.samples = old_s
    for (mn, xn), v in metal.items(): bpy.data.materials[mn].node_tree.nodes[xn].inputs["Metallic"].default_value = v
    png = os.path.join(OUT, f"plane-{name}.png")
    img.filepath_raw = png; img.file_format = 'PNG'; img.save()
    for m in ob.data.materials:
        b = m.node_tree.nodes.get("BAKE")
        if b: m.node_tree.nodes.remove(b)
    # single light material
    mat = bpy.data.materials.get(f"site_{name}") or bpy.data.materials.new(f"site_{name}")
    mat.use_nodes = True; nt = mat.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); bs = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tx = nt.nodes.new("ShaderNodeTexImage"); tx.image = img
    nt.links.new(tx.outputs[0], bs.inputs["Base Color"]); nt.links.new(bs.outputs[0], out.inputs[0])
    bs.inputs["Roughness"].default_value = 0.32; bs.inputs["Metallic"].default_value = 0.1
    ob.data.materials.clear(); ob.data.materials.append(mat)
    # export
    for o in vl.objects: o.select_set(False)
    ob.select_set(True); vl.objects.active = ob
    glb = os.path.join(OUT, f"plane-{name}.glb")
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True, export_apply=True,
                              export_image_format='JPEG', export_jpeg_quality=84, export_yup=True,
                              export_texcoords=True, export_normals=True, export_materials='EXPORT',
                              export_animations=False, export_cameras=False, export_lights=False)
    log[name] = dict(faces=len(ob.data.polygons), glb_kb=round(os.path.getsize(glb)/1024), length=geo["L"])
    bpy.data.objects.remove(ob, do_unlink=True)

def run():
    log = {}
    for name, geo, lv in VARIANTS:
        try: bake_export(name, geo, lv, log)
        except Exception as e: log[name] = "ERROR " + repr(e)
    g["build"]()  # restore the approved emerald plane in the scene
    with open(os.path.join(OUT, "planes-log.json"), "w") as f: json.dump(log, f, indent=1)
    return None
