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

/** Real front-elevation photograph of Khuê Văn Các (Wikimedia, CC BY 4.0). */
export const KHUE_VAN_CAC_REFERENCE_IMAGE_PATH = path.resolve(
  PROJECT_ROOT,
  "SOURCES/khue-van-cac/ref-photos/constellation-of-literature-pavilion-temple-of-literature-ha-47d1c5b7.jpg",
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

/** Source image is 1280x1917; crop boxes are [left, top, width, height]. */
export const KHUE_VAN_CAC_CROP_BOXES: RefCropBox[] = [
  {
    file: "lacquer_red.jpg",
    left: 420,
    top: 630,
    width: 90,
    height: 120,
    covers: "Deep red lacquer timber wall panel beside the round sun window, aged paint.",
  },
  {
    file: "lime_plaster.jpg",
    left: 305,
    top: 1040,
    width: 90,
    height: 120,
    covers: "White lime-plaster carved pillar face with bas-relief, weathered ivory.",
  },
  {
    file: "terracotta_tile.jpg",
    left: 520,
    top: 350,
    width: 130,
    height: 95,
    covers: "Upper roof slope of old red-brown terracotta tiles with moss.",
  },
  {
    file: "limestone.jpg",
    left: 830,
    top: 1390,
    width: 90,
    height: 70,
    covers: "Weathered blue-grey limestone balustrade panel, damp and pale.",
  },
  {
    file: "brick_tread.jpg",
    left: 165,
    top: 1180,
    width: 100,
    height: 110,
    covers: "Old Bat Trang red-orange brick wall with grey mortar joints.",
  },
  {
    file: "lim_wood.jpg",
    left: 430,
    top: 460,
    width: 110,
    height: 40,
    covers: "Dark weathered lim timber beam under the upper roof eave.",
  },
];

/** Reference photograph and crop boxes per monument. */
export const REFERENCE_CONFIG: Record<
  string,
  { imagePath: string; boxes: RefCropBox[] }
> = {
  "chua-mot-cot": {
    imagePath: REFERENCE_IMAGE_PATH,
    boxes: REF_CROP_BOXES,
  },
  "khue-van-cac": {
    imagePath: KHUE_VAN_CAC_REFERENCE_IMAGE_PATH,
    boxes: KHUE_VAN_CAC_CROP_BOXES,
  },
};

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
  const config = REFERENCE_CONFIG[monument];
  if (config === undefined) {
    throw new Error(
      `No reference photograph configured for monument "${monument}"; ` +
        `known monuments: ${Object.keys(REFERENCE_CONFIG).join(", ")}`,
    );
  }
  const destinationDir = refCropsDir(monument);
  for (const box of config.boxes) {
    const destination = await cropReference(
      config.imagePath,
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
