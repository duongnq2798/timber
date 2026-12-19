import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { readEvidence } from "../research/evidence.js";
import { classifyPhotoOctant } from "../research/quality-screen.js";
import { makeMask, type BinaryMask } from "./edt.js";
import type { PoseName } from "./project.js";

// Horizontal spans in the analyst's image coordinate system, top to bottom.
// Compare only the outer elevation. Interior openings require separate photo review.
const trace = z.object({
  photo: z.string().min(1),
  sha256: z.string().length(64),
  widthPx: z.number().positive(),
  heightPx: z.number().positive(),
  spans: z
    .array(
      z.tuple([
        z.number().nonnegative(),
        z.number().nonnegative(),
        z.number().positive(),
      ]),
    )
    .min(8),
  wallWidthPx: z.number().positive(),
  wallWidthM: z.number().positive(),
});
const schema = z.object({
  note: z.string().min(20),
  exclude: z.array(z.string()),
  heightM: z.number().positive(),
  front: trace,
  side: trace,
});

export function loadTraces(root: string, monument: string, width: number) {
  const photos = readEvidence(root, monument);
  const spec = schema.parse(
    JSON.parse(
      readFileSync(
        join(root, "data/research", monument, "traces.json"),
        "utf8",
      ),
    ),
  );
  function mask(pose: PoseName) {
    const t = spec[pose],
      photo = photos.find((p) => p.id === t.photo);
    if (
      !photo ||
      photo.sha256 !== t.sha256 ||
      classifyPhotoOctant(photo) !==
        (pose === "front" ? "front_elevation" : "side_or_back")
    )
      throw Error("Unverified " + pose + " trace");
    if (Math.abs(t.widthPx / t.heightPx - photo.width / photo.height) > 0.01)
      throw Error("Trace aspect ratio mismatch");
    const rows = t.spans;
    for (const [i, [y, l, r]] of rows.entries()) {
      if (
        l >= r ||
        r > t.widthPx ||
        y > t.heightPx ||
        (i && y <= rows[i - 1]![0])
      )
        throw Error("Invalid trace spans");
    }
    const top = rows[0]![0],
      bottom = rows.at(-1)![0];
    const footprint =
      (Math.max(...rows.map(([, l, r]) => r - l)) * t.wallWidthM) /
      t.wallWidthPx;
    const bounds = {
      minU: -footprint / 2,
      maxU: footprint / 2,
      minV: 0,
      maxV: spec.heightM,
    };
    const height = Math.round((width * spec.heightM) / footprint);
    if (height < 32 || height > 4096) throw Error("Invalid trace bounds");
    const result = makeMask(width, height);
    let i = 1;
    for (let y = 2; y < height - 2; y++) {
      const py = top + ((bottom - top) * (y - 1.5)) / (height - 4);
      while (rows[i]![0] < py) i++;
      const [a, l, r] = rows[i - 1]!,
        [b, L, R] = rows[i]!;
      const span =
        ((r - l + ((R - L - r + l) * (py - a)) / (b - a)) * t.wallWidthM) /
        t.wallWidthPx;
      const pad = Math.round((width - (span * (width - 4)) / footprint) / 2);
      result.data.fill(1, width * y + pad, width * (y + 1) - pad);
    }
    return { mask: result, bounds };
  }
  const front = mask("front"),
    side = mask("side");
  if (
    front.mask.height === side.mask.height &&
    front.mask.data.every((v, i) => v === side.mask.data[i]) &&
    spec.front.photo === spec.side.photo
  )
    throw Error("Missing independent elevations");
  return {
    reference: { front: front.mask, side: side.mask },
    bounds: { front: front.bounds, side: side.bounds },
    exclude: spec.exclude,
  };
}

export function outerEnvelope(mask: BinaryMask) {
  for (let j = 0; j < mask.height; j++) {
    const row = mask.data.subarray(j * mask.width, (j + 1) * mask.width);
    const left = row.indexOf(1),
      right = row.lastIndexOf(1);
    if (left >= 0) row.fill(1, left, right + 1);
  }
  return mask;
}
