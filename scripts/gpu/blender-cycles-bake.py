#!/usr/bin/env python3
"""Optional local-GPU Blender 4.2+ Cycles high-to-low bake for Timber.

Runs headless (`blender --background --python ... -- <args>`), prefers CUDA on
Cycles and falls back to CPU automatically. The script:

  1. imports a high-poly source and a low-poly target (GLB / glTF / FBX / OBJ),
  2. cleans the low mesh (`remove_doubles`, consistent outward normals),
  3. decimates it to a triangle budget and runs `smart_project` UV unwrapping,
  4. bakes a tangent-space OpenGL (+Y) normal map and a local ambient-occlusion
     map from high to low with Cycles,
  5. wires both maps into the low material and exports a GLB with
     `export_tangents=True`.

This is an optional local-GPU accelerator. The committed CI pipeline stays
100% deterministic on CPU and never invokes Blender.

Example
-------
    blender --background --python scripts/gpu/blender-cycles-bake.py -- \
        --high source/high.glb --low source/low.glb --out out/bake \
        --target-tris 24000 --size 2048 --samples 64 --device auto

Requires: Blender 4.2 or newer with the Cycles add-on enabled.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
import time
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = argv[1:]

    parser = argparse.ArgumentParser(
        description="Headless Blender 4.2+ Cycles GPU high-to-low normal + AO bake.",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    parser.add_argument("--high", required=True, help="High-poly source mesh (.glb/.gltf/.fbx/.obj).")
    parser.add_argument("--low", required=True, help="Low-poly target mesh (.glb/.gltf/.fbx/.obj).")
    parser.add_argument("--out", required=True, help="Output directory for maps and GLB.")
    parser.add_argument("--name", default="", help="Output basename (defaults to the low file stem).")
    parser.add_argument(
        "--target-tris",
        type=int,
        default=0,
        help="Decimate the low mesh to at most this many triangles (0 keeps its count).",
    )
    parser.add_argument("--size", type=int, default=2048, help="Bake texture resolution in pixels.")
    parser.add_argument("--samples", type=int, default=64, help="Cycles samples per bake.")
    parser.add_argument("--margin", type=int, default=16, help="Bake bleed margin in pixels.")
    parser.add_argument(
        "--device",
        choices=("auto", "cuda", "cpu"),
        default="auto",
        help="Cycles device: 'auto' prefers CUDA and falls back to CPU.",
    )
    parser.add_argument(
        "--ao-distance",
        type=float,
        default=0.0,
        help="World-space AO ray distance (0 derives 5%% of the low mesh bounding-box diagonal).",
    )
    parser.add_argument(
        "--remove-doubles-threshold",
        type=float,
        default=1e-5,
        help="Merge-by-distance threshold for remove_doubles.",
    )
    parser.add_argument(
        "--smart-project-angle",
        type=float,
        default=66.0,
        help="Smart UV Project angle limit in degrees.",
    )
    parser.add_argument(
        "--island-margin",
        type=float,
        default=0.02,
        help="Smart UV Project island margin.",
    )
    parser.add_argument("--skip-normal", action="store_true", help="Skip the normal-map bake.")
    parser.add_argument("--skip-ao", action="store_true", help="Skip the AO bake.")
    parser.add_argument(
        "--no-export",
        action="store_true",
        help="Bake maps only; do not export the GLB.",
    )
    return parser.parse_args(argv)


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_meshes(path: Path, name: str) -> bpy.types.Object:
    suffix = path.suffix.lower()
    before = set(bpy.data.objects)
    if suffix in {".glb", ".gltf"}:
        bpy.ops.import_scene.gltf(filepath=str(path))
    elif suffix == ".fbx":
        bpy.ops.import_scene.fbx(filepath=str(path))
    elif suffix == ".obj":
        if hasattr(bpy.ops.wm, "obj_import"):
            bpy.ops.wm.obj_import(filepath=str(path))
        else:  # pragma: no cover - older Blender fallback
            bpy.ops.import_scene.obj(filepath=str(path))
    else:
        raise ValueError(f"Unsupported mesh format: {path}")

    imported = [obj for obj in bpy.data.objects if obj not in before and obj.type == "MESH"]
    if not imported:
        raise RuntimeError(f"No mesh objects imported from {path}")

    bpy.ops.object.select_all(action="DESELECT")
    for obj in imported:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = imported[0]
    if len(imported) > 1:
        bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return joined


def triangle_count(obj: bpy.types.Object) -> int:
    mesh = obj.data
    return sum(max(0, len(poly.vertices) - 2) for poly in mesh.polygons)


def bounding_box_diagonal(obj: bpy.types.Object) -> float:
    corners = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
    low = Vector((min(c.x for c in corners), min(c.y for c in corners), min(c.z for c in corners)))
    high = Vector((max(c.x for c in corners), max(c.y for c in corners), max(c.z for c in corners)))
    return (high - low).length


def clean_low_mesh(obj: bpy.types.Object, args: argparse.Namespace) -> dict:
    before_tris = triangle_count(obj)

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    if args.remove_doubles_threshold > 0:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=args.remove_doubles_threshold)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    if args.target_tris > 0 and before_tris > args.target_tris:
        modifier = obj.modifiers.new(name="TimberDecimate", type="DECIMATE")
        modifier.decimate_type = "COLLAPSE"
        modifier.ratio = max(0.0001, args.target_tris / float(before_tris))
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)

    # Smart UV Project on the cleaned, decimated low mesh.
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(args.smart_project_angle),
        island_margin=args.island_margin,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=False,
    )
    bpy.ops.object.mode_set(mode="OBJECT")

    return {"tris_before": before_tris, "tris_after": triangle_count(obj)}


def configure_cycles(scene: bpy.types.Scene, device_request: str, samples: int) -> str:
    scene.render.engine = "CYCLES"
    scene.cycles.samples = max(1, samples)
    scene.cycles.use_denoising = False
    scene.cycles.use_adaptive_sampling = False

    if device_request == "cpu":
        scene.cycles.device = "CPU"
        return "CPU"

    cuda_ready = False
    try:
        preferences = bpy.context.preferences.addons["cycles"].preferences
        preferences.compute_device_type = "CUDA"
        preferences.get_devices()
        for device in preferences.devices:
            device.use = device.type == "CUDA"
            if device.type == "CUDA":
                cuda_ready = True
    except Exception as error:  # noqa: BLE001 - fall back to CPU on any driver issue
        print(f"[timber-bake] CUDA device probe failed: {error}", file=sys.stderr)

    if cuda_ready:
        scene.cycles.device = "GPU"
        return "CUDA"
    if device_request == "cuda":
        print("[timber-bake] CUDA requested but unavailable; falling back to CPU.", file=sys.stderr)
    scene.cycles.device = "CPU"
    return "CPU"


def create_image(name: str, size: int, color: tuple[float, float, float, float]):
    image = bpy.data.images.new(name=name, width=size, height=size, alpha=False)
    image.colorspace_settings.name = "Non-Color"
    image.generated_color = color
    return image


def setup_bake_material(
    low: bpy.types.Object,
    normal_image: bpy.types.Image | None,
    ao_image: bpy.types.Image | None,
) -> dict:
    material = bpy.data.materials.new(name=f"{low.name}_Baked")
    material.use_nodes = True
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    for node in list(nodes):
        nodes.remove(node)

    output = nodes.new("ShaderNodeOutputMaterial")
    output.location = (600, 0)
    principled = nodes.new("ShaderNodeBsdfPrincipled")
    principled.location = (260, 0)
    links.new(principled.outputs["BSDF"], output.inputs["Surface"])

    normal_tex_node = None
    ao_tex_node = None

    if normal_image is not None:
        normal_tex_node = nodes.new("ShaderNodeTexImage")
        normal_tex_node.label = "Normal Bake Target"
        normal_tex_node.image = normal_image
        normal_tex_node.location = (-560, 180)
        normal_map = nodes.new("ShaderNodeNormalMap")
        normal_map.location = (-160, 180)
        normal_map.inputs["Strength"].default_value = 1.0
        links.new(normal_tex_node.outputs["Color"], normal_map.inputs["Color"])
        links.new(normal_map.outputs["Normal"], principled.inputs["Normal"])

    if ao_image is not None:
        ao_tex_node = nodes.new("ShaderNodeTexImage")
        ao_tex_node.label = "AO Bake Target"
        ao_tex_node.image = ao_image
        ao_tex_node.location = (-560, -220)

        # Blender's glTF exporter reads AO from a "glTF Material Output" group.
        group = bpy.data.node_groups.get("glTF Material Output")
        if group is None:
            group = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
            group.interface.new_socket(
                name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat"
            )
        group_node = nodes.new("ShaderNodeGroup")
        group_node.node_tree = group
        group_node.location = (260, -220)
        links.new(ao_tex_node.outputs["Color"], group_node.inputs["Occlusion"])

    low.data.materials.clear()
    low.data.materials.append(material)
    for polygon in low.data.polygons:
        polygon.material_index = 0

    return {"material": material, "normal_node": normal_tex_node, "ao_node": ao_tex_node}


def select_for_bake(low: bpy.types.Object, high: bpy.types.Object) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    high.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low


def save_image(image: bpy.types.Image, path: Path) -> None:
    image.filepath_raw = str(path)
    image.file_format = "PNG"
    image.colorspace_settings.name = "Non-Color"
    image.save()


def bake_normal(
    scene: bpy.types.Scene,
    low: bpy.types.Object,
    high: bpy.types.Object,
    image: bpy.types.Image,
    normal_node,
    args: argparse.Namespace,
    bbox_diagonal: float,
) -> float:
    started = time.perf_counter()
    low.data.materials[0].node_tree.nodes.active = normal_node
    select_for_bake(low, high)

    bake = scene.render.bake
    bake.use_selected_to_active = True
    bake.use_clear = True
    bake.margin = args.margin
    bake.cage_extrusion = max(bbox_diagonal * 0.02, 1e-4)
    bake.max_ray_distance = max(bbox_diagonal * 0.1, 1e-3)
    bake.normal_space = "TANGENT"
    bake.normal_r = "POS_X"
    bake.normal_g = "POS_Y"  # OpenGL +Y green-up tangent-space convention
    bake.normal_b = "POS_Z"

    bpy.ops.object.bake(type="NORMAL")
    return time.perf_counter() - started


def bake_ao(
    scene: bpy.types.Scene,
    low: bpy.types.Object,
    high: bpy.types.Object,
    image: bpy.types.Image,
    ao_node,
    args: argparse.Namespace,
    bbox_diagonal: float,
) -> float:
    started = time.perf_counter()
    low.data.materials[0].node_tree.nodes.active = ao_node
    select_for_bake(low, high)

    if scene.world is None:
        scene.world = bpy.data.worlds.new("TimberBakeWorld")
    ao_distance = args.ao_distance if args.ao_distance > 0 else max(bbox_diagonal * 0.05, 1e-4)
    scene.world.light_settings.distance = ao_distance

    bake = scene.render.bake
    bake.use_selected_to_active = True
    bake.use_clear = True
    bake.margin = args.margin
    bake.cage_extrusion = max(bbox_diagonal * 0.02, 1e-4)
    bake.max_ray_distance = max(bbox_diagonal * 0.1, 1e-3)

    bpy.ops.object.bake(type="AO")
    return time.perf_counter() - started


def export_glb(low: bpy.types.Object, path: Path) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_tangents=True,
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
        export_yup=True,
    )


def main() -> int:
    args = parse_args()
    high_path = Path(args.high).expanduser().resolve()
    low_path = Path(args.low).expanduser().resolve()
    out_dir = Path(args.out).expanduser().resolve()
    if not high_path.is_file():
        raise FileNotFoundError(f"High mesh not found: {high_path}")
    if not low_path.is_file():
        raise FileNotFoundError(f"Low mesh not found: {low_path}")
    out_dir.mkdir(parents=True, exist_ok=True)
    name = args.name or low_path.stem

    started = time.perf_counter()
    reset_scene()
    scene = bpy.context.scene
    device = configure_cycles(scene, args.device, args.samples)

    high = import_meshes(high_path, "TimberHigh")
    low = import_meshes(low_path, "TimberLow")
    mesh_report = clean_low_mesh(low, args)
    bbox_diagonal = bounding_box_diagonal(low)

    normal_image = None if args.skip_normal else create_image(
        f"{name}_normal", args.size, (0.5, 0.5, 1.0, 1.0)
    )
    ao_image = None if args.skip_ao else create_image(f"{name}_ao", args.size, (1.0, 1.0, 1.0, 1.0))
    nodes = setup_bake_material(low, normal_image, ao_image)

    outputs: dict[str, str] = {}
    timings: dict[str, float] = {}

    if normal_image is not None:
        timings["normal_bake_seconds"] = round(
            bake_normal(scene, low, high, normal_image, nodes["normal_node"], args, bbox_diagonal), 4
        )
        normal_path = out_dir / f"{name}.normal.png"
        save_image(normal_image, normal_path)
        outputs["normal"] = str(normal_path)

    if ao_image is not None:
        timings["ao_bake_seconds"] = round(
            bake_ao(scene, low, high, ao_image, nodes["ao_node"], args, bbox_diagonal), 4
        )
        ao_path = out_dir / f"{name}.ao.png"
        save_image(ao_image, ao_path)
        outputs["ao"] = str(ao_path)

    if not args.no_export:
        glb_path = out_dir / f"{name}.glb"
        export_glb(low, glb_path)
        outputs["glb"] = str(glb_path)

    summary = {
        "device": device,
        "bake_size": args.size,
        "samples": args.samples,
        "normal_convention": "OpenGL +Y tangent-space",
        "tris_before": mesh_report["tris_before"],
        "tris_after": mesh_report["tris_after"],
        "high_tris": triangle_count(high),
        "timings": timings,
        "total_seconds": round(time.perf_counter() - started, 4),
        "outputs": outputs,
    }
    print(json.dumps(summary))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
