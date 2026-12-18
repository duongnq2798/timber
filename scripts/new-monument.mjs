#!/usr/bin/env node
/**
 * Scaffold a new monument: directory skeleton plus template YAML/JSON files.
 *
 * Usage:
 *   node scripts/new-monument.mjs <monument-id> [--root <dir>]
 *
 * Existing files are never overwritten; they are reported as skipped.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function scaffoldYaml(id) {
  return `# Declarative heritage sculpt spec for ${id}.
monument: ${id}
maxOutputBytes: 512000
simplifyTriggerBytes: 460800
sculpts:
  - id: mainOrnament
    sourceFile: mainOrnament.glb
    material: lime_plaster
    simplifyTargetTris: null
    meshy:
      mode: text-to-3d
      prompt: "Describe the ${id} heritage sculpt here."
      aiModel: latest
      shouldRemesh: true
      shouldTexture: false
      targetPolycount: 30000
      topology: triangle
    placement:
      kind: anchor
      targetHeightM: 1.0
      position: [0, 0, 0]
      rotationYDeg: 0
`;
}

function monumentEntryJson(id) {
  const entry = {
    id,
    slug: id,
    name: { vi: id, en: id },
    location: { vi: "Việt Nam", en: "Vietnam" },
    assets: {
      modelsBase: `/models/${id}`,
      heritageModelsBase: `/models/${id}/heritage`,
      heritageTexturesBase: `/textures/heritage/${id}`,
      blueprintSvg: `/models/${id}/blueprint.svg`,
      blueprintDownloadName: `${id}-blueprint.svg`,
    },
    modelRotationY: Math.PI,
    partIds: ["pillar"],
    heritageSculptPartIds: [],
    manifest: `monuments/${id}.manifest.json`,
  };
  return `${JSON.stringify(entry, null, 2)}\n`;
}

function monumentManifestJson(id) {
  const manifest = {
    id,
    parts: [
      {
        id: "pillar",
        label: { vi: "Cột", en: "Pillar" },
        description: {
          vi: `Cấu kiện mẫu của ${id}; điền mô tả thật khi có dữ liệu.`,
          en: `Sample part for ${id}; fill in the real description once sourced.`,
        },
        paramKeys: ["pillar.diameter", "pillar.height", "pillar.blocks"],
        explodeOffset: [0, 0.8, 0],
        stageId: "pillar",
      },
    ],
    assembly: {
      durationS: 10,
      dropHeightM: 1.5,
      dropFraction: 0.4,
      stages: [
        {
          id: "pillar",
          seconds: 10,
          parts: ["pillar"],
          label: { vi: "Dựng cột", en: "Raising the pillar" },
          caption: {
            vi: `Dựng cột mẫu của ${id}.`,
            en: `Raising the sample pillar of ${id}.`,
          },
        },
      ],
    },
    cameraPresets: [
      {
        id: "hero",
        shortcut: "1",
        label: { vi: "Toàn cảnh", en: "Overview" },
        framingMode: "fixed",
        fixedPose: {
          position: [6, 3, 6],
          target: [0, 1, 0],
          fov: 42,
        },
      },
    ],
    decor: {
      enabled: false,
      kind: "none",
    },
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

function rawSculptsReadme(id) {
  return `# Raw sculpts for ${id}

Local Meshy downloads live here and are gitignored (\`*.glb\`).
Run \`make sculpts/dry-run MONUMENT=${id}\`, then
\`make sculpts/generate MONUMENT=${id}\` to fetch them via the Meshy API.
`;
}

function refCropsReadme(id) {
  return `# Reference crops for ${id}

Place reference photos / crops here and point \`meshy.imagePath\` in
\`sculpts.yaml\` at them.
`;
}

function templateFiles(id) {
  const sources = `texture-pipeline/SOURCES/${id}`;
  return [
    { path: `data/monuments/${id}.json`, content: monumentEntryJson(id) },
    {
      path: `data/monuments/${id}.manifest.json`,
      content: monumentManifestJson(id),
    },
    { path: `${sources}/sculpts.yaml`, content: scaffoldYaml(id) },
    { path: `${sources}/raw-sculpts/README.md`, content: rawSculptsReadme(id) },
    { path: `${sources}/ref-crops/README.md`, content: refCropsReadme(id) },
  ];
}

/**
 * Create the scaffold for `id` under `root`. Returns created and skipped
 * paths (relative to `root`).
 */
export function scaffoldMonument(id, root) {
  if (!SLUG_PATTERN.test(id)) {
    throw new Error(
      `Invalid monument id "${id}": use a lowercase kebab-case slug (e.g. khue-van-cac)`,
    );
  }
  const created = [];
  const skipped = [];
  for (const file of templateFiles(id)) {
    const absolute = path.join(root, file.path);
    if (existsSync(absolute)) {
      skipped.push(file.path);
      continue;
    }
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, file.content);
    created.push(file.path);
  }
  return { created, skipped };
}

function parseCliArgs(argv) {
  let id = "";
  let root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
  );
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--root") {
      const value = argv[index + 1];
      if (!value) throw new Error("--root requires a directory");
      root = path.resolve(value);
      index += 1;
    } else if (arg.startsWith("--")) {
      throw new Error(`Unknown argument: ${arg}`);
    } else if (id === "") {
      id = arg;
    } else {
      throw new Error(`Unexpected argument: ${arg}`);
    }
  }
  if (id === "") {
    throw new Error("Usage: node scripts/new-monument.mjs <monument-id>");
  }
  return { id, root };
}

const isMain =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  try {
    const { id, root } = parseCliArgs(process.argv.slice(2));
    const { created, skipped } = scaffoldMonument(id, root);
    for (const file of created) console.log(`created ${file}`);
    for (const file of skipped) console.log(`skipped ${file} (exists)`);
    console.log(
      `scaffold for ${id}: ${created.length} created, ${skipped.length} skipped`,
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
