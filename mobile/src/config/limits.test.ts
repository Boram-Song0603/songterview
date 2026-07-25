import { describe, expect, it } from "vitest";
import { exceedsUploadSizeLimit, MAX_RECORDING_UPLOAD_BYTES } from "./limits";

describe("exceedsUploadSizeLimit", () => {
  it("상한보다 작으면 false", () => {
    expect(exceedsUploadSizeLimit(MAX_RECORDING_UPLOAD_BYTES - 1)).toBe(false);
  });

  it("상한과 정확히 같으면 false(초과가 아니라 '이하'까지 허용)", () => {
    expect(exceedsUploadSizeLimit(MAX_RECORDING_UPLOAD_BYTES)).toBe(false);
  });

  it("상한을 넘으면 true", () => {
    expect(exceedsUploadSizeLimit(MAX_RECORDING_UPLOAD_BYTES + 1)).toBe(true);
  });

  it("0바이트는 초과가 아니다", () => {
    expect(exceedsUploadSizeLimit(0)).toBe(false);
  });

  it("상한은 24 MiB다(R2_MAX_UPLOAD_BYTES와 혼동하지 않도록 고정값으로 확인)", () => {
    expect(MAX_RECORDING_UPLOAD_BYTES).toBe(24 * 1024 * 1024);
  });
});
