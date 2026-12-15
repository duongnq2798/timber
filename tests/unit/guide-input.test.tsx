import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { encodeGuideMeta } from "@/lib/guide";
import { STRINGS } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";
import { GuidePanel } from "@/ui/GuidePanel";
import { resetPanelState, setPanelCollapsed } from "@/ui/panelState";

const fetchMock = vi.fn();

function streamed(chunks: string[], headers: Record<string, string>): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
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

function submitForm(question: string): void {
  const input = screen.getByLabelText(STRINGS["guide.placeholder"].vi);
  fireEvent.change(input, { target: { value: question } });
  // Pressing Enter in a text input submits the form; this is that submit.
  fireEvent.submit(input.closest("form")!);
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

describe("GuidePanel submit and errors", () => {
  it("submits the typed question on form submit (Enter)", async () => {
    fetchMock.mockResolvedValue(
      streamed(
        ["Năm 1049 [F01].", encodeGuideMeta({ firstTokenMs: 40, totalMs: 90 }, "n-2")],
        {
          "x-guide-source": "nexus",
          "x-guide-model": "Fireworks Nexus",
          "x-guide-meta-nonce": "n-2",
        },
      ),
    );

    render(<GuidePanel />);
    submitForm("Chùa xây năm nào?");

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/guide",
      expect.objectContaining({
        body: JSON.stringify({ question: "Chùa xây năm nào?", lang: "vi" }),
      }),
    );
    expect((await screen.findAllByText(/Năm 1049/)).length).toBeGreaterThan(0);
  });

  it("shows an error, not silence, when the request rejects", async () => {
    fetchMock.mockRejectedValue(new Error("network down"));

    render(<GuidePanel />);
    submitForm("Chùa xây năm nào?");

    expect(
      await screen.findAllByText(STRINGS["guide.offline"].vi),
    ).toBeTruthy();
  });

  it("shows an error when a 200 response carries no answer", async () => {
    fetchMock.mockResolvedValue(
      streamed([encodeGuideMeta({ firstTokenMs: 40, totalMs: 60 }, "n-3")], {
        "x-guide-source": "nexus",
        "x-guide-model": "Fireworks Nexus",
        "x-guide-meta-nonce": "n-3",
      }),
    );

    render(<GuidePanel />);
    submitForm("Chùa xây năm nào?");

    expect(
      await screen.findAllByText(STRINGS["guide.offline"].vi),
    ).toBeTruthy();
  });
});
