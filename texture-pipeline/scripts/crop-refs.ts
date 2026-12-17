import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import {
  isMainModule,
  parseMonumentArg,
  PROJECT_ROOT,
  refCropsDir,
} from "../src/paths";

/** Real photograph of Chùa Một Cột that the reference crops are taken from. */
export const REFERENCE_IMAGE_PATH = path.resolve(
  PROJECT_ROOT,
  "../docs/real-chua-mot-cot-reference.jpg",
);

/** Source image is 809x680; crop boxes are [left, top, width, height]. */
export type RefCropBox = {
  file: string;
  left: number;
  top: number;
  width: number;
  height: number;
  covers: string;
};

export const REF_CROP_BOXES: RefCropBox[] = [
  {
    file: "lim_wood.jpg",
    left: 450,
    top: 298,
    width: 100,
    height: 140,
    covers: "Dark aged lim timber post, tie beam and diagonal strut under the pavilion floor.",
  },
  {
    file: "lime_plaster.jpg",
    left: 325,
    top: 385,
    width: 110,
    height: 110,
    covers: "Weathered lime-plaster face of the stair base wall, rain streaks, no harsh shadow.",
  },
  {
    file: "terracotta_tile.jpg",
    left: 350,
    top: 142,
    width: 105,
    height: 68,
    covers: "Frontal field of old terracotta roof tiles on the left roof slope.",
  },
  {
    file: "limestone.jpg",
    left: 765,
    top: 556,
    width: 42,
    height: 62,
    covers: "Grey limestone body of the pond-corner pillar below the lotus finial.",
  },
  {
    file: "glazed_green.jpg",
    left: 545,
    top: 583,
    width: 115,
    height: 68,
    covers: "Two green-glazed ventilation bricks and their stone frame around the pond balustrade.",
  },
  {
    file: "brick_tread.jpg",
    left: 220,
    top: 335,
    width: 95,
    height: 75,
    covers: "Red-brown brick stair treads with pale mortar lines, upper flight.",
  },
];

/** Crop one reference patch out of the real photograph and save it as JPEG. */
export async function cropReference(
  sourcePath: string,
  box: RefCropBox,
  destinationDir: string,
): Promise<string> {
  if (!existsSync(sourcePath)) {
    throw new Error(`Missing reference photograph: ${sourcePath}`);
  }
  const metadata = await sharp(sourcePath).metadata();
  const sourceWidth = metadata.width ?? 0;
  const sourceHeight = metadata.height ?? 0;
  if (box.left + box.width > sourceWidth || box.top + box.height > sourceHeight) {
    throw new Error(
      `Crop ${box.file} (${box.left},${box.top} ${box.width}x${box.height}) ` +
        `exceeds the ${sourceWidth}x${sourceHeight} reference photograph`,
    );
  }
  mkdirSync(destinationDir, { recursive: true });
  const destination = path.join(destinationDir, box.file);
  await sharp(sourcePath)
    .extract({ left: box.left, top: box.top, width: box.width, height: box.height })
    .jpeg({ quality: 92 })
    .toFile(destination);
  return destination;
}

async function main(): Promise<void> {
  const monument = parseMonumentArg();
  const destinationDir = refCropsDir(monument);
  for (const box of REF_CROP_BOXES) {
    const destination = await cropReference(
      REFERENCE_IMAGE_PATH,
      box,
      destinationDir,
    );
    console.log(`cropped ${path.basename(destination)} (${box.width}x${box.height})`);
  }
}

if (isMainModule(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
