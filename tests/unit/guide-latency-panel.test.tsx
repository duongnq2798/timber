import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { STRINGS } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";
import { GuidePanel } from "@/ui/GuidePanel";

const fetchMock = vi.fn();

function streamed(
  text: string,
  headers: Record<string, string>,
): Response {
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
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("GuidePanel latency line", () => {
  it("shows the latency and model under a Nexus answer", async () => {
    fetchMock.mockResolvedValue(
      streamed("Năm 1049 [F01].", {
        "x-guide-source": "nexus",
        "x-guide-latency-ms": "620",
        "x-guide-model": "Fireworks Nexus",
      }),
    );

    render(<GuidePanel />);
    await ask("Chùa xây năm nào?");

    expect(
      await screen.findByText("Trả lời trong 0,62 s · Fireworks Nexus"),
    ).toBeTruthy();
  });

  it("shows the offline line when the fallback answered", async () => {
    fetchMock.mockResolvedValue(
      streamed("Năm 1049 [F01].", { "x-guide-source": "fallback" }),
    );

    render(<GuidePanel />);
    await ask("Chùa xây năm nào?");

    expect(await screen.findByText("Trả lời ngoại tuyến")).toBeTruthy();
  });
});
