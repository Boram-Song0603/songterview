import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LocalDirectProcessingEngine,
  VercelWorkflowEngine,
  resolveProcessingEngine,
} from "../../lib/processing-engine";

describe("resolveProcessingEngine — 실행 환경에 따른 엔진 선택", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("defaults to LocalDirectProcessingEngine when neither PROCESSING_ENGINE nor VERCEL is set", () => {
    vi.stubEnv("PROCESSING_ENGINE", "");
    vi.stubEnv("VERCEL", "");
    expect(resolveProcessingEngine()).toBeInstanceOf(LocalDirectProcessingEngine);
  });

  it("selects VercelWorkflowEngine automatically when VERCEL is set (real Vercel deployment)", () => {
    vi.stubEnv("PROCESSING_ENGINE", "");
    vi.stubEnv("VERCEL", "1");
    expect(resolveProcessingEngine()).toBeInstanceOf(VercelWorkflowEngine);
  });

  it("PROCESSING_ENGINE=local overrides VERCEL and forces the local engine", () => {
    vi.stubEnv("PROCESSING_ENGINE", "local");
    vi.stubEnv("VERCEL", "1");
    expect(resolveProcessingEngine()).toBeInstanceOf(LocalDirectProcessingEngine);
  });

  it("PROCESSING_ENGINE=vercel-workflow forces the workflow engine even without VERCEL", () => {
    vi.stubEnv("PROCESSING_ENGINE", "vercel-workflow");
    vi.stubEnv("VERCEL", "");
    expect(resolveProcessingEngine()).toBeInstanceOf(VercelWorkflowEngine);
  });

  it("throws a clear error for an invalid PROCESSING_ENGINE value", () => {
    vi.stubEnv("PROCESSING_ENGINE", "something-else");
    expect(() => resolveProcessingEngine()).toThrow(/PROCESSING_ENGINE/);
  });
});
