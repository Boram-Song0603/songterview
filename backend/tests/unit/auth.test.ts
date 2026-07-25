import { afterEach, describe, expect, it, vi } from "vitest";
import { isValidDeviceRequest } from "../../lib/auth";

const VALID_TOKEN = "a".repeat(64);

function requestWithAuth(header: string | null): Request {
  const headers: Record<string, string> = {};
  if (header !== null) headers.authorization = header;
  return new Request("http://localhost/api/notes", { headers });
}

describe("isValidDeviceRequest — Device Access Token 인증", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("accepts a request with the exact Bearer token", () => {
    vi.stubEnv("DEVICE_ACCESS_TOKEN", VALID_TOKEN);
    expect(isValidDeviceRequest(requestWithAuth(`Bearer ${VALID_TOKEN}`))).toBe(true);
  });

  it("rejects a request with a wrong token", () => {
    vi.stubEnv("DEVICE_ACCESS_TOKEN", VALID_TOKEN);
    expect(isValidDeviceRequest(requestWithAuth(`Bearer ${"b".repeat(64)}`))).toBe(false);
  });

  it("rejects a request with no Authorization header", () => {
    vi.stubEnv("DEVICE_ACCESS_TOKEN", VALID_TOKEN);
    expect(isValidDeviceRequest(requestWithAuth(null))).toBe(false);
  });

  it("rejects a request missing the 'Bearer ' prefix", () => {
    vi.stubEnv("DEVICE_ACCESS_TOKEN", VALID_TOKEN);
    expect(isValidDeviceRequest(requestWithAuth(VALID_TOKEN))).toBe(false);
  });

  it("rejects case-sensitive mismatches", () => {
    vi.stubEnv("DEVICE_ACCESS_TOKEN", VALID_TOKEN);
    expect(isValidDeviceRequest(requestWithAuth(`bearer ${VALID_TOKEN}`))).toBe(false);
  });

  it("throws a clear setup error when DEVICE_ACCESS_TOKEN is not configured", () => {
    vi.stubEnv("DEVICE_ACCESS_TOKEN", "");
    expect(() => isValidDeviceRequest(requestWithAuth(`Bearer ${VALID_TOKEN}`))).toThrow();
  });
});
