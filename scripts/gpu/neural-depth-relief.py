#!/usr/bin/env python3
"""Optional local-GPU neural depth helper for Timber heritage assets.

Uses HuggingFace `depth-anything/Depth-Anything-V2-Large-hf` (Depth Anything V2
Large, HF transformers format) on CUDA, Apple MPS or CPU to do two jobs:

  1. silhouette  -- turn real monument photographs into clean depth-banded
                    silhouettes with the background foliage / sky masked out.
  2. relief      -- turn orthographic relief textures into zero-noise neural
                    tangent-space normal maps (OpenGL +Y) and multi-radius
                    local ambient-occlusion maps, replacing the old
                    Sobel-from-RGB-luma approximation.

These are optional local-GPU accelerators. The committed CI pipeline stays
100% deterministic on CPU and never imports this script.

Examples
--------
    python scripts/gpu/neural-depth-relief.py silhouette \
        --input docs/real-chua-mot-cot-reference.jpg --output-dir out/silhouette

    python scripts/gpu/neural-depth-relief.py relief \
        --input textures/frieze_relief.png --output-dir out/relief \
        --normal-strength 4.0 --ao-radii 4,12,32

Requires: torch, transformers, pillow, numpy.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Iterable, Sequence

DEFAULT_MODEL = "depth-anything/Depth-Anything-V2-Large-hf"
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".tif", ".tiff", ".bmp"}


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Neural depth helper: depth-banded monument silhouettes and "
            "tangent-space normal + local AO maps."
        ),
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    parser.add_argument(
        "--model",
        default=DEFAULT_MODEL,
        help="HuggingFace depth model id.",
    )
    parser.add_argument(
        "--device",
        choices=("auto", "cuda", "mps", "cpu"),
        default="auto",
        help="Inference device ('auto' picks CUDA, then MPS, then CPU).",
    )
    parser.add_argument(
        "--max-side",
        type=int,
        default=0,
        help="Downscale inputs so the longest side is at most this many pixels (0 keeps size).",
    )

    sub = parser.add_subparsers(dest="command", required=True)

    def add_common(p: argparse.ArgumentParser) -> None:
        p.add_argument(
            "--input",
            required=True,
            nargs="+",
            help="Input image file(s) or directory(ies).",
        )
        p.add_argument(
            "--output-dir",
            required=True,
            help="Directory for generated PNG maps.",
        )
        p.add_argument(
            "--save-depth",
            action="store_true",
            help="Also write the normalized 16-bit raw depth map (<stem>.depth.png).",
        )

    sil = sub.add_parser(
        "silhouette",
        help="Depth-banded silhouette with background foliage/sky masked out.",
    )
    add_common(sil)
    sil.add_argument(
        "--bands",
        type=int,
        default=6,
        help="Number of luminance depth bands in the silhouette.",
    )
    sil.add_argument(
        "--foreground-fraction",
        type=float,
        default=0.35,
        help=(
            "Expected share of the frame occupied by the monument. Used to "
            "place the depth threshold that drops the far background."
        ),
    )
    sil.add_argument(
        "--smooth-sigma",
        type=float,
        default=2.0,
        help="Gaussian sigma (pixels) applied to depth before masking/banding.",
    )
    sil.add_argument(
        "--mask-feather",
        type=float,
        default=1.5,
        help="Gaussian sigma (pixels) for the silhouette alpha edge.",
    )
    sil.add_argument(
        "--band-background",
        action="store_true",
        help="Paint the masked-out background with the darkest band instead of transparent alpha.",
    )

    relief = sub.add_parser(
        "relief",
        help="Tangent-space OpenGL normal map and multi-radius local AO from relief depth.",
    )
    add_common(relief)
    relief.add_argument(
        "--normal-strength",
        type=float,
        default=3.0,
        help="Height-to-slope multiplier for the tangent-space normal map.",
    )
    relief.add_argument(
        "--smooth-sigma",
        type=float,
        default=1.0,
        help="Gaussian sigma (pixels) applied to depth before differentiation (noise suppression).",
    )
    relief.add_argument(
        "--ao-radii",
        default="4,12,32",
        help="Comma-separated local AO sampling radii in pixels.",
    )
    relief.add_argument(
        "--ao-strength",
        type=float,
        default=6.0,
        help="Local cavity darkening multiplier for the AO map.",
    )
    relief.add_argument(
        "--ao-floor",
        type=float,
        default=0.0,
        help="Minimum AO value in [0, 1].",
    )
    relief.add_argument(
        "--invert-depth",
        action="store_true",
        help="Treat smaller model depth as closer (use if the input is a height field with inverted polarity).",
    )

    return parser.parse_args(argv)


def collect_inputs(raw_inputs: Iterable[str]) -> list[Path]:
    paths: list[Path] = []
    for raw in raw_inputs:
        path = Path(raw)
        if path.is_dir():
            paths.extend(
                sorted(
                    child
                    for child in path.iterdir()
                    if child.is_file() and child.suffix.lower() in IMAGE_EXTENSIONS
                )
            )
        elif path.is_file():
            paths.append(path)
        else:
            raise FileNotFoundError(f"Input not found: {raw}")
    if not paths:
        raise ValueError("No input images found.")
    return paths


def resolve_device(requested: str, torch_module):
    if requested == "cpu":
        return torch_module.device("cpu")
    if requested == "cuda":
        if not torch_module.cuda.is_available():
            raise RuntimeError("CUDA requested but torch.cuda.is_available() is false.")
        return torch_module.device("cuda")
    if requested == "mps":
        mps = getattr(torch_module.backends, "mps", None)
        if mps is None or not mps.is_available():
            raise RuntimeError("MPS requested but torch.backends.mps.is_available() is false.")
        return torch_module.device("mps")
    if torch_module.cuda.is_available():
        return torch_module.device("cuda")
    mps = getattr(torch_module.backends, "mps", None)
    if mps is not None and mps.is_available():
        return torch_module.device("mps")
    return torch_module.device("cpu")


class DepthEstimator:
    """Lazy HuggingFace Depth Anything V2 wrapper with deterministic inference."""

    def __init__(self, model_id: str, device_request: str):
        import torch
        from transformers import AutoImageProcessor, AutoModelForDepthEstimation

        self.torch = torch
        self.device = resolve_device(device_request, torch)
        torch.manual_seed(0)
        self.processor = AutoImageProcessor.from_pretrained(model_id)
        self.model = AutoModelForDepthEstimation.from_pretrained(model_id)
        self.model.to(self.device)
        self.model.eval()

    def estimate(self, image):
        """Return a float32 torch tensor (H, W) of relative depth, higher = closer."""
        torch = self.torch
        inputs = self.processor(images=image, return_tensors="pt")
        inputs = {key: value.to(self.device) for key, value in inputs.items()}
        with torch.inference_mode():
            predicted = self.model(**inputs).predicted_depth
        predicted = torch.nn.functional.interpolate(
            predicted.unsqueeze(1),
            size=(image.height, image.width),
            mode="bicubic",
            align_corners=False,
        ).squeeze(1).squeeze(0)
        depth = predicted.float()
        lo = depth.min()
        hi = depth.max()
        if float(hi - lo) <= 1e-8:
            return torch.zeros_like(depth)
        return (depth - lo) / (hi - lo)


def gaussian_kernel(torch, sigma: float, radius: int | None = None):
    if sigma <= 0:
        return None
    if radius is None:
        radius = max(1, int(round(sigma * 3.0)))
    coords = torch.arange(-radius, radius + 1, dtype=torch.float32)
    kernel = torch.exp(-(coords**2) / (2.0 * sigma * sigma))
    kernel = kernel / kernel.sum()
    return kernel, radius


def gaussian_blur(torch, image, sigma: float):
    """Separable Gaussian blur on a (H, W) float tensor with reflect padding."""
    if sigma <= 0:
        return image
    built = gaussian_kernel(torch, sigma)
    assert built is not None
    kernel, radius = built
    kernel = kernel.to(device=image.device, dtype=image.dtype)
    padded = torch.nn.functional.pad(
        image.unsqueeze(0).unsqueeze(0),
        (radius, radius, radius, radius),
        mode="reflect",
    )
    horizontal = torch.nn.functional.conv2d(
        padded, kernel.view(1, 1, 1, -1), padding=(0, 0)
    )
    vertical = torch.nn.functional.conv2d(
        horizontal, kernel.view(1, 1, -1, 1), padding=(0, 0)
    )
    return vertical.squeeze(0).squeeze(0)


def resize_for_inference(image, max_side: int):
    if max_side <= 0:
        return image
    longest = max(image.width, image.height)
    if longest <= max_side:
        return image
    scale = max_side / float(longest)
    size = (max(1, int(round(image.width * scale))), max(1, int(round(image.height * scale))))
    return image.resize(size, resample=3)  # PIL.Image.BICUBIC


def tensor_to_uint8(torch, tensor, mode: str):
    """Convert a (H, W) or (H, W, 3) float tensor in [0, 1] to a PIL image."""
    import numpy as np
    from PIL import Image

    array = tensor.detach().to("cpu").clamp(0.0, 1.0).numpy()
    array = np.round(array * 255.0).astype(np.uint8)
    return Image.fromarray(array, mode=mode)


def run_silhouette(args: argparse.Namespace, estimator: DepthEstimator) -> list[dict]:
    import numpy as np
    from PIL import Image

    torch = estimator.torch
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    records: list[dict] = []

    for source in collect_inputs(args.input):
        started = time.perf_counter()
        image = Image.open(source).convert("RGB")
        if args.max_side > 0 and max(image.width, image.height) > args.max_side:
            image = resize_for_inference(image, args.max_side)

        depth = estimator.estimate(image).to(estimator.device)
        smoothed = gaussian_blur(torch, depth, args.smooth_sigma)

        fraction = min(max(args.foreground_fraction, 0.01), 0.99)
        flat = smoothed.flatten()
        # Higher depth = closer. Keep the closest `fraction` of the frame as foreground.
        quantile = torch.quantile(flat, 1.0 - fraction)
        mask = (smoothed >= quantile).float()
        if args.mask_feather > 0:
            mask = gaussian_blur(torch, mask, args.mask_feather)
        alpha = mask.clamp(0.0, 1.0)

        bands = max(2, args.bands)
        band_index = torch.clamp((smoothed * bands).floor(), 0, bands - 1)
        luminance = band_index / float(bands - 1)
        # Lift foreground bands slightly so the silhouette reads cleanly on paper.
        luminance = luminance * (0.25 + 0.75 * alpha)

        rgb = torch.stack([luminance, luminance, luminance], dim=-1)
        if args.band_background:
            silhouette = tensor_to_uint8(torch, rgb, "RGB")
        else:
            alpha_channel = alpha.unsqueeze(-1)
            rgba = torch.cat([rgb, alpha_channel], dim=-1)
            silhouette = tensor_to_uint8(torch, rgba, "RGBA")

        silhouette_path = output_dir / f"{source.stem}.silhouette.png"
        silhouette.save(silhouette_path)
        mask_path = output_dir / f"{source.stem}.mask.png"
        tensor_to_uint8(torch, alpha, "L").save(mask_path)

        outputs = {"silhouette": str(silhouette_path), "mask": str(mask_path)}
        if args.save_depth:
            depth_path = output_dir / f"{source.stem}.depth.png"
            depth_u16 = (smoothed.detach().cpu().clamp(0.0, 1.0).numpy() * 65535.0).round().astype(
                np.uint16
            )
            Image.fromarray(depth_u16, mode="I;16").save(depth_path)
            outputs["depth"] = str(depth_path)

        elapsed = time.perf_counter() - started
        record = {
            "command": "silhouette",
            "input": str(source),
            "size": [image.width, image.height],
            "bands": bands,
            "threshold": round(float(quantile), 6),
            "seconds": round(elapsed, 4),
            "outputs": outputs,
        }
        records.append(record)
        print(json.dumps(record))
    return records


def compute_normals(torch, height, strength: float):
    """Tangent-space OpenGL (+Y up) normal map from a (H, W) height tensor."""
    padded = torch.nn.functional.pad(
        height.unsqueeze(0).unsqueeze(0), (1, 1, 1, 1), mode="replicate"
    ).squeeze(0).squeeze(0)
    # Central differences: columns increase right (+X), rows increase down (-Y in OpenGL).
    dh_dx = (padded[1:-1, 2:] - padded[1:-1, :-2]) * 0.5
    dh_drow = (padded[2:, 1:-1] - padded[:-2, 1:-1]) * 0.5
    nx = -dh_dx * strength
    ny = dh_drow * strength
    nz = torch.ones_like(nx)
    norm = torch.sqrt(nx * nx + ny * ny + nz * nz).clamp_min(1e-8)
    return torch.stack([nx / norm, ny / norm, nz / norm], dim=-1)


def compute_ao(torch, height, radii: Sequence[float], strength: float, floor: float):
    """Multi-radius local ambient occlusion from cavity depth differences."""
    cavity = torch.zeros_like(height)
    weight_total = 0.0
    for radius in radii:
        if radius <= 0:
            continue
        blurred = gaussian_blur(torch, height, radius)
        local = (blurred - height).clamp_min(0.0)
        # Nearer radii describe tight grooves; larger radii capture broad recesses.
        weight = 1.0 / (1.0 + radius * 0.05)
        cavity = cavity + local * weight
        weight_total += weight
    if weight_total > 0:
        cavity = cavity / weight_total
    ao = 1.0 - strength * cavity
    return ao.clamp(floor, 1.0)


def run_relief(args: argparse.Namespace, estimator: DepthEstimator) -> list[dict]:
    from PIL import Image

    torch = estimator.torch
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    radii = [float(part) for part in args.ao_radii.split(",") if part.strip()]
    if not radii:
        raise ValueError("--ao-radii must contain at least one positive radius.")
    records: list[dict] = []

    for source in collect_inputs(args.input):
        started = time.perf_counter()
        image = resize_for_inference(Image.open(source).convert("RGB"), args.max_side)
        depth = estimator.estimate(image).to(estimator.device)
        height = (1.0 - depth) if args.invert_depth else depth
        height = gaussian_blur(torch, height, args.smooth_sigma)

        normals = compute_normals(torch, height, args.normal_strength)
        normal_rgb = normals * 0.5 + 0.5
        normal_path = output_dir / f"{source.stem}.normal.png"
        tensor_to_uint8(torch, normal_rgb, "RGB").save(normal_path)

        ao = compute_ao(torch, height, radii, args.ao_strength, args.ao_floor)
        ao_path = output_dir / f"{source.stem}.ao.png"
        tensor_to_uint8(torch, ao, "L").save(ao_path)

        outputs = {"normal": str(normal_path), "ao": str(ao_path)}
        if args.save_depth:
            import numpy as np
            from PIL import Image

            depth_path = output_dir / f"{source.stem}.height.png"
            depth_u16 = (height.detach().cpu().clamp(0.0, 1.0).numpy() * 65535.0).round().astype(
                np.uint16
            )
            Image.fromarray(depth_u16, mode="I;16").save(depth_path)
            outputs["height"] = str(depth_path)

        elapsed = time.perf_counter() - started
        record = {
            "command": "relief",
            "input": str(source),
            "size": [image.width, image.height],
            "normal_convention": "OpenGL +Y",
            "normal_strength": args.normal_strength,
            "smooth_sigma": args.smooth_sigma,
            "ao_radii": radii,
            "ao_strength": args.ao_strength,
            "seconds": round(elapsed, 4),
            "outputs": outputs,
        }
        records.append(record)
        print(json.dumps(record))
    return records


def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        estimator = DepthEstimator(args.model, args.device)
    except ImportError as error:
        print(
            "Missing Python dependency. Install with: pip install torch transformers pillow numpy\n"
            f"Original error: {error}",
            file=sys.stderr,
        )
        return 2

    if args.command == "silhouette":
        run_silhouette(args, estimator)
    elif args.command == "relief":
        run_relief(args, estimator)
    else:  # pragma: no cover - argparse enforces the choices
        raise ValueError(f"Unknown command: {args.command}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
