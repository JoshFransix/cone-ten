"""
Models the pottery studio, bakes its light and exports what the site loads.

    python assets/blender/studio.py [--draft] [--stage model,bake,env,preview]

Needs the `bpy` module (Blender 5.x). All positions below are written in the
site's own axes: x right, y up, z towards the viewer, one unit is one metre.
Output goes to assets/baked. pack.py turns that into public/studio.
"""
import json
import math
import os
import random
import sys

import bpy  # first: it puts bmesh and mathutils on the path
import bmesh
from mathutils import Vector, noise

ARGS = sys.argv[1:]
DRAFT = "--draft" in ARGS
STAGES = "model,bake,env"
if "--stage" in ARGS:
    STAGES = ARGS[ARGS.index("--stage") + 1]
STAGES = STAGES.split(",")

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "baked")
os.makedirs(OUT, exist_ok=True)
random.seed(11)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
# Things are loose: they are left out of the bake and lit in the browser instead
GROUPS = {"Room": [], "Near": [], "Things": []}
THINGS = []


def b(x, y, z):
    """site axes to Blender axes"""
    return Vector((x, -z, y))


# ---------------------------------------------------------------- materials


def material(name, dark, light, scale=3.0, detail=8.0, stretch=(1, 1, 1), bump=0.15,
             spots=None, spot_scale=9.0, spot_amount=0.55, rough=0.9, contrast=0.22):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    shader = next(x for x in n if x.type == "BSDF_PRINCIPLED")
    shader.inputs["Roughness"].default_value = rough
    shader.inputs["Specular IOR Level"].default_value = 0.2
    pos = n.new("ShaderNodeNewGeometry")
    info = n.new("ShaderNodeAttribute")
    info.attribute_name = "seed"
    add = n.new("ShaderNodeVectorMath")
    l.new(pos.outputs["Position"], add.inputs[0])
    l.new(info.outputs["Vector"], add.inputs[1])
    mp = n.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = stretch
    l.new(add.outputs[0], mp.inputs["Vector"])
    tex = n.new("ShaderNodeTexNoise")
    tex.inputs["Scale"].default_value = scale
    tex.inputs["Detail"].default_value = detail
    tex.inputs["Roughness"].default_value = 0.62
    l.new(mp.outputs[0], tex.inputs["Vector"])
    ramp = n.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.5 - contrast
    ramp.color_ramp.elements[1].position = 0.5 + contrast
    ramp.color_ramp.elements[0].color = (*dark, 1)
    ramp.color_ramp.elements[1].color = (*light, 1)
    l.new(tex.outputs[0], ramp.inputs[0])
    colour = ramp.outputs[0]
    # each part carries its own tone so that no two bricks or planks match
    tone = n.new("ShaderNodeMix")
    tone.data_type = "RGBA"
    tone.blend_type = "MULTIPLY"
    tone.inputs["Factor"].default_value = 1
    tint = n.new("ShaderNodeAttribute")
    tint.attribute_name = "tone"
    l.new(colour, tone.inputs["A"])
    l.new(tint.outputs["Color"], tone.inputs["B"])
    colour = tone.outputs["Result"]
    if spots:
        t2 = n.new("ShaderNodeTexNoise")
        t2.inputs["Scale"].default_value = spot_scale
        t2.inputs["Detail"].default_value = 10
        t2.inputs["Roughness"].default_value = 0.7
        l.new(add.outputs[0], t2.inputs["Vector"])
        r2 = n.new("ShaderNodeValToRGB")
        r2.color_ramp.elements[0].position = spot_amount
        r2.color_ramp.elements[1].position = min(1, spot_amount + 0.09)
        l.new(t2.outputs[0], r2.inputs[0])
        mix = n.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        l.new(r2.outputs[0], mix.inputs["Factor"])
        l.new(colour, mix.inputs["A"])
        mix.inputs["B"].default_value = (*spots, 1)
        colour = mix.outputs["Result"]
    l.new(colour, shader.inputs["Base Color"])
    if bump:
        bn = n.new("ShaderNodeBump")
        bn.inputs["Strength"].default_value = bump
        bn.inputs["Distance"].default_value = 0.01
        l.new(tex.outputs[0], bn.inputs["Height"])
        l.new(bn.outputs[0], shader.inputs["Normal"])
    return m


CLAY_DUST = (0.50, 0.41, 0.33)
M = {
    "plaster": material("plaster", (0.50, 0.43, 0.35), (0.74, 0.66, 0.55), 1.6, 12, bump=0.35, spots=(0.44, 0.35, 0.27), spot_scale=3.2, spot_amount=0.60),
    "dado": material("dado", (0.27, 0.115, 0.07), (0.42, 0.19, 0.115), 2.4, 12, bump=0.3, spots=(0.42, 0.30, 0.22), spot_scale=5.5, spot_amount=0.63),
    "floor": material("floor", (0.19, 0.15, 0.125), (0.36, 0.295, 0.245), 1.9, 13, bump=0.4, spots=CLAY_DUST, spot_scale=3.4, spot_amount=0.585),
    "oak": material("oak", (0.115, 0.058, 0.028), (0.33, 0.19, 0.10), 26, 8, stretch=(0.06, 1, 1), bump=0.25, spots=CLAY_DUST, spot_scale=7, spot_amount=0.66),
    "oakV": material("oakV", (0.10, 0.052, 0.026), (0.28, 0.16, 0.085), 26, 8, stretch=(1, 1, 0.06), bump=0.25),
    "oakD": material("oakD", (0.11, 0.055, 0.027), (0.30, 0.175, 0.092), 26, 8, stretch=(1, 0.06, 1), bump=0.25, spots=CLAY_DUST, spot_scale=8, spot_amount=0.68),
    "paint": material("paint", (0.085, 0.11, 0.135), (0.16, 0.195, 0.225), 8, 8, bump=0.2, spots=(0.34, 0.27, 0.2), spot_scale=22, spot_amount=0.64),
    "iron": material("iron", (0.055, 0.048, 0.045), (0.135, 0.115, 0.10), 14, 10, bump=0.3, spots=(0.26, 0.11, 0.05), spot_scale=17, spot_amount=0.57, rough=0.7),
    "brick": material("brick", (0.24, 0.092, 0.050), (0.47, 0.215, 0.125), 22, 10, bump=0.5, spots=(0.055, 0.038, 0.03), spot_scale=5, spot_amount=0.60),
    "mortar": material("mortar", (0.17, 0.135, 0.105), (0.32, 0.265, 0.21), 40, 8, bump=0.5),
    "stone": material("stone", (0.17, 0.15, 0.13), (0.33, 0.30, 0.26), 12, 12, bump=0.4),
    "clay": material("clay", (0.26, 0.155, 0.10), (0.38, 0.245, 0.165), 18, 8, bump=0.1),
    "pan": material("pan", (0.115, 0.085, 0.066), (0.21, 0.155, 0.12), 9, 10, bump=0.2, spots=(0.36, 0.25, 0.18), spot_scale=13, spot_amount=0.52),
    "stoneware": material("stoneware", (0.20, 0.13, 0.085), (0.33, 0.225, 0.15), 30, 9, bump=0.12, spots=(0.075, 0.045, 0.03), spot_scale=60, spot_amount=0.66),
    "cream": material("cream", (0.42, 0.36, 0.28), (0.60, 0.53, 0.43), 10, 8, bump=0.05),
    "sack": material("sack", (0.26, 0.21, 0.155), (0.42, 0.35, 0.27), 34, 10, bump=0.5),
    "sponge": material("sponge", (0.42, 0.25, 0.10), (0.66, 0.44, 0.20), 70, 6, bump=1.0),
}

# ---------------------------------------------------------------- modelling


def finish(ob, mat, group, bevel=0.0, seg=2, angle=40, tone=0.0, seed=True):
    ob.data.materials.clear()
    ob.data.materials.append(M[mat])
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    if bevel:
        mod = ob.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = seg
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(35)
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    me = ob.data
    s = [random.uniform(-9, 9) if seed else 0 for _ in range(3)]
    t = 1 - random.random() * tone
    a = me.attributes.new("seed", "FLOAT_VECTOR", "POINT")
    a.data.foreach_set("vector", s * len(me.vertices))
    c = me.attributes.new("tone", "FLOAT_COLOR", "POINT")
    c.data.foreach_set("color", [t, t, t, 1] * len(me.vertices))
    if group:
        GROUPS[group].append(ob)
    return ob


def mesh_object(name, bm, towards=None):
    me = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if towards is not None:
        # a flat sheet has no inside, so say which way it should face
        bm.normal_update()
        bmesh.ops.reverse_faces(bm, faces=[f for f in bm.faces if f.normal.dot(towards - f.calc_center_median()) < 0])
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


def box(name, centre, size, mat, group, bevel=0.004, turn=0.0, tone=0.12, wobble=0.0, seg=1):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[2], v.co.z * size[1]))
        if wobble:
            v.co += Vector([random.uniform(-wobble, wobble) for _ in range(3)])
    ob = mesh_object(name, bm)
    ob.rotation_euler.z = turn
    ob.location = b(*centre)
    bpy.context.view_layer.update()
    ob.data.transform(ob.matrix_world)
    ob.matrix_world.identity()
    return finish(ob, mat, group, bevel, seg, tone=tone)


def lathe(name, centre, profile, mat, group, steps=48, tone=0.1, angle=40):
    """profile is a list of (radius, height), from the foot outside to inside"""
    bm = bmesh.new()
    rings = []
    for r, h in profile:
        if r < 1e-5:
            rings.append([bm.verts.new((0, 0, h))])
        else:
            rings.append([bm.verts.new((r * math.cos(i / steps * math.tau), r * math.sin(i / steps * math.tau), h)) for i in range(steps)])
    for p, q in zip(rings, rings[1:]):
        for i in range(steps):
            j = (i + 1) % steps
            if len(p) == 1 and len(q) == 1:
                continue
            if len(p) == 1:
                bm.faces.new((p[0], q[i], q[j]))
            elif len(q) == 1:
                bm.faces.new((p[i], p[j], q[0]))
            else:
                bm.faces.new((p[i], p[j], q[j], q[i]))
    for v in bm.verts:
        v.co += b(*centre)
    return finish(mesh_object(name, bm), mat, group, tone=tone, angle=angle)


def thrown(profile, sharp=50):
    """Rounds a rough profile into the curve a hand would leave, keeping its hard corners."""
    pts = [Vector((r, h)) for r, h in profile]

    def corner(i):
        if i == 0 or i == len(pts) - 1:
            return True
        return math.degrees((pts[i] - pts[i - 1]).angle(pts[i + 1] - pts[i])) > sharp

    out = [profile[0]]
    for i in range(len(pts) - 1):
        a, c = pts[i], pts[i + 1]
        steps = max(1, min(4, round((c - a).length / 0.011)))
        before = a - (c - a) if corner(i) else pts[i - 1]
        after = c + (c - a) if corner(i + 1) else pts[i + 2]
        # uneven spacing would make the curve bulge, so the tangents are scaled to this piece
        span = (c - a).length
        m0 = (c - before) / max(1e-6, (a - before).length + span) * span
        m1 = (after - a) / max(1e-6, (after - c).length + span) * span
        for n in range(1, steps + 1):
            t = n / steps
            q = a * (2 * t**3 - 3 * t**2 + 1) + m0 * (t**3 - 2 * t**2 + t) + c * (3 * t**2 - 2 * t**3) + m1 * (t**3 - t**2)
            out.append((max(0, q.x), q.y) if n < steps else profile[i + 1])
    return out


def rod(name, a, c, r, mat, group, steps=12):
    a, c = b(*a), b(*c)
    d = c - a
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=steps, radius1=r, radius2=r, depth=d.length)
    q = d.to_track_quat("Z", "Y")
    for v in bm.verts:
        v.co = q @ v.co + (a + c) / 2
    return finish(mesh_object(name, bm), mat, group)


def arch(half, foot, spring, steps=24):
    """outline of an arched opening, as (x, y), anticlockwise from bottom right"""
    pts = [(half, foot)]
    pts += [(half * math.cos(t / steps * math.pi), spring + half * math.sin(t / steps * math.pi)) for t in range(steps + 1)]
    pts.append((-half, foot))
    return pts


def prism(name, outline, z0, z1, centre_x, mat, group, bevel=0.0, hole=None):
    bm = bmesh.new()
    lo = [bm.verts.new(b(centre_x + x, y, z0)) for x, y in outline]
    hi = [bm.verts.new(b(centre_x + x, y, z1)) for x, y in outline]
    k = len(outline)
    if hole:
        lo2 = [bm.verts.new(b(centre_x + x, y, z0)) for x, y in hole]
        hi2 = [bm.verts.new(b(centre_x + x, y, z1)) for x, y in hole]
        for i in range(k - 1):
            bm.faces.new((lo[i], lo[i + 1], lo2[i + 1], lo2[i]))
            bm.faces.new((hi[i], hi[i + 1], hi2[i + 1], hi2[i]))
            bm.faces.new((lo2[i], lo2[i + 1], hi2[i + 1], hi2[i]))
            bm.faces.new((lo[i], lo[i + 1], hi[i + 1], hi[i]))
        for i in (0, k - 1):
            bm.faces.new((lo[i], hi[i], hi2[i], lo2[i]))
    else:
        bm.faces.new(lo)
        bm.faces.new(hi)
        for i in range(k):
            j = (i + 1) % k
            bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
    return finish(mesh_object(name, bm), mat, group, bevel, 1)


def cut(ob, cutter):
    mod = ob.modifiers.new("cut", "BOOLEAN")
    mod.object = cutter
    mod.solver = "EXACT"
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter)


def lump(name, centre, size, mat, group, rough=0.02, sub=3):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=5, use_grid_fill=True)
    seed = Vector((random.random() * 9, random.random() * 9, 0))
    for v in bm.verts:
        p = v.co.copy()
        s = p.normalized() * 0.62
        p = p.lerp(s, 0.42)
        p = Vector((p.x * size[0], p.y * size[2], p.z * size[1]))
        p += Vector((1, 1, 0.6)) * noise.noise(p * 9 + seed) * rough
        v.co = p + b(*centre)
    return finish(mesh_object(name, bm), mat, group, angle=80)


def join(obs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = ob.data.name = name
    return ob


def thing(name, kind, look, home, parts, turn=0.0):
    """Joins parts modelled around the origin into one loose object standing at `home`."""
    ob = join(parts, name)
    top = max(v.co.z for v in ob.data.vertices)
    wide = max(math.hypot(v.co.x, v.co.y) for v in ob.data.vertices)
    THINGS.append({"name": name, "kind": kind, "look": look, "home": [round(c, 4) for c in home],
                   "turn": round(turn, 3), "radius": round(wide, 4), "height": round(top, 4)})
    GROUPS["Things"].append(ob)


def cloth(name, centre, wide, tall, mat, folds, depth=0.03, taper=0.0):
    bm = bmesh.new()
    cols, rows = 28, 18
    grid = []
    for j in range(rows + 1):
        v = j / rows
        row = []
        for i in range(cols + 1):
            u = i / cols - 0.5
            w = wide * (1 - taper * (1 - v))
            z = depth * (0.35 + 0.65 * v) * math.sin(u * folds * math.tau + 1.7 * v + 0.6 * math.sin(u * 9)) + 0.012 * noise.noise(Vector((u * 5, v * 4, 1)))
            row.append(bm.verts.new(b(centre[0] + u * w, centre[1] - v * tall - 0.02 * math.cos(u * 7) * v, centre[2] - depth - 0.02 + z)))
        grid.append(row)
    for j in range(rows):
        for i in range(cols):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    ob = mesh_object(name, bm, b(centre[0], centre[1], centre[2] - 3))
    return finish(ob, mat, "Room", angle=80)


# the shell of the room -------------------------------------------------

W0, W1, Z0, Z1, TOP = -2.0, 2.0, -2.0, 3.4, 2.75
WIN = (-1.15, -0.05, 0.92, 2.22)  # x0 x1 y0 y1


def plane(name, corners, mat):
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(b(*c)) for c in corners])
    bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=3, use_grid_fill=True)
    eye = b(-0.6, 1.57, -2.1) if name.startswith("Reveal") else b(0, 1.3, 0.5)
    return finish(mesh_object(name, bm, eye), mat, "Room", seed=False)


plane("Floor", [(W0, 0, Z0), (W1, 0, Z0), (W1, 0, Z1), (W0, 0, Z1)], "floor")
plane("Ceiling", [(W0, TOP, Z0), (W0, TOP, Z1), (W1, TOP, Z1), (W1, TOP, Z0)], "plaster")
DADO = 0.86
for nm, x in (("L", W0), ("R", W1)):
    plane("Wall" + nm, [(x, DADO, Z0), (x, DADO, Z1), (x, TOP, Z1), (x, TOP, Z0)], "plaster")
    plane("Dado" + nm, [(x, 0, Z0), (x, 0, Z1), (x, DADO, Z1), (x, DADO, Z0)], "dado")
plane("WallF", [(W0, 0, Z1), (W1, 0, Z1), (W1, TOP, Z1), (W0, TOP, Z1)], "plaster")
D = 0.26
plane("DadoB", [(W0, 0, Z0), (W1, 0, Z0), (W1, DADO, Z0), (W0, DADO, Z0)], "dado")
plane("WallB1", [(W0, DADO, Z0), (WIN[0], DADO, Z0), (WIN[0], TOP, Z0), (W0, TOP, Z0)], "plaster")
plane("WallB2", [(WIN[1], DADO, Z0), (W1, DADO, Z0), (W1, TOP, Z0), (WIN[1], TOP, Z0)], "plaster")
plane("WallB3", [(WIN[0], WIN[3], Z0), (WIN[1], WIN[3], Z0), (WIN[1], TOP, Z0), (WIN[0], TOP, Z0)], "plaster")
plane("WallB4", [(WIN[0], DADO, Z0), (WIN[1], DADO, Z0), (WIN[1], WIN[2], Z0), (WIN[0], WIN[2], Z0)], "plaster")
for x in WIN[:2]:
    plane("Reveal", [(x, WIN[2], Z0), (x, WIN[3], Z0), (x, WIN[3], Z0 - D), (x, WIN[2], Z0 - D)], "plaster")
plane("RevealT", [(WIN[0], WIN[3], Z0), (WIN[1], WIN[3], Z0), (WIN[1], WIN[3], Z0 - D), (WIN[0], WIN[3], Z0 - D)], "plaster")
box("Sill", ((WIN[0] + WIN[1]) / 2, WIN[2] - 0.015, Z0 - D / 2 + 0.05), (WIN[1] - WIN[0] + 0.12, 0.035, D + 0.10), "oak", "Room", 0.006)
box("Skirt", (0, 0.05, Z0 + 0.012), (4, 0.1, 0.024), "paint", "Room")

# window joinery: three lights wide, four high
wz = Z0 - D + 0.05
ww, wh = WIN[1] - WIN[0], WIN[3] - WIN[2]
for x in (WIN[0] + 0.025, WIN[1] - 0.025):
    box("Stile", (x, (WIN[2] + WIN[3]) / 2, wz), (0.05, wh, 0.055), "paint", "Room", 0.005)
for y in (WIN[2] + 0.03, WIN[3] - 0.025):
    box("Rail", ((WIN[0] + WIN[1]) / 2, y, wz), (ww, 0.055, 0.055), "paint", "Room", 0.005)
for i in (1, 2):
    box("Bar", (WIN[0] + ww * i / 3, (WIN[2] + WIN[3]) / 2, wz), (0.022, wh, 0.035), "paint", "Room", 0.004)
for i in (1, 2, 3):
    box("Bar", ((WIN[0] + WIN[1]) / 2, WIN[2] + wh * i / 4, wz), (ww, 0.022, 0.035), "paint", "Room", 0.004)

for z in (-1.2, 0.1, 1.4, 2.7):
    box("Beam", (0, TOP - 0.08, z), (4, 0.16, 0.13), "oak", "Room", 0.012, wobble=0.006)

# things on the sill
O = (0, 0, 0)
parts = [lathe("Jar", O, thrown([(0, 0), (0.036, 0), (0.042, 0.02), (0.042, 0.09), (0.034, 0.11), (0.036, 0.12), (0.031, 0.12), (0.03, 0.02), (0, 0.02)]), "stoneware", None, 40)]
for dx, dz, h, lean in ((0.0, 0.01, 0.25, 0.05), (0.012, -0.01, 0.22, -0.045), (-0.012, 0.0, 0.27, -0.015), (0.0, -0.015, 0.2, 0.08)):
    parts.append(rod("Brush", (dx * 0.4, 0.03, dz), (dx + lean, h, dz * 2), 0.0035, "oakV", None, 8))
    parts.append(lump("Bristle", (dx + lean * 1.08, h + 0.016, dz * 2), (0.018, 0.045, 0.018), "clay", None, 0.001))
thing("Brushes", "brushes", "stoneware", (-0.93, WIN[2] + 0.0025, -2.06), parts)
thing("Bottle", "bottle", "stoneware", (-0.20, WIN[2] + 0.0025, -2.07), [lathe("Bottle", O, thrown([(0, 0), (0.045, 0), (0.055, 0.03), (0.05, 0.10), (0.02, 0.15), (0.015, 0.20), (0.021, 0.215), (0.015, 0.215), (0.01, 0.15), (0, 0.15)]), "stoneware", None, 48)])
thing("Cup", "cup", "cream", (-0.33, WIN[2] + 0.0025, -2.03), [lathe("Cup", O, thrown([(0, 0), (0.024, 0), (0.026, 0.008), (0.036, 0.03), (0.039, 0.07), (0.036, 0.07), (0.032, 0.03), (0, 0.012)]), "cream", None, 44)])

# the shelf that fills up, on the right hand wall
SHELF_Y = (1.02, 1.38, 1.74)
for y in SHELF_Y:
    box("ShelfBoard", (1.86, y - 0.014, 0.2), (0.28, 0.028, 1.5), "oakD", "Room", 0.004, wobble=0.002)
    for z in (-0.38, 0.78):
        box("Bracket", (1.86, y - 0.036, z), (0.26, 0.012, 0.022), "iron", "Room", 0.002)
        box("Bracket", (1.988, y - 0.10, z), (0.012, 0.15, 0.022), "iron", "Room", 0.002)
        rod("Stay", (1.77, y - 0.038, z), (1.985, y - 0.165, z), 0.005, "iron", "Room", 8)

# ware boards on the left wall, with someone else's work drying
BOWL = [(0, 0), (0.03, 0), (0.032, 0.008), (0.055, 0.03), (0.078, 0.07), (0.074, 0.071), (0.05, 0.034), (0, 0.014)]
VASE = [(0, 0), (0.042, 0), (0.062, 0.05), (0.066, 0.10), (0.045, 0.16), (0.03, 0.19), (0.038, 0.215), (0.034, 0.215), (0.026, 0.19), (0, 0.16)]
CYL = [(0, 0), (0.045, 0), (0.047, 0.01), (0.044, 0.12), (0.046, 0.13), (0.041, 0.13), (0.04, 0.012), (0, 0.012)]
for y in (0.62, 1.05, 1.48):
    box("WareBoard", (-1.83, y - 0.014, -0.5), (0.3, 0.028, 2.1), "oakD", "Room", 0.004, wobble=0.003)
    z = -1.38
    while z < 0.40:
        kind, shape = random.choice((("bowl", BOWL), ("bowl", BOWL), ("vase", VASE), ("beaker", CYL)))
        k = random.uniform(0.85, 1.15)
        tall = random.uniform(0.97, 1.03)
        look = random.choice(("clay", "clay", "cream", "stoneware"))
        part = lathe("Ware", (0, 0, 0), thrown([(r * k, h * k * tall) for r, h in shape]), look, None, 40)
        thing(f"Ware{len(THINGS):02d}", kind, look, (-1.83 + random.uniform(-0.03, 0.03), y, z), [part], random.uniform(0, 6))
        z += random.uniform(0.19, 0.28)
for z in (-1.45, 0.45):
    box("Post", (-1.95, 0.85, z), (0.05, 1.7, 0.05), "oakV", "Room", 0.004)
    box("Post", (-1.71, 0.85, z), (0.05, 1.7, 0.05), "oakV", "Room", 0.004)

# clay in sacks, a stool
for c, s in (((0.28, 0.11, -1.68), (0.42, 0.22, 0.34)), ((0.30, 0.30, -1.70), (0.40, 0.21, 0.32)), ((-0.18, 0.11, -1.66), (0.36, 0.22, 0.36))):
    lump("Sack", c, s, "sack", "Room", 0.035)
parts = [lathe("Stool", (0, 0.50, 0), [(0, 0), (0.15, 0), (0.165, 0.012), (0.165, 0.032), (0.155, 0.04), (0, 0.034)], "oak", None, 56)]
for t in range(3):
    a = t / 3 * math.tau + 0.4
    parts.append(rod("StoolLeg", (math.cos(a) * 0.09, 0.5, math.sin(a) * 0.09), (math.cos(a) * 0.17, 0, math.sin(a) * 0.17), 0.014, "oakV", None, 12))
thing("Stool", "stool", "oak", (0.1, 0, 0.78), parts)

# the wall behind the visitor: the way in, aprons on hooks, boards and a crate
DX = 0.95
for i in range(5):
    box("DoorPlank", (DX - 0.36 + 0.18 * i, 1.02, Z1 - 0.035), (0.174, 2.0, 0.035), "paint", "Room", 0.005, tone=0.25)
for y in (0.32, 1.72):
    box("DoorLedge", (DX, y, Z1 - 0.065), (0.86, 0.13, 0.028), "paint", "Room", 0.005)
for x in (DX - 0.50, DX + 0.50):
    box("DoorPost", (x, 1.04, Z1 - 0.04), (0.09, 2.1, 0.08), "oakV", "Room", 0.006)
box("DoorHead", (DX, 2.11, Z1 - 0.04), (1.12, 0.10, 0.08), "oak", "Room", 0.006)
rod("Latch", (DX - 0.36, 0.98, Z1 - 0.10), (DX - 0.36, 1.12, Z1 - 0.10), 0.009, "iron", "Room", 12)
box("Rail", (-0.75, 1.72, Z1 - 0.02), (1.5, 0.10, 0.03), "oak", "Room", 0.006)
for x in (-1.32, -0.94, -0.56, -0.18):
    rod("Peg", (x, 1.72, Z1 - 0.03), (x, 1.745, Z1 - 0.12), 0.010, "oak", "Room", 12)
cloth("Apron", (-1.32, 1.735, Z1), 0.46, 0.92, "sack", 3.0, taper=0.55)
cloth("Apron", (-0.56, 1.735, Z1), 0.44, 0.86, "paint", 2.6, taper=0.6)
cloth("Towel", (-0.18, 1.735, Z1), 0.22, 0.5, "cream", 2.0, depth=0.02, taper=0.3)
for i, (x, h) in enumerate(((-1.86, 1.7), (-1.80, 1.55), (-1.72, 1.8))):
    box("Leaning", (x, h / 2, Z1 - 0.10 - 0.05 * i), (0.26, h, 0.022), "oakV", "Room", 0.004, tone=0.3)
for y in (0.06, 0.17, 0.28):
    box("Crate", (0.06, y, Z1 - 0.24), (0.52, 0.09, 0.36), "oak", "Room", 0.006, tone=0.3)
lump("Sack", (0.02, 0.40, Z1 - 0.24), (0.44, 0.2, 0.32), "sack", "Room", 0.035)

# the wheel ------------------------------------------------------------

HEAD = 0.74
for i in range(6):
    z = -0.35 + 0.14 * i
    box("Deck", (0.1, 0.665, z), (1.08, 0.036, 0.136), "oak", "Near", 0.005, wobble=0.0015, tone=0.3)
for x in (-0.38, 0.58):
    for z in (-0.33, 0.33):
        box("Leg", (x, 0.325, z), (0.075, 0.65, 0.075), "oakV", "Near", 0.007)
    box("Rail", (x, 0.60, 0), (0.05, 0.09, 0.6), "oakD", "Near", 0.006)
    box("Rail", (x, 0.16, 0), (0.05, 0.07, 0.6), "oakD", "Near", 0.006)
for z in (-0.33, 0.33):
    box("Rail", (0.1, 0.60, z), (0.9, 0.09, 0.045), "oak", "Near", 0.006)
PAN = 0.683
lathe("Pan", (0, PAN, 0), [(0, 0), (0.262, 0), (0.274, 0.008), (0.284, 0.042), (0.290, 0.047), (0.286, 0.052), (0.277, 0.047), (0.267, 0.014), (0.256, 0.006), (0.03, 0.006), (0, 0.006)], "pan", "Near", 72)
rod("Shaft", (0, 0.04, 0), (0, HEAD - 0.02, 0), 0.018, "iron", "Near", 16)
lathe("Flywheel", (0, 0.10, 0), [(0, 0), (0.35, 0), (0.365, 0.015), (0.365, 0.085), (0.35, 0.10), (0, 0.10)], "stone", "Near", 56)
DECK = 0.6845
water = lathe("Water", (0, 0.055, 0), [(0.0715, 0), (0, 0.0006)], "stoneware", None, 48)
thing("Bowl", "water bowl", "stoneware", (0.47, DECK, -0.16), [lathe("Bowl", (0, 0, 0), thrown([(0, 0), (0.045, 0), (0.05, 0.01), (0.075, 0.04), (0.088, 0.075), (0.085, 0.078), (0.081, 0.075), (0.066, 0.040), (0.040, 0.014), (0, 0.010)]), "stoneware", None, 56), water])
thing("Sponge", "sponge", "sponge", (0.40, DECK, 0.04), [lump("Sponge", (0, 0.017, 0), (0.085, 0.042, 0.065), "sponge", None, 0.006)])
thing("Rib", "rib", "oak", (0.50, DECK, 0.12), [box("Rib", (0, 0.005, 0), (0.11, 0.008, 0.05), "oak", None, 0.003)], 0.5)
thing("Needle", "needle", "oak", (0.45, DECK, 0.22), [rod("Needle", (-0.07, 0.006, 0), (0.03, 0.006, 0), 0.006, "oak", None, 12), rod("Pin", (0.03, 0.006, 0), (0.075, 0.006, 0), 0.0012, "iron", None, 6)], -0.25)

# glaze bench and crock ------------------------------------------------

CROCK = (-0.86, 0.46, 0.05)
for i in range(3):
    box("Bench", (-0.86, 0.442, 0.05 - 0.17 + 0.17 * i), (0.72, 0.036, 0.165), "oak", "Near", 0.005, wobble=0.0015, tone=0.3)
for x in (-1.14, -0.58):
    for z in (-0.14, 0.24):
        box("BenchLeg", (x, 0.212, z), (0.06, 0.424, 0.06), "oakV", "Near", 0.006)
lathe("Crock", CROCK, [(0, 0), (0.155, 0), (0.165, 0.01), (0.182, 0.10), (0.186, 0.20), (0.182, 0.245), (0.188, 0.258), (0.186, 0.270), (0.176, 0.272), (0.168, 0.262), (0.170, 0.20), (0.166, 0.10), (0.15, 0.02), (0, 0.016)], "stoneware", "Near", 72)
thing("Tub", "tub", "cream", (-0.58, 0.4615, -0.10), [lathe("Tub", (0, 0, 0), thrown([(0, 0), (0.04, 0), (0.046, 0.07), (0.048, 0.075), (0.043, 0.075), (0.04, 0.05), (0, 0.05)]), "cream", None, 44)])

# the kiln -------------------------------------------------------------

KX, KF, KB = 1.1, -0.95, -1.95
HALF, FOOT, SPRING = 0.25, 0.42, 0.80
BODY = 0.5
core = prism("KilnCore", [(BODY - 0.012, 0), (BODY - 0.012, 1.18)] + [((BODY - 0.012) * math.cos(t / 16 * math.pi), 1.18 + 0.2 * math.sin(t / 16 * math.pi)) for t in range(1, 16)] + [(-BODY + 0.012, 1.18), (-BODY + 0.012, 0)], KB, KF - 0.012, KX, "mortar", "Near")
hollow = prism("hollow", arch(HALF + 0.02, FOOT, SPRING), KB + 0.12, KF + 0.1, KX, "mortar", "Near")
GROUPS["Near"].remove(hollow)
cut(core, hollow)
BW, BH, GAP = 0.205, 0.066, 0.009
row = 0
y = 0.0
while y + BH < 1.20:
    off = (row % 2) * (BW + GAP) / 2
    x = -BODY - off
    while x < BODY - 0.01:
        x0, x1 = max(x, -BODY), min(x + BW, BODY)
        if x1 - x0 > 0.03:
            parts = [(x0, x1)]
            blocked = lambda p, q: any((abs(px) < HALF + 0.045 and FOOT - 0.05 < y + BH / 2 < SPRING) or (y + BH / 2 >= SPRING and math.hypot(px, y + BH / 2 - SPRING) < HALF + 0.045) for px in (p, (p + q) / 2, q))
            if blocked(x0, x1):
                m = 6
                keep = [(x0 + (x1 - x0) * i / m, x0 + (x1 - x0) * (i + 1) / m) for i in range(m)]
                keep = [k for k in keep if not blocked(*k)]
                parts = [(keep[0][0], keep[-1][1])] if keep else []
            for p, q in parts:
                box("Brick", (KX + (p + q) / 2, y + BH / 2, KF - 0.03 + random.uniform(-0.002, 0.003)), (q - p, BH, 0.06), "brick", "Near", 0.005, wobble=0.0018, tone=0.5)
        x += BW + GAP
    z = KF - 0.07 - (0 if row % 2 else (BW + GAP) / 2)
    while z > KB:
        z0 = max(z - BW, KB)
        if z - z0 > 0.03:
            box("Brick", (KX - BODY + 0.028 + random.uniform(-0.002, 0.002), y + BH / 2, (z + z0) / 2), (0.06, BH, z - z0), "brick", "Near", 0.005, wobble=0.0018, tone=0.5)
        z -= BW + GAP
    row += 1
    y += BH + GAP
# arched crown
for i in range(17):
    a = (i + 0.5) / 17 * math.pi
    px, py = BODY * math.cos(a) * 0.985, 1.19 + 0.205 * math.sin(a)
    ob = box("Crown", (0, 0, 0), (0.105, 0.07, 1.0), "brick", "Near", 0.006, tone=0.45)
    nx, ny = math.cos(a) / BODY, math.sin(a) / 0.205
    ang = math.atan2(ny, nx) - math.pi / 2
    for v in ob.data.vertices:
        x0, z0 = v.co.x, v.co.z
        v.co.x = KX + px + x0 * math.cos(ang) - z0 * math.sin(ang)
        v.co.z = py + x0 * math.sin(ang) + z0 * math.cos(ang)
        v.co.y += -(KF + KB) / 2
prism("Frame", arch(HALF + 0.075, FOOT, SPRING), KF - 0.10, KF + 0.012, KX, "iron", "Near", 0.003, hole=arch(HALF, FOOT, SPRING))
box("Hearth", (KX, FOOT - 0.022, KF - 0.01), (0.70, 0.04, 0.17), "stone", "Near", 0.006)
for y in (0.30, 1.13):
    box("Strap", (KX, y, KF + 0.006), (1.02, 0.036, 0.008), "iron", "Near", 0.002)
    box("Strap", (KX - BODY - 0.004, y, (KF + KB) / 2), (0.008, 0.036, 1.02), "iron", "Near", 0.002)
rod("Flue", (KX, 1.35, -1.66), (KX, TOP, -1.66), 0.075, "iron", "Near", 28)
for y in (1.44, 1.95, 2.45):
    rod("Collar", (KX, y, -1.66), (KX, y + 0.03, -1.66), 0.083, "iron", "Near", 28)

# the door keeps its own origin on the hinge so the site can swing it
DZ0, DZ1 = KF + 0.014, KF + 0.074
PEEP_Y, PEEP_R = 0.64, 0.03
HINGE = (KX - HALF - 0.05, 0, DZ0)
before = len(GROUPS["Near"])
door = prism("KilnDoor", arch(HALF + 0.035, FOOT + 0.004, SPRING, 32), DZ0, DZ1, KX, "iron", "Near", 0.004)
rod("peep", (KX, PEEP_Y, DZ0 - 0.1), (KX, PEEP_Y, DZ1 + 0.1), PEEP_R, "iron", "Near", 48)
cut(door, GROUPS["Near"].pop())
door.data.shade_flat()
bm = bmesh.new()
ring = []
for k in range(5):
    r, dz = ((PEEP_R, 0.0), (PEEP_R, 0.012), (PEEP_R + 0.004, 0.016), (PEEP_R + 0.012, 0.014), (PEEP_R + 0.015, 0.0))[k]
    ring.append([bm.verts.new(b(KX + r * math.cos(i / 48 * math.tau), PEEP_Y + r * math.sin(i / 48 * math.tau), DZ1 + dz)) for i in range(48)])
for p, q in zip(ring, ring[1:]):
    for i in range(48):
        bm.faces.new((p[i], p[(i + 1) % 48], q[(i + 1) % 48], q[i]))
finish(mesh_object("Collar", bm), "iron", "Near", angle=60)
for y in (0.50, 0.90):
    box("Hinge", (KX - 0.03, y, DZ1 + 0.005), (0.50, 0.034, 0.010), "iron", "Near", 0.002)
    for i in range(5):
        lathe("Rivet", (0, 0, 0), [(0.008, 0), (0.0065, 0.004), (0, 0.006)], "iron", "Near", 10)
        ob = GROUPS["Near"][-1]
        for v in ob.data.vertices:
            c = v.co.copy()
            v.co = b(KX - 0.24 + 0.105 * i + c.x, y + c.y, DZ1 + 0.010 + c.z)
rod("Handle", (KX + 0.20, 0.62, DZ1 + 0.035), (KX + 0.20, 0.76, DZ1 + 0.035), 0.009, "iron", "Near", 12)
for y in (0.63, 0.75):
    rod("Handle", (KX + 0.20, y, DZ1), (KX + 0.20, y, DZ1 + 0.035), 0.007, "iron", "Near", 10)
door_parts = GROUPS["Near"][before:]


DOOR = join(door_parts, "KilnDoor")
NEAR = join([o for o in GROUPS["Near"][:before]], "Near")
ROOM = join(GROUPS["Room"], "Room")
off = b(*HINGE)
DOOR.data.transform(DOOR.matrix_world.Translation(-off))
DOOR.location = off
for o in (DOOR, NEAR, ROOM):
    o.data.validate()
    print(o.name, "triangles", sum(len(p.vertices) - 2 for p in o.data.polygons))

# ---------------------------------------------------------------- light

SUN_DIR = Vector((0.6, -0.62, 2.0)).normalized()  # site axes, the way it travels
sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
sun.data.energy = 11.0
sun.data.color = (1.0, 0.50, 0.20)
sun.data.angle = math.radians(1.6)
sun.rotation_euler = b(*SUN_DIR).to_track_quat("-Z", "Y").to_euler()
scene.collection.objects.link(sun)

sky = bpy.data.objects.new("Sky", bpy.data.lights.new("Sky", "AREA"))
sky.data.shape = "RECTANGLE"
sky.data.size, sky.data.size_y = ww + 0.5, wh + 0.5
sky.data.energy = 135
sky.data.color = (0.50, 0.62, 1.0)
sky.location = b((WIN[0] + WIN[1]) / 2, (WIN[2] + WIN[3]) / 2 + 0.1, Z0 - D - 0.22)
sky.rotation_euler = b(0, -0.12, 1).to_track_quat("-Z", "Y").to_euler()
sky.visible_camera = False
scene.collection.objects.link(sky)
scene.world = bpy.data.worlds.new("World")
scene.world.use_nodes = True
next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND").inputs[1].default_value = 0

# what the glass shows, seen by reflections only
bm = bmesh.new()
bm.faces.new([bm.verts.new(b(*c)) for c in ((-2.4, 0.2, -2.7), (1.2, 0.2, -2.7), (1.2, 3.2, -2.7), (-2.4, 3.2, -2.7))])
back = mesh_object("Outside", bm)
m = bpy.data.materials.new("outside")
m.use_nodes = True
n, l = m.node_tree.nodes, m.node_tree.links
n.clear()
em, out = n.new("ShaderNodeEmission"), n.new("ShaderNodeOutputMaterial")
geo, sep, ramp = n.new("ShaderNodeNewGeometry"), n.new("ShaderNodeSeparateXYZ"), n.new("ShaderNodeValToRGB")
rng = n.new("ShaderNodeMapRange")
rng.inputs[1].default_value, rng.inputs[2].default_value = 0.8, 2.5
l.new(geo.outputs["Position"], sep.inputs[0])
l.new(sep.outputs["Z"], rng.inputs[0])
l.new(rng.outputs[0], ramp.inputs[0])
ramp.color_ramp.elements[0].color = (0.75, 0.24, 0.07, 1)
ramp.color_ramp.elements[1].color = (0.13, 0.22, 0.46, 1)
e = ramp.color_ramp.elements.new(0.42)
e.color = (0.95, 0.52, 0.27, 1)
l.new(ramp.outputs[0], em.inputs[0])
em.inputs[1].default_value = 5.0
l.new(em.outputs[0], out.inputs[0])
back.data.materials.append(m)
back.visible_diffuse = False
back.visible_shadow = False

scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.max_bounces = 7
scene.cycles.diffuse_bounces = 6
scene.cycles.caustics_reflective = False
scene.cycles.sample_clamp_indirect = 6
scene.cycles.use_adaptive_sampling = False
scene.view_settings.view_transform = "Standard"


def camera(pos, look, fov=30):
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    cam.data.sensor_fit = "VERTICAL"
    cam.data.angle = math.radians(fov)
    cam.data.clip_start = 0.01
    cam.location = b(*pos)
    cam.rotation_euler = (b(*look) - b(*pos)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam)
    scene.camera = cam
    return cam


if "preview" in STAGES:
    for o, t in zip(GROUPS["Things"], THINGS):
        o.location, o.rotation_euler.z = b(*t["home"]), t["turn"]
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = 0.6
    scene.cycles.samples = 14
    scene.cycles.use_denoising = True
    for i, (p, t, f, w, h) in enumerate((
        ((-0.5, 1.45, 3.1), (0.1, 0.95, 0), 40, 800, 500),
        ((0, 1.0, 1.3), (0, 0.87, 0), 30, 800, 500),
        ((0.1, 1.45, 0.25), (1.86, 1.38, 0.2), 40, 640, 420),
        ((0.75, 0.9, 0.3), (1.05, 0.75, -0.95), 34, 640, 420),
        ((-0.6, 1.1, 1.2), (-0.86, 0.72, 0.05), 32, 640, 420),
        ((0.2, 1.5, -0.6), (-0.1, 1.05, 3.4), 52, 800, 500),
    )):
        if f"p{i}" not in ARGS and any(a.startswith("p") and a[1:].isdigit() for a in ARGS):
            continue
        camera(p, t, f)
        scene.render.resolution_x, scene.render.resolution_y = w, h
        scene.render.filepath = os.path.join(OUT, f"preview{i}.png")
        bpy.ops.render.render(write_still=True)

# ---------------------------------------------------------------- unwrap, export, bake

for o in GROUPS["Things"]:
    o.location, o.rotation_euler.z = (0, 0, 0), 0
if "bake" in STAGES or "env" in STAGES:
    for o in GROUPS["Things"]:
        o.hide_render = True

if "model" in STAGES or "bake" in STAGES:
    for obs, margin in (((ROOM,), 0.0025), ((NEAR, DOOR), 0.004)):
        bpy.ops.object.select_all(action="DESELECT")
        for o in obs:
            while o.data.uv_layers:
                o.data.uv_layers.remove(o.data.uv_layers[0])
            o.data.uv_layers.new(name="UVMap")
            o.select_set(True)
        bpy.context.view_layer.objects.active = obs[0]
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=margin, area_weight=0.0, correct_aspect=False, scale_to_bounds=False)
        bpy.ops.uv.select_all(action="SELECT")
        bpy.ops.uv.average_islands_scale()
        bpy.ops.uv.pack_islands(margin=margin, rotate=True)
        bpy.ops.object.mode_set(mode="OBJECT")

if "model" in STAGES:
    bpy.ops.object.select_all(action="DESELECT")
    for o in (ROOM, NEAR, DOOR):
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "studio.glb"), use_selection=True, export_normals=False,
                              export_materials="NONE", export_attributes=False, export_vertex_color="NONE", export_yup=True)

    # loose things keep their normals, because the browser lights them
    bpy.ops.object.select_all(action="DESELECT")
    for o in GROUPS["Things"]:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "things.glb"), use_selection=True, export_normals=True, export_texcoords=False,
                              export_materials="NONE", export_attributes=False, export_vertex_color="NONE", export_yup=True)
    with open(os.path.join(HERE, "..", "..", "src", "experience", "things.json"), "w") as out:
        json.dump(THINGS, out, indent=1)
        out.write("\n")

if "bake" in STAGES:
    # light is soft, so it gets half the pixels of the surfaces and more rays
    fine, soft = (1024, 512) if DRAFT else (2048, 1024)
    only = [a[2:] for a in ARGS if a.startswith("--") and a[2:] in ("Room", "Near")] or ["Room", "Near"]
    scene.render.bake.margin = 12

    def bake(obs, name, kind, samples, size, **kw):
        img = bpy.data.images.new(name, size, size, float_buffer=True, alpha=False)
        img.colorspace_settings.name = "Linear Rec.709"
        for mt in M.values():
            t = mt.node_tree.nodes.new("ShaderNodeTexImage")
            t.image = img
            mt.node_tree.nodes.active = t
        bpy.ops.object.select_all(action="DESELECT")
        for o in obs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = obs[0]
        scene.cycles.samples = samples
        bpy.ops.object.bake(type=kind, use_clear=True, **kw)
        img.filepath_raw = os.path.join(OUT, name + ".exr")
        img.file_format = "OPEN_EXR"
        img.save()
        print("baked", name, flush=True)
        bpy.data.images.remove(img)

    # stands in for the turning wheel head and the glaze, so they still cast shade
    stand = lathe("stand", (0, HEAD - 0.02, 0), [(0, 0), (0.15, 0), (0.15, 0.02), (0, 0.02)], "stone", "Near")
    fill = lathe("fill", (CROCK[0], 0.665, CROCK[2]), [(0.169, 0), (0, 0.001)], "cream", "Near")
    sets = {"Room": (ROOM,), "Near": (NEAR, DOOR)}
    spp = 16 if DRAFT else 96
    for g in only:
        bake(sets[g], g.lower() + "-albedo", "DIFFUSE", 4, fine, pass_filter={"COLOR"})
        bake(sets[g], g.lower() + "-dusk", "DIFFUSE", spp, soft, pass_filter={"DIRECT", "INDIRECT"})
    # the fire on its own, white, with the door away
    sun.hide_render = sky.hide_render = back.hide_render = True
    DOOR.location = b(0, -20, 0)
    fire = bpy.data.objects.new("Fire", bpy.data.lights.new("Fire", "AREA"))
    fire.data.shape = "RECTANGLE"
    fire.data.size, fire.data.size_y = 0.46, 0.58
    fire.data.energy = 30
    fire.location = b(KX, 0.72, KF - 0.09)
    fire.rotation_euler = b(0, 0, 1).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(fire)
    for g in only:
        bake(sets[g], g.lower() + "-fire", "DIFFUSE", spp // 2, soft, pass_filter={"DIRECT", "INDIRECT"})

if "env" in STAGES:
    scene.cycles.samples = 48 if DRAFT else 192
    scene.cycles.use_denoising = True
    scene.render.image_settings.file_format = "HDR"
    scene.render.resolution_x, scene.render.resolution_y = 512, 256
    for o in (sun, sky, back):
        o.hide_render = False
    sky.visible_camera = False
    for name, p in (("env-wheel", (0, 0.92, 0.02)), ("env-shelf", (1.35, 1.36, 0.2)), ("env-ware", (-1.5, 1.1, -0.4)), ("env-sill", (-0.6, 1.1, -1.85)), ("env-back", (0.0, 1.2, 2.0))):
        cam = camera(p, (p[0] + 1, p[1], p[2]))
        cam.data.type = "PANO"
        cam.data.panorama_type = "EQUIRECTANGULAR"
        scene.render.filepath = os.path.join(OUT, name + ".hdr")
        bpy.ops.render.render(write_still=True)
