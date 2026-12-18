# Optional GPU helpers (`scripts/gpu/`)

Two local-GPU accelerators used while authoring heritage assets. They are
**optional**: the committed CI pipeline (`make verify/all`) runs 100%
deterministically on CPU, never imports these scripts and needs no GPU,
Blender install or model download.

| Script | Purpose | Runtime (verified RTX 3090 24 GB) |
| --- | --- | --- |
| `neural-depth-relief.py` | Depth-banded monument silhouettes + neural tangent-space normals and multi-radius local AO | 0.16–0.34 s per image (Depth-Anything-V2-Large) |
| `blender-cycles-bake.py` | Headless Blender 4.2+ Cycles CUDA high-to-low normal + AO bake and GLB export | 3–7 s per bake |

Both scripts are parameterized CLIs that print a JSON summary per input so runs
can be logged and compared. They contain no credentials and write only to the
`--output-dir` / `--out` you pass.

## `neural-depth-relief.py`

Runs HuggingFace `depth-anything/Depth-Anything-V2-Large-hf` on CUDA, Apple MPS
or CPU (`--device auto` picks CUDA → MPS → CPU). It is used for two things:

- **`silhouette`** — estimates relative depth from a real monument photo, keeps
  the closest `--foreground-fraction` of the frame as foreground (dropping sky
  and foliage), quantizes depth into `--bands` luminance bands, and writes an
  RGBA silhouette plus a grayscale mask.
- **`relief`** — treats an orthographic relief texture's estimated depth as a
  height field, smooths it to suppress noise, differentiates it into a
  tangent-space **OpenGL `+Y`** normal map, and builds a multi-radius local
  ambient-occlusion map. This replaces the earlier Sobel-from-RGB-luma normal
  approximation.

### Setup

```bash
python3 -m venv .venv-gpu
source .venv-gpu/bin/activate
pip install torch transformers pillow numpy
```

The first run downloads the model weights from HuggingFace (network access is
only needed for that download). The model and libraries are not vendored.

### Usage

```bash
# Depth-banded silhouette from a real photo (default model: Depth-Anything-V2-Large)
python scripts/gpu/neural-depth-relief.py silhouette \
  --input docs/real-chua-mot-cot-reference.jpg \
  --output-dir out/gpu/silhouette \
  --bands 6 \
  --foreground-fraction 0.35 \
  --device auto

# Normal map (OpenGL +Y) + multi-radius local AO from a relief texture
python scripts/gpu/neural-depth-relief.py relief \
  --input textures/frieze_relief.png \
  --output-dir out/gpu/relief \
  --normal-strength 3.0 \
  --smooth-sigma 1.0 \
  --ao-radii 4,12,32 \
  --ao-strength 6.0 \
  --device auto
```

`--input` accepts one or more files or directories. `--max-side N` downscales
large inputs before inference (0 keeps the native resolution).

| Flag | Applies to | Default | Meaning |
| --- | --- | --- | --- |
| `--model` | both | `depth-anything/Depth-Anything-V2-Large-hf` | HuggingFace depth model id. |
| `--device` | both | `auto` | `auto`, `cuda`, `mps` or `cpu`. |
| `--max-side` | both | `0` | Longest-side cap in pixels; 0 keeps the source size. |
| `--input` | both | required | Input image file(s) or directory(ies). |
| `--output-dir` | both | required | Destination directory for PNG maps. |
| `--save-depth` | both | off | Also save the normalized 16-bit depth/height map. |
| `--bands` | `silhouette` | `6` | Number of depth luminance bands. |
| `--foreground-fraction` | `silhouette` | `0.35` | Expected monument share of the frame; sets the background cutoff. |
| `--smooth-sigma` | both | `2.0` / `1.0` | Gaussian sigma (px) before masking/banding or differentiation. |
| `--mask-feather` | `silhouette` | `1.5` | Gaussian sigma (px) for the alpha edge. |
| `--band-background` | `silhouette` | off | Opaque dark background instead of transparent alpha. |
| `--normal-strength` | `relief` | `3.0` | Height-to-slope multiplier. |
| `--ao-radii` | `relief` | `4,12,32` | Comma-separated AO sampling radii in pixels. |
| `--ao-strength` | `relief` | `6.0` | Cavity darkening multiplier. |
| `--ao-floor` | `relief` | `0.0` | Minimum AO value in `[0, 1]`. |
| `--invert-depth` | `relief` | off | Invert depth polarity before treating it as height. |

Outputs per input `<stem>`:

- `silhouette` → `<stem>.silhouette.png` (RGBA), `<stem>.mask.png` (L)
- `relief` → `<stem>.normal.png` (RGB, OpenGL `+Y`), `<stem>.ao.png` (L)
- `--save-depth` → `<stem>.depth.png` (silhouette) or `<stem>.height.png` (relief), 16-bit

## `blender-cycles-bake.py`

Headless Blender 4.2+ script. It imports the high- and low-poly meshes (GLB,
glTF, FBX or OBJ), merges vertices (`remove_doubles`), recalculates consistent
normals, decimates the low mesh to `--target-tris`, unwraps with
`smart_project`, bakes a tangent-space OpenGL `+Y` normal map and a local AO
map with Cycles selected-to-active, wires both into a material (including the
`glTF Material Output` occlusion group), and exports a GLB with
`export_tangents=True`.

Cycles uses **CUDA** when a CUDA device is available and falls back to **CPU**
otherwise; `--device cuda` warns and falls back if no CUDA device is present.

### Setup

Install Blender 4.2 or newer and run it from the command line. No Python
packages need to be installed into Blender.

### Usage

```bash
blender --background --python scripts/gpu/blender-cycles-bake.py -- \
  --high source/high.glb \
  --low source/low.glb \
  --out out/gpu/bake \
  --target-tris 24000 \
  --size 2048 \
  --samples 64 \
  --margin 16 \
  --device auto
```

Arguments after `--` are parsed by the script:

| Flag | Default | Meaning |
| --- | --- | --- |
| `--high` | required | High-poly source mesh (`.glb`, `.gltf`, `.fbx`, `.obj`). |
| `--low` | required | Low-poly target mesh. |
| `--out` | required | Output directory. |
| `--name` | low file stem | Basename for outputs. |
| `--target-tris` | `0` | Decimate low mesh to at most this many triangles (0 keeps count). |
| `--size` | `2048` | Bake texture size in pixels. |
| `--samples` | `64` | Cycles samples per bake. |
| `--margin` | `16` | Bake bleed margin in pixels. |
| `--device` | `auto` | `auto` (CUDA, then CPU), `cuda` or `cpu`. |
| `--ao-distance` | `0` | World-space AO ray distance; 0 uses 5% of the low mesh bounding-box diagonal. |
| `--remove-doubles-threshold` | `1e-5` | Merge-by-distance threshold. |
| `--smart-project-angle` | `66` | Smart UV Project angle limit (degrees). |
| `--island-margin` | `0.02` | Smart UV Project island margin. |
| `--skip-normal` / `--skip-ao` | off | Skip the corresponding bake. |
| `--no-export` | off | Bake maps only; skip GLB export. |

Outputs in `--out`:

- `<name>.normal.png` — tangent-space OpenGL `+Y` normal map (Non-Color)
- `<name>.ao.png` — local ambient occlusion map (Non-Color)
- `<name>.glb` — decimated low mesh with tangents and the baked material

## Why these are optional

The shipped assets are pre-baked and committed, and the verification suite
(`make verify/all`) is deterministic, CPU-only and offline. These scripts exist
only so a contributor with a local GPU can regenerate silhouettes, neural
normal/AO maps or baked high-to-low meshes faster. They are never called by
`make verify/all`, the orchestrator stages or the viewer at runtime.
