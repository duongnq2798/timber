import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  BALANCE_ENDPOINT,
  IMAGE_TO_3D_ENDPOINT,
  TEXT_TO_3D_ENDPOINT,
  buildSculptPlan,
  loadEnvFile,
  parseMeshyArgs,
  runMeshyCli,
  type MeshyCliOptions,
  type MeshyDeps,
} from "../src/meshy-sculpts";

const MONUMENT = "test-monument";
const API_KEY = "msy_test_secret_key_should_never_leak";

const MANIFEST = `monument: ${MONUMENT}
maxOutputBytes: 512000
simplifyTriggerBytes: 460800
sculpts:
  - id: ridgeOrnament
    sourceFile: ridgeOrnament.glb
    material: lime_plaster
    simplifyTargetTris: 18000
    meshy:
      mode: image-to-3d
      imagePath: SOURCES/${MONUMENT}/ref-crops/ref.png
      aiModel: latest
      shouldRemesh: true
      shouldTexture: false
      targetPolycount: 24000
      topology: triangle
    placement: { kind: ridge, targetLengthM: 2.5, minYM: 7.885 }
  - id: lotusBud
    sourceFile: lotusBud.glb
    material: limestone
    simplifyTargetTris: null
    meshy:
      mode: text-to-3d
      prompt: "carved stone lotus bud"
      aiModel: meshy-5
      shouldRemesh: true
      shouldTexture: false
      targetPolycount: 12000
      topology: quad
    placement:
      kind: anchor
      targetHeightM: 1
      position: [0, 2, 0]
`;

const GLB_BYTES = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 1, 2, 3, 4]);

type Workspace = {
  root: string;
  rawDir: string;
  receiptFile: string;
};

function createWorkspace(): Workspace {
  const root = mkdtempSync(path.join(tmpdir(), "meshy-sculpts-"));
  const sourceDir = path.join(root, "SOURCES", MONUMENT);
  mkdirSync(path.join(sourceDir, "ref-crops"), { recursive: true });
  mkdirSync(path.join(sourceDir, "raw-sculpts"), { recursive: true });
  writeFileSync(path.join(sourceDir, "sculpts.yaml"), MANIFEST);
  writeFileSync(
    path.join(sourceDir, "ref-crops", "ref.png"),
    new Uint8Array([137, 80, 78, 71]),
  );
  return {
    root,
    rawDir: path.join(sourceDir, "raw-sculpts"),
    receiptFile: path.join(root, "work", MONUMENT, "meshy-receipts.json"),
  };
}

function options(overrides: Partial<MeshyCliOptions> = {}): MeshyCliOptions {
  return {
    monument: MONUMENT,
    balance: false,
    dryRun: false,
    only: [],
    force: false,
    pollIntervalMs: 1,
    timeoutMs: 5000,
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function glbResponse(): Response {
  return new Response(GLB_BYTES, { status: 200 });
}

type FetchCall = { url: string; init: RequestInit | undefined };

function mockFetch(handler: (call: FetchCall) => Response): {
  fetchImpl: typeof fetch;
  calls: FetchCall[];
} {
  const calls: FetchCall[] = [];
  type FetchInput = Parameters<typeof fetch>[0];
  type FetchInit = Parameters<typeof fetch>[1];
  const fetchImpl = vi.fn(async (input: FetchInput, init?: FetchInit) => {
    const call = { url: String(input), init };
    calls.push(call);
    return handler(call);
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

function depsFor(
  workspace: Workspace,
  fetchImpl: typeof fetch,
  extra: Partial<MeshyDeps> = {},
): { deps: MeshyDeps; logs: string[] } {
  const logs: string[] = [];
  return {
    logs,
    deps: {
      root: workspace.root,
      env: { MESHY_API_KEY: API_KEY },
      fetchImpl,
      sleep: async () => {},
      log: (line) => logs.push(line),
      now: () => 0,
      ...extra,
    },
  };
}

function bodyOf(call: FetchCall): Record<string, unknown> {
  return JSON.parse(String(call.init?.body ?? "{}")) as Record<string, unknown>;
}

function authHeader(call: FetchCall): string | undefined {
  const headers = (call.init?.headers ?? {}) as Record<string, string>;
  return headers.Authorization;
}

describe("parseMeshyArgs", () => {
  it("uses defaults and parses every flag", () => {
    expect(parseMeshyArgs([])).toEqual({
      monument: "chua-mot-cot",
      balance: false,
      dryRun: false,
      only: [],
      force: false,
      pollIntervalMs: 5000,
      timeoutMs: 600000,
    });
    expect(
      parseMeshyArgs([
        "--monument",
        "thap-rua",
        "--dry-run",
        "--force",
        "--only",
        "a,b",
        "--only",
        "c",
        "--poll-interval-ms",
        "10",
        "--timeout-ms=2000",
      ]),
    ).toEqual({
      monument: "thap-rua",
      balance: false,
      dryRun: true,
      only: ["a", "b", "c"],
      force: true,
      pollIntervalMs: 10,
      timeoutMs: 2000,
    });
    expect(parseMeshyArgs(["--balance"]).balance).toBe(true);
    expect(parseMeshyArgs(["--monument=khue-van-cac"]).monument).toBe("khue-van-cac");
  });

  it("rejects unknown flags and invalid values", () => {
    expect(() => parseMeshyArgs(["--bogus"])).toThrow(/Unknown argument/);
    expect(() => parseMeshyArgs(["--monument"])).toThrow(/requires a value/);
    expect(() => parseMeshyArgs(["--poll-interval-ms", "0"])).toThrow(
      /positive integer/,
    );
    expect(() => parseMeshyArgs(["--only", ","])).toThrow(/sculpt id/);
  });
});

describe("loadEnvFile", () => {
  it("loads KEY=VALUE pairs without overriding existing env and returns names only", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "meshy-env-"));
    const file = path.join(dir, ".env");
    writeFileSync(
      file,
      [
        "# comment",
        "MESHY_API_KEY=msy_from_file",
        'QUOTED="value with spaces"',
        "SINGLE='single'",
        "export EXPORTED=yes",
        "ALREADY=from-file",
        "invalid line",
      ].join("\n"),
    );
    const env: NodeJS.ProcessEnv = { ALREADY: "from-process" };
    const loaded = loadEnvFile(file, env);
    expect(loaded).toEqual([
      "MESHY_API_KEY",
      "QUOTED",
      "SINGLE",
      "EXPORTED",
    ]);
    expect(env.MESHY_API_KEY).toBe("msy_from_file");
    expect(env.QUOTED).toBe("value with spaces");
    expect(env.SINGLE).toBe("single");
    expect(env.EXPORTED).toBe("yes");
    expect(env.ALREADY).toBe("from-process");
  });

  it("returns an empty list when the file is missing", () => {
    expect(loadEnvFile("/nonexistent/.env", {})).toEqual([]);
  });
});

describe("dry-run", () => {
  it("prints the plan without network or API key", async () => {
    const workspace = createWorkspace();
    const { fetchImpl, calls } = mockFetch(() => {
      throw new Error("network must not be called in dry-run");
    });
    const { deps, logs } = depsFor(workspace, fetchImpl, { env: {} });
    const code = await runMeshyCli(options({ dryRun: true }), deps);
    expect(code).toBe(0);
    expect(calls).toHaveLength(0);
    const output = logs.join("\n");
    expect(output).toContain("ridgeOrnament: generate");
    expect(output).toContain("lotusBud: generate");
    expect(output).toContain(IMAGE_TO_3D_ENDPOINT);
    expect(output).toContain(TEXT_TO_3D_ENDPOINT);
    expect(output).toContain("targetPolycount=24000");
    expect(output).toContain("aiModel=meshy-5");
    expect(output).toContain("ref=ok");
    expect(output).toContain("2 to generate, 0 to skip");
  });

  it("marks existing raw GLBs as skip unless --force is passed", async () => {
    const workspace = createWorkspace();
    writeFileSync(path.join(workspace.rawDir, "ridgeOrnament.glb"), GLB_BYTES);
    const { fetchImpl } = mockFetch(() => jsonResponse({}));
    const { deps, logs } = depsFor(workspace, fetchImpl, { env: {} });
    await runMeshyCli(options({ dryRun: true }), deps);
    expect(logs.join("\n")).toContain("ridgeOrnament: skip");
    expect(logs.join("\n")).toContain("1 to generate, 1 to skip");

    const forced = depsFor(workspace, fetchImpl, { env: {} });
    await runMeshyCli(options({ dryRun: true, force: true }), forced.deps);
    expect(forced.logs.join("\n")).toContain("ridgeOrnament: generate");
  });

  it("filters by --only and rejects unknown sculpt ids", async () => {
    const workspace = createWorkspace();
    const { fetchImpl } = mockFetch(() => jsonResponse({}));
    const { deps, logs } = depsFor(workspace, fetchImpl, { env: {} });
    await runMeshyCli(options({ dryRun: true, only: ["lotusBud"] }), deps);
    const output = logs.join("\n");
    expect(output).toContain("lotusBud: generate");
    expect(output).not.toContain("ridgeOrnament:");
    await expect(
      runMeshyCli(options({ dryRun: true, only: ["missing"] }), deps),
    ).rejects.toThrow(/Unknown sculpt id "missing"/);
  });

  it("reports a missing reference image", async () => {
    const workspace = createWorkspace();
    const manifestPath = path.join(
      workspace.root,
      "SOURCES",
      MONUMENT,
      "sculpts.yaml",
    );
    writeFileSync(
      manifestPath,
      readFileSync(manifestPath, "utf8").replace("ref-crops/ref.png", "ref-crops/gone.png"),
    );
    const { fetchImpl } = mockFetch(() => jsonResponse({}));
    const { deps, logs } = depsFor(workspace, fetchImpl, { env: {} });
    await runMeshyCli(options({ dryRun: true }), deps);
    expect(logs.join("\n")).toContain("ref=MISSING");
  });
});

describe("--balance", () => {
  it("calls the balance endpoint with the bearer key and prints the credit", async () => {
    const workspace = createWorkspace();
    const { fetchImpl, calls } = mockFetch(() => jsonResponse({ balance: 420 }));
    const { deps, logs } = depsFor(workspace, fetchImpl);
    const code = await runMeshyCli(options({ balance: true }), deps);
    expect(code).toBe(0);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(BALANCE_ENDPOINT);
    expect(calls[0]!.init?.method).toBe("GET");
    expect(authHeader(calls[0]!)).toBe(`Bearer ${API_KEY}`);
    expect(logs.join("\n")).toContain("420");
    expect(logs.join("\n")).not.toContain(API_KEY);
  });

  it("fails fast without MESHY_API_KEY", async () => {
    const workspace = createWorkspace();
    const { fetchImpl, calls } = mockFetch(() => jsonResponse({ balance: 1 }));
    const { deps } = depsFor(workspace, fetchImpl, { env: {} });
    await expect(runMeshyCli(options({ balance: true }), deps)).rejects.toThrow(
      /MESHY_API_KEY is not set/,
    );
    expect(calls).toHaveLength(0);
  });

  it("surfaces HTTP errors", async () => {
    const workspace = createWorkspace();
    const { fetchImpl } = mockFetch(
      () => new Response("unauthorized", { status: 401, statusText: "Unauthorized" }),
    );
    const { deps } = depsFor(workspace, fetchImpl);
    await expect(runMeshyCli(options({ balance: true }), deps)).rejects.toThrow(
      /HTTP 401 Unauthorized/,
    );
  });
});

describe("image-to-3d generation", () => {
  it("creates a task with base64 image, polls, downloads and writes receipt", async () => {
    const workspace = createWorkspace();
    let polls = 0;
    const { fetchImpl, calls } = mockFetch((call) => {
      if (call.url === IMAGE_TO_3D_ENDPOINT && call.init?.method === "POST") {
        return jsonResponse({ result: "task-img-1" });
      }
      if (call.url === `${IMAGE_TO_3D_ENDPOINT}/task-img-1`) {
        polls += 1;
        return polls < 2
          ? jsonResponse({ id: "task-img-1", status: "IN_PROGRESS" })
          : jsonResponse({
              id: "task-img-1",
              status: "SUCCEEDED",
              model_urls: { glb: "https://cdn.example/task-img-1.glb" },
            });
      }
      if (call.url === "https://cdn.example/task-img-1.glb") {
        return glbResponse();
      }
      throw new Error(`unexpected fetch ${call.url}`);
    });
    const { deps, logs } = depsFor(workspace, fetchImpl);
    const code = await runMeshyCli(options({ only: ["ridgeOrnament"] }), deps);
    expect(code).toBe(0);
    expect(polls).toBe(2);

    const post = calls[0]!;
    expect(post.url).toBe(IMAGE_TO_3D_ENDPOINT);
    expect(post.init?.method).toBe("POST");
    expect(authHeader(post)).toBe(`Bearer ${API_KEY}`);
    const payload = bodyOf(post);
    const expectedBase64 = Buffer.from([137, 80, 78, 71]).toString("base64");
    expect(payload.image_url).toBe(`data:image/png;base64,${expectedBase64}`);
    expect(payload.ai_model).toBe("latest");
    expect(payload.should_remesh).toBe(true);
    expect(payload.should_texture).toBe(false);
    expect(payload.target_polycount).toBe(24000);
    expect(payload.topology).toBe("triangle");
    expect(authHeader(calls[1]!)).toBe(`Bearer ${API_KEY}`);

    const written = path.join(workspace.rawDir, "ridgeOrnament.glb");
    expect(readFileSync(written)).toEqual(Buffer.from(GLB_BYTES));
    expect(readdirSync(workspace.rawDir)).toEqual(["ridgeOrnament.glb"]);

    const receipts = JSON.parse(
      readFileSync(workspace.receiptFile, "utf8"),
    ) as Record<string, unknown>[];
    expect(receipts).toEqual([
      {
        monument: MONUMENT,
        sculptId: "ridgeOrnament",
        taskId: "task-img-1",
        mode: "image-to-3d",
        status: "SUCCEEDED",
        bytes: GLB_BYTES.length,
        timestamp: new Date(0).toISOString(),
      },
    ]);
    expect(readFileSync(workspace.receiptFile, "utf8")).not.toContain(API_KEY);
    expect(logs.join("\n")).not.toContain(API_KEY);
  });

  it("passes an https imagePath through without base64 encoding", async () => {
    const workspace = createWorkspace();
    const manifestPath = path.join(
      workspace.root,
      "SOURCES",
      MONUMENT,
      "sculpts.yaml",
    );
    writeFileSync(
      manifestPath,
      readFileSync(manifestPath, "utf8").replace(
        `SOURCES/${MONUMENT}/ref-crops/ref.png`,
        "https://cdn.example/ref.jpg",
      ),
    );
    const { fetchImpl, calls } = mockFetch((call) => {
      if (call.url === IMAGE_TO_3D_ENDPOINT) return jsonResponse({ result: "t1" });
      if (call.url === `${IMAGE_TO_3D_ENDPOINT}/t1`) {
        return jsonResponse({
          status: "SUCCEEDED",
          model_urls: { glb: "https://cdn.example/t1.glb" },
        });
      }
      return glbResponse();
    });
    const { deps } = depsFor(workspace, fetchImpl);
    await runMeshyCli(options({ only: ["ridgeOrnament"] }), deps);
    expect(bodyOf(calls[0]!).image_url).toBe("https://cdn.example/ref.jpg");
  });

  it("skips an existing raw GLB unless --force is passed", async () => {
    const workspace = createWorkspace();
    const existing = path.join(workspace.rawDir, "ridgeOrnament.glb");
    writeFileSync(existing, "already here");
    const { fetchImpl, calls } = mockFetch(() => jsonResponse({}));
    const { deps, logs } = depsFor(workspace, fetchImpl);
    await runMeshyCli(options({ only: ["ridgeOrnament"] }), deps);
    expect(calls).toHaveLength(0);
    expect(readFileSync(existing, "utf8")).toBe("already here");
    expect(logs.join("\n")).toContain("skip ridgeOrnament");

    let polled = false;
    const forcedFetch = mockFetch((call) => {
      if (call.url === IMAGE_TO_3D_ENDPOINT) return jsonResponse({ result: "t2" });
      if (call.url === `${IMAGE_TO_3D_ENDPOINT}/t2`) {
        polled = true;
        return jsonResponse({
          status: "SUCCEEDED",
          model_urls: { glb: "https://cdn.example/t2.glb" },
        });
      }
      return glbResponse();
    });
    const forced = depsFor(workspace, forcedFetch.fetchImpl);
    await runMeshyCli(options({ only: ["ridgeOrnament"], force: true }), forced.deps);
    expect(polled).toBe(true);
    expect(readFileSync(existing)).toEqual(Buffer.from(GLB_BYTES));
  });

  it("fails clearly for unsupported or missing reference images", async () => {
    const workspace = createWorkspace();
    const manifestPath = path.join(
      workspace.root,
      "SOURCES",
      MONUMENT,
      "sculpts.yaml",
    );
    const original = readFileSync(manifestPath, "utf8");
    const { fetchImpl } = mockFetch(() => jsonResponse({}));
    const { deps } = depsFor(workspace, fetchImpl);

    writeFileSync(manifestPath, original.replace("ref.png", "ref.gif"));
    await expect(
      runMeshyCli(options({ only: ["ridgeOrnament"] }), deps),
    ).rejects.toThrow(/Unsupported reference image/);

    writeFileSync(manifestPath, original.replace("ref.png", "missing.png"));
    await expect(
      runMeshyCli(options({ only: ["ridgeOrnament"] }), deps),
    ).rejects.toThrow(/Reference image not found/);
  });
});

describe("text-to-3d generation", () => {
  it("creates a preview task, polls and downloads the GLB", async () => {
    const workspace = createWorkspace();
    const { fetchImpl, calls } = mockFetch((call) => {
      if (call.url === TEXT_TO_3D_ENDPOINT && call.init?.method === "POST") {
        return jsonResponse({ result: "task-text-1" });
      }
      if (call.url === `${TEXT_TO_3D_ENDPOINT}/task-text-1`) {
        return jsonResponse({
          id: "task-text-1",
          status: "SUCCEEDED",
          model_urls: { glb: "https://cdn.example/task-text-1.glb" },
        });
      }
      if (call.url === "https://cdn.example/task-text-1.glb") {
        return glbResponse();
      }
      throw new Error(`unexpected fetch ${call.url}`);
    });
    const { deps } = depsFor(workspace, fetchImpl);
    await runMeshyCli(options({ only: ["lotusBud"] }), deps);

    const post = calls[0]!;
    expect(post.url).toBe(TEXT_TO_3D_ENDPOINT);
    expect(bodyOf(post)).toEqual({
      mode: "preview",
      prompt: "carved stone lotus bud",
      ai_model: "meshy-5",
      should_remesh: true,
      target_polycount: 12000,
      topology: "quad",
    });
    const written = path.join(workspace.rawDir, "lotusBud.glb");
    expect(readFileSync(written)).toEqual(Buffer.from(GLB_BYTES));
    const receipts = JSON.parse(
      readFileSync(workspace.receiptFile, "utf8"),
    ) as Record<string, unknown>[];
    expect(receipts[0]).toMatchObject({
      sculptId: "lotusBud",
      taskId: "task-text-1",
      mode: "text-to-3d",
      status: "SUCCEEDED",
    });
  });
});

describe("error handling", () => {
  it("throws on FAILED and EXPIRED tasks with the Meshy message", async () => {
    const workspace = createWorkspace();
    const failed = mockFetch((call) => {
      if (call.url === TEXT_TO_3D_ENDPOINT) return jsonResponse({ result: "bad" });
      return jsonResponse({
        status: "FAILED",
        task_error: { message: "content policy violation" },
      });
    });
    const { deps } = depsFor(workspace, failed.fetchImpl);
    await expect(
      runMeshyCli(options({ only: ["lotusBud"] }), deps),
    ).rejects.toThrow(/FAILED: content policy violation/);

    const expired = mockFetch((call) => {
      if (call.url === TEXT_TO_3D_ENDPOINT) return jsonResponse({ result: "old" });
      return jsonResponse({ status: "EXPIRED" });
    });
    const expiredDeps = depsFor(workspace, expired.fetchImpl);
    await expect(
      runMeshyCli(options({ only: ["lotusBud"] }), expiredDeps.deps),
    ).rejects.toThrow(/EXPIRED/);
  });

  it("throws when polling exceeds the timeout", async () => {
    const workspace = createWorkspace();
    const pending = mockFetch((call) => {
      if (call.url === TEXT_TO_3D_ENDPOINT) return jsonResponse({ result: "slow" });
      return jsonResponse({ status: "PENDING" });
    });
    let tick = 0;
    const { deps } = depsFor(workspace, pending.fetchImpl, {
      now: () => (tick += 1000),
    });
    await expect(
      runMeshyCli(options({ only: ["lotusBud"], timeoutMs: 3000 }), deps),
    ).rejects.toThrow(/Timed out after 3000 ms waiting for Meshy task slow/);
  });

  it("throws when task creation returns no task id", async () => {
    const workspace = createWorkspace();
    const { fetchImpl } = mockFetch(() => jsonResponse({}));
    const { deps } = depsFor(workspace, fetchImpl);
    await expect(
      runMeshyCli(options({ only: ["lotusBud"] }), deps),
    ).rejects.toThrow(/did not return a task id/);
  });

  it("never leaks the API key in receipts, logs or errors", async () => {
    const workspace = createWorkspace();
    const { fetchImpl } = mockFetch((call) => {
      if (call.url === TEXT_TO_3D_ENDPOINT) return jsonResponse({ result: "err" });
      return new Response("rate limited", { status: 429, statusText: "Too Many" });
    });
    const { deps, logs } = depsFor(workspace, fetchImpl);
    let message = "";
    try {
      await runMeshyCli(options({ only: ["lotusBud"] }), deps);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain("HTTP 429");
    expect(message).not.toContain(API_KEY);
    expect(logs.join("\n")).not.toContain(API_KEY);
    const receiptText = existsSync(workspace.receiptFile)
      ? readFileSync(workspace.receiptFile, "utf8")
      : "";
    expect(receiptText).not.toContain(API_KEY);
  });
});

describe("buildSculptPlan", () => {
  it("reports endpoint, polycount and existence for each sculpt", () => {
    const workspace = createWorkspace();
    const { fetchImpl } = mockFetch(() => jsonResponse({}));
    const { deps } = depsFor(workspace, fetchImpl);
    void deps;
    const plan = buildSculptPlan(
      {
        monument: MONUMENT,
        maxOutputBytes: 512000,
        simplifyTriggerBytes: 460800,
        sculpts: [
          {
            id: "ridgeOrnament",
            sourceFile: "ridgeOrnament.glb",
            material: "lime_plaster",
            simplifyTargetTris: 18000,
            meshy: {
              mode: "image-to-3d",
              imagePath: `SOURCES/${MONUMENT}/ref-crops/ref.png`,
              aiModel: "latest",
              shouldRemesh: true,
              shouldTexture: false,
              targetPolycount: 24000,
              topology: "triangle",
            },
            placement: { kind: "ridge", targetLengthM: 2.5, minYM: 7.885 },
          },
        ],
      },
      options(),
      workspace.root,
    );
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({
      id: "ridgeOrnament",
      action: "generate",
      exists: false,
      endpoint: IMAGE_TO_3D_ENDPOINT,
      targetPolycount: 24000,
      aiModel: "latest",
      imageExists: true,
    });
  });
});
