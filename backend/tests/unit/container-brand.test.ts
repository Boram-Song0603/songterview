import { describe, expect, it } from "vitest";
import { fixM4aContainerBrandIfNeeded } from "../../lib/openai";

/** 최소한의 ftyp 박스만 있는 가짜 MP4/M4A 헤더를 만든다 (실제 오디오 데이터는 필요 없음). */
function fakeFtypBuffer(majorBrand: string, extraBytes = 20): Buffer {
  const buf = Buffer.alloc(12 + extraBytes);
  buf.writeUInt32BE(12 + extraBytes, 0); // box size
  buf.write("ftyp", 4, "latin1");
  buf.write(majorBrand.padEnd(4, " ").slice(0, 4), 8, "latin1");
  buf.fill(0x2d, 12); // 나머지는 오디오 데이터 흉내 (의미 없는 바이트)
  return buf;
}

describe("fixM4aContainerBrandIfNeeded — 삼성 Android 3gp4 m4a 컨테이너 보정", () => {
  it("patches the major_brand when it is 3gp4 on a .m4a file", () => {
    const original = fakeFtypBuffer("3gp4");
    const { buffer, fixed, originalBrand } = fixM4aContainerBrandIfNeeded(original, ".m4a");

    expect(fixed).toBe(true);
    expect(originalBrand).toBe("3gp4");
    expect(buffer.toString("latin1", 8, 12)).toBe("M4A ");
    // 오디오 데이터(12바이트 이후)는 전혀 손대지 않는다.
    expect(buffer.subarray(12)).toEqual(original.subarray(12));
  });

  it("also patches 3gp5/3g2a style brands", () => {
    expect(fixM4aContainerBrandIfNeeded(fakeFtypBuffer("3gp5"), ".m4a").fixed).toBe(true);
    expect(fixM4aContainerBrandIfNeeded(fakeFtypBuffer("3g2a"), ".m4a").fixed).toBe(true);
  });

  it("does not mutate the original buffer", () => {
    const original = fakeFtypBuffer("3gp4");
    const originalCopy = Buffer.from(original);
    fixM4aContainerBrandIfNeeded(original, ".m4a");
    expect(original).toEqual(originalCopy);
  });

  it("does NOT patch a normal M4A file (brand already M4A)", () => {
    const original = fakeFtypBuffer("M4A ");
    const { buffer, fixed, originalBrand } = fixM4aContainerBrandIfNeeded(original, ".m4a");

    expect(fixed).toBe(false);
    expect(originalBrand).toBe("M4A ");
    expect(buffer).toBe(original); // 손대지 않은 원본을 그대로 반환한다.
  });

  it("does NOT patch a normal M4A file with 'isom' brand", () => {
    const { fixed } = fixM4aContainerBrandIfNeeded(fakeFtypBuffer("isom"), ".m4a");
    expect(fixed).toBe(false);
  });

  it("does NOT patch non-.m4a extensions even with a 3gp4 brand", () => {
    const { fixed } = fixM4aContainerBrandIfNeeded(fakeFtypBuffer("3gp4"), ".mp4");
    expect(fixed).toBe(false);
  });

  it("does NOT patch files without an ftyp box (e.g. wav/mp3)", () => {
    const nonMp4 = Buffer.from("RIFF....WAVEfmt ", "latin1");
    const { fixed, originalBrand } = fixM4aContainerBrandIfNeeded(nonMp4, ".wav");
    expect(fixed).toBe(false);
    expect(originalBrand).toBeNull();
  });

  it("handles buffers shorter than the ftyp header gracefully", () => {
    const tiny = Buffer.from([0, 1, 2]);
    expect(() => fixM4aContainerBrandIfNeeded(tiny, ".m4a")).not.toThrow();
    expect(fixM4aContainerBrandIfNeeded(tiny, ".m4a").fixed).toBe(false);
  });
});
