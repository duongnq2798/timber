import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  REFERENCE_IMAGE_PATH,
  isMainModule,
  parseMonumentArg,
  previewsDir,
  PROJECT_ROOT,
  vlmDiffReportPath,
} from "./paths";

/** Fireworks Nexus OpenAI-compatible endpoint and router model. */
export const VLM_ENDPOINT = "https://api.fireworks.ai/inference/v1";
export const VLM_MODEL = "auto";
export const VLM_TIMEOUT_MS = 180_000;

export type RubricCriterion = { id: string; name: string; description: string };

/** Rubric focused on the envelope (đường bao) and proportions (tỷ lệ). */
export const RUBRIC_CRITERIA: RubricCriterion[] = [
  {
    id: "envelope_silhouette",
    name: "Đường bao tổng thể",
    description:
      "Overall silhouette from the four views: square pond base, single central pillar, axial stairway and gate, small square pavilion crowned by a sweeping roof.",
  },
  {
    id: "vertical_proportions",
    name: "Tỷ lệ chiều cao",
    description:
      "Relative heights of pond bank, pillar, pavilion storey, eave line and ridge against the real monument.",
  },
  {
    id: "roof_envelope",
    name: "Đường bao mái",
    description:
      "Roof envelope: four concave slopes, upturned corners with corner finials (đầu đao), ridge line and ridge ornament.",
  },
  {
    id: "base_and_approach",
    name: "Đế hồ, cầu thang và cổng",
    description:
      "Proportions of the pond platform, stair flight, stair side walls and gate relative to the pavilion footprint.",
  },
];

export function buildRubricPrompt(): string {
  const criteria = RUBRIC_CRITERIA.map(
    (criterion) => `- ${criterion.id} (${criterion.name}): ${criterion.description}`,
  ).join("\n");
  return [
    "You are grading a procedural wooden maquette of Chua Mot Cot (One Pillar Pagoda, Hanoi) against a real reference photograph.",
    "Images are provided in this order: (1) reference photograph, (2) model four-view render (Front, Right, Top, ISO), (3) model close-up of the pavilion.",
    "Grade ONLY the envelope (duong bao) and proportions (ty le) of the model relative to the reference. Score each criterion 0-10, where 10 matches the reference envelope and proportions closely.",
    "Criteria:",
    criteria,
    'Respond with ONLY a JSON object, no markdown fences, matching: {"overall": <0-10>, "criteria": [{"id": "<criterion id>", "score": <0-10>, "rationale": "<short reason>", "differences": ["<observed difference>"]}], "summary": "<short verdict>"}',
    "Include every criterion id exactly once.",
  ].join("\n");
}

const CriterionResultSchema = z.object({
  id: z.string(),
  score: z.coerce.number().min(0).max(10),
  rationale: z.string().default(""),
  differences: z.array(z.string()).default([]),
});

export const VlmRubricResultSchema = z.object({
  overall: z.coerce.number().min(0).max(10),
  criteria: z.array(CriterionResultSchema),
  summary: z.string().default(""),
});

export type VlmRubricResult = z.infer<typeof VlmRubricResultSchema>;

export type VlmImageInput = {
  role: string;
  label: string;
  path: string;
  bytes: number;
  dataUrl: string;
};

export type VlmRequestBody = {
  model: string;
  temperature: number;
  max_tokens: number;
  messages: {
    role: "user";
    content: (
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string } }
    )[];
  }[];
};

export type VlmDiffReport = {
  monument: string;
  endpoint: string;
  model: string;
  generatedAt: string;
  images: { role: string; path: string; bytes: number }[];
  rubric: { criteria: RubricCriterion[] };
  latencyMs: number;
  usage: {
    promptTokens: number | null;
    completionTokens: number | null;
    totalTokens: number | null;
  };
  result: VlmRubricResult | null;
  parseError: string | null;
  raw: string | null;
  ok: boolean;
};

/** MIME type for an image file path. */
export function imageMimeType(filePath: string): string {
  const extension = path.extname(filePath).toLowerCase();
  if (extension === ".jpg" || extension === ".jpeg") return "image/jpeg";
  if (extension === ".webp") return "image/webp";
  if (extension === ".png") return "image/png";
  throw new Error(`Unsupported image type for ${filePath}; use .png, .jpg or .webp`);
}

function loadImage(role: string, label: string, filePath: string): VlmImageInput {
  if (!existsSync(filePath)) {
    throw new Error(`Missing VLM diff input ${filePath}; run "make pipeline" first`);
  }
  const bytes = readFileSync(filePath);
  const dataUrl = `data:${imageMimeType(filePath)};base64,${bytes.toString("base64")}`;
  return { role, label, path: filePath, bytes: statSync(filePath).size, dataUrl };
}

/** Build the OpenAI-compatible chat completions request body. */
export function buildVlmRequestBody(images: VlmImageInput[]): VlmRequestBody {
  const content: VlmRequestBody["messages"][number]["content"] = [
    { type: "text", text: buildRubricPrompt() },
  ];
  for (const image of images) {
    content.push({ type: "text", text: image.label });
    content.push({ type: "image_url", image_url: { url: image.dataUrl } });
  }
  return {
    model: VLM_MODEL,
    temperature: 0.2,
    max_tokens: 1500,
    messages: [{ role: "user", content }],
  };
}

/** Parse the model's rubric JSON, tolerating markdown fences or surrounding text. */
export function parseRubricResult(content: string): {
  result: VlmRubricResult | null;
  parseError: string | null;
} {
  const stripped = content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const start = stripped.indexOf("{");
  const end = stripped.lastIndexOf("}");
  if (start === -1 || end < start) {
    return { result: null, parseError: "No JSON object found in response" };
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(stripped.slice(start, end + 1));
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    return { result: null, parseError: `Invalid JSON: ${reason}` };
  }
  const parsed = VlmRubricResultSchema.safeParse(decoded);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    return { result: null, parseError: `Schema mismatch: ${issues}` };
  }
  return { result: parsed.data, parseError: null };
}

type ChatCompletionResponse = {
  choices?: { message?: { content?: string | { type?: string; text?: string }[] } }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
};

function extractContent(payload: ChatCompletionResponse): string | null {
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    const text = content
      .map((part) => (typeof part.text === "string" ? part.text : ""))
      .join("");
    return text.length > 0 ? text : null;
  }
  return null;
}

export type VlmDiffOptions = {
  monument: string;
  apiKey?: string;
  referencePath?: string;
  reportPath?: string;
  fetchFn?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
};

/**
 * Send the model previews and the reference photo to Fireworks Nexus and grade
 * the envelope & proportions rubric. On-demand only; requires NEXUS_API_KEY.
 */
export async function runVlmDiff(options: VlmDiffOptions): Promise<VlmDiffReport> {
  const apiKey = (options.apiKey ?? process.env.NEXUS_API_KEY ?? "").trim();
  if (!apiKey) {
    throw new Error(
      'NEXUS_API_KEY is not set; "make vlm-diff" is on-demand only and is not run in CI. ' +
        "Export NEXUS_API_KEY and retry.",
    );
  }
  const { monument } = options;
  if (monument !== "chua-mot-cot") {
    throw new Error(
      `vlm-diff grades against the Chùa Một Cột photo and rubric only; ` +
        `"${monument}" has no rubric yet`,
    );
  }
  const referencePath = options.referencePath ?? REFERENCE_IMAGE_PATH;
  const images = [
    loadImage("reference", "Image 1: reference photograph of the real Chua Mot Cot.", referencePath),
    loadImage(
      "assembly-quad",
      "Image 2: model four-view render (Front, Right, Top, ISO).",
      path.join(previewsDir(monument), "assembly-quad.png"),
    ),
    loadImage(
      "closeup-pavilion",
      "Image 3: model close-up of the pavilion, struts and roof.",
      path.join(previewsDir(monument), "closeup-pavilion.png"),
    ),
  ];
  const body = buildVlmRequestBody(images);
  const fetchFn = options.fetchFn ?? fetch;
  const now = options.now ?? Date.now;
  const started = now();
  const response = await fetchFn(`${VLM_ENDPOINT}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(options.timeoutMs ?? VLM_TIMEOUT_MS),
  });
  const latencyMs = Math.round(now() - started);
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new Error(
      `Fireworks Nexus request failed (HTTP ${response.status}): ${detail || "no body"}`,
    );
  }
  const payload = (await response.json()) as ChatCompletionResponse;
  const raw = extractContent(payload);
  const { result, parseError } =
    raw === null
      ? { result: null, parseError: "Response had no message content" }
      : parseRubricResult(raw);
  const report: VlmDiffReport = {
    monument,
    endpoint: VLM_ENDPOINT,
    model: VLM_MODEL,
    generatedAt: new Date(now()).toISOString(),
    images: images.map((image) => ({
      role: image.role,
      path: path.relative(PROJECT_ROOT, image.path).split(path.sep).join("/"),
      bytes: image.bytes,
    })),
    rubric: { criteria: RUBRIC_CRITERIA },
    latencyMs,
    usage: {
      promptTokens: payload.usage?.prompt_tokens ?? null,
      completionTokens: payload.usage?.completion_tokens ?? null,
      totalTokens: payload.usage?.total_tokens ?? null,
    },
    result,
    parseError,
    raw,
    ok: result !== null && result.criteria.length > 0,
  };
  const reportPath = options.reportPath ?? vlmDiffReportPath(monument);
  mkdirSync(path.dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

async function main(): Promise<void> {
  const monument = parseMonumentArg();
  const report = await runVlmDiff({ monument });
  const usage = report.usage;
  console.log(
    `vlm-diff ${report.ok ? "ok" : "incomplete"}: ${report.latencyMs} ms; ` +
      `tokens prompt=${usage.promptTokens ?? "n/a"} ` +
      `completion=${usage.completionTokens ?? "n/a"} total=${usage.totalTokens ?? "n/a"}; ` +
      `overall=${report.result?.overall ?? "n/a"}; ` +
      `report out/${monument}/vlm-diff-report.json`,
  );
  if (!report.ok) {
    throw new Error(
      `vlm-diff response had no usable rubric (${report.parseError ?? "empty"}); raw text kept in the report`,
    );
  }
}

if (isMainModule(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
