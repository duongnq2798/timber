import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useView } from "@/lib/store";
import { STRINGS } from "@/lib/i18n/strings";
import { getFacts } from "@/server/guide/facts";
import { getSource } from "@/lib/data/load";
import { suggestedQuestions } from "@/server/guide/fallback";
import { GuidePanel } from "@/ui/GuidePanel";
import { resetPanelState, setPanelCollapsed } from "@/ui/panelState";

const fetchMock = vi.fn();

function streamedResponse(text: string, source = "nexus"): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(text));
      controller.close();
    },
  });
  return {
    ok: true,
    status: 200,
    headers: new Headers({ "x-guide-source": source }),
    body,
  } as unknown as Response;
}

function jsonResponse(status: number, json: unknown): Response {
  return {
    ok: false,
    status,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => json,
  } as unknown as Response;
}

function controlledResponse(): {
  response: Response;
  send: (chunk: string) => void;
  finish: () => void;
} {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  return {
    response: {
      ok: true,
      status: 200,
      headers: new Headers({ "x-guide-source": "nexus" }),
      body,
    } as unknown as Response,
    send: (chunk) => controller.enqueue(encoder.encode(chunk)),
    finish: () => controller.close(),
  };
}

function askButton(): HTMLButtonElement {
  return screen.getByRole("button", {
    name: STRINGS["guide.ask"].vi,
  }) as HTMLButtonElement;
}

async function submit(question: string): Promise<void> {
  fireEvent.change(screen.getByLabelText(STRINGS["guide.placeholder"].vi), {
    target: { value: question },
  });
  fireEvent.click(askButton());
}

beforeEach(() => {
  useView.setState({ lang: "vi" });
  // The guide starts collapsed; these tests exercise the open panel.
  window.localStorage.clear();
  resetPanelState();
  setPanelCollapsed("guide", false);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("GuidePanel", () => {
  it("shows the streamed answer after typing and submitting", async () => {
    fetchMock.mockResolvedValue(streamedResponse("Năm 1049 [F01]."));

    render(<GuidePanel />);
    await submit("Chùa xây năm nào?");

    expect((await screen.findAllByText(/Năm 1049/)).length).toBeGreaterThan(0);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/guide",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ question: "Chùa xây năm nào?", lang: "vi" }),
      }),
    );
  });

  it("opens a citation chip to list the fact's source titles", async () => {
    fetchMock.mockResolvedValue(streamedResponse("Năm 1049 [F01]."));

    render(<GuidePanel />);
    await submit("Chùa xây năm nào?");
    await screen.findAllByText(/Năm 1049/);

    fireEvent.click(screen.getByRole("button", { name: "[F01]" }));

    const fact = getFacts().find((candidate) => candidate.id === "F01");
    expect(fact).toBeDefined();
    for (const sourceId of fact!.sourceIds) {
      const source = getSource(sourceId);
      const link = await screen.findByText(source.title);
      expect(link.tagName).toBe("A");
      expect(link.getAttribute("href")).toBe(source.url);
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    }
  });

  it("disables the button and ignores a second submit while streaming", async () => {
    const controlled = controlledResponse();
    fetchMock.mockResolvedValue(controlled.response);

    render(<GuidePanel />);
    await submit("Chùa xây năm nào?");

    await waitFor(() => {
      expect(askButton().disabled).toBe(true);
    });

    fireEvent.change(screen.getByLabelText(STRINGS["guide.placeholder"].vi), {
      target: { value: "Câu hỏi thứ hai" },
    });
    fireEvent.click(askButton());
    expect(fetchMock).toHaveBeenCalledTimes(1);

    controlled.send("Năm 1049 [F01].");
    controlled.finish();

    expect((await screen.findAllByText(/Năm 1049/)).length).toBeGreaterThan(0);
    await waitFor(() => {
      expect(askButton().disabled).toBe(false);
    });
  });

  it("shows a 400 error in the current language", async () => {
    useView.setState({ lang: "en" });
    fetchMock.mockResolvedValue(
      jsonResponse(400, {
        error: { vi: "Câu hỏi không hợp lệ.", en: "Invalid question." },
      }),
    );

    render(<GuidePanel />);
    fireEvent.change(screen.getByLabelText(STRINGS["guide.placeholder"].en), {
      target: { value: "Hello" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: STRINGS["guide.ask"].en }),
    );

    expect(
      (await screen.findAllByText("Invalid question.")).length,
    ).toBeGreaterThan(0);
  });

  it("shows the retry time on a 429 response", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(429, {
        error: {
          vi: "Quá nhiều câu hỏi.",
          en: "Too many questions.",
        },
        retryAfterSec: 42,
      }),
    );

    render(<GuidePanel />);
    await submit("Chùa xây năm nào?");

    expect(await screen.findByText(/42/)).toBeTruthy();
  });

  it("sends a suggested question when it is clicked", async () => {
    fetchMock.mockResolvedValue(streamedResponse("Năm 1049 [F01]."));
    const suggestion = suggestedQuestions("vi", 4)[0];

    render(<GuidePanel />);
    fireEvent.click(screen.getByRole("button", { name: suggestion }));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/guide",
      expect.objectContaining({
        body: JSON.stringify({ question: suggestion, lang: "vi" }),
      }),
    );
    expect((await screen.findAllByText(/Năm 1049/)).length).toBeGreaterThan(0);
  });

  it("shows the offline-answers note for fallback responses", async () => {
    fetchMock.mockResolvedValue(
      streamedResponse("Năm 1049 [F01].", "fallback"),
    );

    render(<GuidePanel />);
    await submit("Chùa xây năm nào?");

    expect(
      await screen.findByText(STRINGS["guide.offline"].vi),
    ).toBeTruthy();
  });

  it("shows a no-source note when a cited fact is unknown", async () => {
    fetchMock.mockResolvedValue(streamedResponse("Chi tiết [F99]."));

    render(<GuidePanel />);
    await submit("Chi tiết?");

    await screen.findAllByText(/Chi tiết/);
    fireEvent.click(screen.getByRole("button", { name: "[F99]" }));

    expect(
      await screen.findByText(STRINGS["guide.noSource"].vi),
    ).toBeTruthy();
  });
});
