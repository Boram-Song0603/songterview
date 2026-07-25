import { beforeEach, describe, expect, it, vi } from "vitest";

async function freshModule() {
  vi.resetModules();
  return import("./recording-session");
}

describe("recording-session — 진행 중인 녹음 세션 보호", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("초기 상태는 활성화되어 있지 않다", async () => {
    const { isRecordingSessionActive } = await freshModule();
    expect(isRecordingSessionActive()).toBe(false);
  });

  it("markRecordingSessionActive() 이후에는 활성화 상태다", async () => {
    const { markRecordingSessionActive, isRecordingSessionActive } = await freshModule();
    markRecordingSessionActive();
    expect(isRecordingSessionActive()).toBe(true);
  });

  it("markRecordingSessionEnded() 이후에는 비활성화 상태로 돌아간다", async () => {
    const { markRecordingSessionActive, markRecordingSessionEnded, isRecordingSessionActive } = await freshModule();
    markRecordingSessionActive();
    markRecordingSessionEnded();
    expect(isRecordingSessionActive()).toBe(false);
  });
});
