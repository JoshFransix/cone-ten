"""
Turns what studio.py wrote to assets/baked into what the site loads.

    python assets/blender/pack.py

Needs the same `bpy` module, for reading EXR, plus Pillow.
"""
import json
import hashlib
import os
import shutil

import bpy
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
BAKED = os.path.join(HERE, "..", "baked")
PUBLIC = os.path.join(ROOT, "public", "studio")
os.makedirs(PUBLIC, exist_ok=True)

# Brightest value each kind of map can hold. The shader multiplies it back.
RANGE = {"dusk": 1.2, "fire": 0.6}


def read(name):
    image = bpy.data.images.load(os.path.join(BAKED, name + ".exr"))
    w, h = image.size
    data = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(data)
    bpy.data.images.remove(image)
    # Blender counts rows from the bottom, glTF from the top
    return data.reshape(h, w, 4)[::-1, :, :3]


def denoise(light):
    """Runs Blender's own denoiser over a map, away from any scene."""
    h, w = light.shape[:2]
    scene = bpy.data.scenes.new("denoise")
    source = bpy.data.images.new("source", w, h, float_buffer=True)
    source.colorspace_settings.name = "Linear Rec.709"
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., :3] = light[::-1]
    source.pixels.foreach_set(rgba.ravel())
    source.update()
    tree = bpy.data.node_groups.new("denoise", "CompositorNodeTree")
    tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    picture = tree.nodes.new("CompositorNodeImage")
    picture.image = source
    clean = tree.nodes.new("CompositorNodeDenoise")
    end = tree.nodes.new("NodeGroupOutput")
    tree.links.new(picture.outputs["Image"], clean.inputs["Image"])
    tree.links.new(clean.outputs[0], end.inputs[0])
    scene.compositing_node_group = tree
    scene.render.compositor_device = "CPU"
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 1
    scene.camera = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    scene.collection.objects.link(scene.camera)
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    path = os.path.join(BAKED, "denoised")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True, scene=scene.name)
    out = read("denoised")
    os.remove(path + ".exr")
    return out


def enlarge(light, size):
    return np.stack([np.asarray(Image.fromarray(light[..., c]).resize((size, size), Image.BICUBIC)) for c in range(3)], -1).clip(0)


def write(linear, limit, name, size, quality):
    x = np.clip(linear / limit, 0, 1)
    x = np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)
    image = Image.fromarray((x * 255 + 0.5).astype(np.uint8))
    if image.width != size:
        image = image.resize((size, size), Image.LANCZOS)
    image.save(os.path.join(PUBLIC, name), quality=quality, method=6)


for group in ("room", "near"):
    albedo = read(f"{group}-albedo")
    for light in ("dusk", "fire"):
        colour = albedo * enlarge(denoise(read(f"{group}-{light}")), albedo.shape[0])
        print(group, light, "99.5% below", np.round(np.percentile(colour, 99.5), 2))
        if light == "dusk":
            write(colour, RANGE[light], f"{group}-dusk-full.webp", 2048, 84)
            write(colour, RANGE[light], f"{group}-dusk-lite.webp", 1536, 78)
        else:
            write(colour, RANGE[light], f"{group}-fire.webp", 768, 72)

for name in ("env-wheel", "env-shelf"):
    source = os.path.join(BAKED, name + ".hdr")
    shutil.copy(source, os.path.join(PUBLIC, name + "-full.hdr"))
    # a quarter of the pixels for phones
    image = bpy.data.images.load(source)
    image.scale(256, 128)
    image.filepath_raw = os.path.join(PUBLIC, name + "-lite.hdr")
    image.file_format = "HDR"
    image.save()

# these only light small things, so everyone gets the little one
for name in ("env-ware", "env-sill", "env-back"):
    image = bpy.data.images.load(os.path.join(BAKED, name + ".hdr"))
    image.scale(128, 64)
    image.filepath_raw = os.path.join(PUBLIC, name + ".hdr")
    image.file_format = "HDR"
    image.save()

files = {f: os.path.getsize(os.path.join(PUBLIC, f)) for f in sorted(os.listdir(PUBLIC)) if f != "still.webp"}
# goes on the end of every address, so browsers never mix an old model with new light
mark = hashlib.sha256()
for f in files:
    with open(os.path.join(PUBLIC, f), "rb") as part:
        mark.update(part.read())
version = mark.hexdigest()[:10]
with open(os.path.join(ROOT, "src", "experience", "manifest.json"), "w") as out:
    json.dump({"range": RANGE, "version": version, "files": files}, out, indent=2)
    out.write("\n")
print(files)
