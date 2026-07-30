import { describe, expect, it } from "vitest";
import { formatDurationLabel } from "./format";

describe("formatDurationLabel", () => {
  it("59초 이하는 초만 표시한다", () => {
    expect(formatDurationLabel(35)).toBe("35초");
    expect(formatDurationLabel(0)).toBe("0초");
    expect(formatDurationLabel(59)).toBe("59초");
  });

  it("1시간 미만은 분과 2자리 padding된 초를 표시한다", () => {
    expect(formatDurationLabel(60)).toBe("1분 00초");
    expect(formatDurationLabel(728)).toBe("12분 08초");
    expect(formatDurationLabel(3599)).toBe("59분 59초");
  });

  it("1시간 이상은 시간과 분만 표시하고 초는 생략한다", () => {
    expect(formatDurationLabel(3600)).toBe("1시간 00분");
    expect(formatDurationLabel(5040)).toBe("1시간 24분");
    expect(formatDurationLabel(3600 * 2 + 60 * 5 + 30)).toBe("2시간 05분");
  });

  it("음수나 소수는 안전하게 반올림/보정한다", () => {
    expect(formatDurationLabel(-5)).toBe("0초");
    expect(formatDurationLabel(35.6)).toBe("36초");
  });
});
