import { describe, expect, it } from "vitest";
import { chunkText } from "../../lib/notion";

describe("chunkText — Notion 전사문 청킹 (PROJECT_SPEC 9.3, 약 1,800자 단위)", () => {
  it("returns an empty array for empty input", () => {
    expect(chunkText("", 1800)).toEqual([]);
  });

  it("returns a single chunk when text is shorter than the chunk size", () => {
    const text = "짧은 전사문입니다.";
    expect(chunkText(text, 1800)).toEqual([text]);
  });

  it("splits text into chunks no longer than the given size", () => {
    const text = "가".repeat(5000);
    const chunks = chunkText(text, 1800);

    expect(chunks.length).toBe(3);
    expect(chunks[0]?.length).toBe(1800);
    expect(chunks[1]?.length).toBe(1800);
    expect(chunks[2]?.length).toBe(1400);
  });

  it("concatenating all chunks reproduces the original text exactly", () => {
    const text = "회의록 전사문 테스트. ".repeat(300);
    const chunks = chunkText(text, 1800);
    expect(chunks.join("")).toBe(text);
  });

  it("every chunk stays within Notion's 2,000-char rich text limit", () => {
    const text = "x".repeat(9000);
    const chunks = chunkText(text, 1800);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(2000);
    }
  });
});
