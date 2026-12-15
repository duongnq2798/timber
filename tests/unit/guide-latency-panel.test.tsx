import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { encodeGuideMeta } from "@/lib/guide";
import { STRINGS } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";
import { GuidePanel } from "@/ui/GuidePanel";
import { resetPanelState, setPanelCollapsed } from "@/ui/panelState";

const fetchMock = vi.fn();

function streamed(
  chunks: string[],
  headers: Record<string, string>,
): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return {
    ok: true,
    status: 200,
    headers: new Headers(headers),
    body,
  } as unknown as Response;
}

async function ask(question: string): Promise<void> {
  fireEvent.change(screen.getByLabelText(STRINGS["guide.placeholder"].vi), {
    target: { value: question },
  });
  fireEvent.click(
    screen.getByRole("button", { name: STRINGS["guide.ask"].vi }),
  );
}

beforeEach(() => {
  useView.setState({ lang: "vi" });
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

describe("GuidePanel timing line", () => {
  it("shows first-token and total timings after a streamed Nexus answer", async () => {
    fetchMock.mockResolvedValue(
      streamed(
        [
          "Năm 1049 [F01].",
          encodeGuideMeta({ firstTokenMs: 420, totalMs: 1210 }, "n-1"),
        ],
        {
          "x-guide-source": "nexus",
          "x-guide-model": "Fireworks Nexus",
          "x-guide-meta-nonce": "n-1",
        },
      ),
    );

    render(<GuidePanel />);
    await ask("Chùa xây năm nào?");

    expect(
      await screen.findByText(
        "Chữ đầu sau 0,42 s · xong trong 1,21 s · Fireworks Nexus",
      ),
    ).toBeTruthy();
    // The metadata marker never leaks into the visible answer.
    expect(screen.queryByText(/GUIDE_META/)).toBeNull();
  });

  it("shows the offline line when the fallback answered", async () => {
    fetchMock.mockResolvedValue(
      streamed(["Năm 1049 [F01]."], { "x-guide-source": "fallback" }),
    );

    render(<GuidePanel />);
    await ask("Chùa xây năm nào?");

    expect(await screen.findByText("Trả lời ngoại tuyến")).toBeTruthy();
  });
});
