import { describe, expect, it } from "vitest";
import {
  chunkSource,
  chunkText,
  normalizeNfc,
  normalizeText,
  stripHtml,
} from "../src/clean";

describe("Vietnamese text normalization", () => {
  it("normalizes decomposed Vietnamese text to NFC", () => {
    const nfc = "Chùa Một Cột – Khuê Văn Các";
    const nfd = nfc.normalize("NFD");
    expect(nfd).not.toBe(nfc);
    expect(normalizeNfc(nfd)).toBe(nfc);
  });

  it("collapses whitespace and non-breaking spaces", () => {
    expect(normalizeText("  Chùa\u00a0Một   Cột \n\n\n\n Hà Nội ")).toBe(
      "Chùa Một Cột\n\nHà Nội",
    );
  });
});

describe("stripHtml", () => {
  const html = `
    <!doctype html>
    <html lang="vi">
      <head>
        <title>Chùa Một Cột | Báo</title>
        <style>.hidden { display: none; }</style>
        <script>window.tracking = "noise";</script>
      </head>
      <body>
        <nav><a href="/">Trang chủ</a><a href="/menu">Menu</a></nav>
        <article>
          <h1>Chùa Một Cột</h1>
          <p>Cột đá có đường kính 1,2 m và cao 4 m.</p>
          <p>Phương đình vuông 3 m mỗi cạnh, có 8 cột gỗ.</p>
          <div class="advert">Quảng cáo mua bán nhà đất</div>
        </article>
        <footer>Bản quyền footer noise</footer>
      </body>
    </html>
  `;

  it("keeps the article title and body text", () => {
    const { title, text } = stripHtml(html, "Fallback");
    expect(title).toBe("Chùa Một Cột");
    expect(text).toContain("đường kính 1,2 m");
    expect(text).toContain("8 cột gỗ");
  });

  it("removes script, style, nav, footer and advertisement noise", () => {
    const { text } = stripHtml(html);
    expect(text).not.toContain("tracking");
    expect(text).not.toContain("display: none");
    expect(text).not.toContain("Trang chủ");
    expect(text).not.toContain("footer noise");
    expect(text).not.toContain("Quảng cáo mua bán");
  });
});

describe("chunking", () => {
  const sentence =
    "Cột đá trung tâm có đường kính 1,2 m, cao 4 m và gồm hai khối đá ghép lại. ";
  const longText = Array.from({ length: 60 }, () => sentence).join("");

  it("splits long text into bounded chunks", () => {
    const chunks = chunkText(longText, {
      minChars: 800,
      maxChars: 1200,
      overlap: 120,
    });
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeGreaterThan(0);
      expect(chunk.length).toBeLessThanOrEqual(1200);
    }
    expect(chunks.join("\n")).toContain("đường kính 1,2 m");
  });

  it("attaches sourceId and sequential chunkIndex", () => {
    const chunks = chunkSource("nhandan-2010", longText, {
      minChars: 800,
      maxChars: 1200,
      overlap: 100,
    });
    expect(chunks.length).toBeGreaterThan(1);
    chunks.forEach((chunk, index) => {
      expect(chunk.sourceId).toBe("nhandan-2010");
      expect(chunk.chunkIndex).toBe(index);
      expect(chunk.text.length).toBeLessThanOrEqual(1200);
    });
  });

  it("normalizes text to NFC before chunking", () => {
    const decomposed = "Chùa Một Cột có cột đá cao 4 m.".normalize("NFD");
    const chunks = chunkSource("demo", decomposed);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].text).toBe(
      "Chùa Một Cột có cột đá cao 4 m.".normalize("NFC"),
    );
  });

  it("returns no chunks for empty input", () => {
    expect(chunkText("   \n\n  ")).toEqual([]);
  });
});
