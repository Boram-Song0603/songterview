import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  setAudioModeAsync: vi.fn().mockResolvedValue(undefined),
}));

/**
 * expo-audio 네이티브 AudioRecorder의 실제 동작(android/.../AudioRecorder.kt)을 흉내낸다:
 * stop()은 정확한 길이를 계산하지만, 끝나면서 내부 카운터를 reset해 currentTime을 0으로
 * 되돌린다. 이 재현이 있어야 "stop() 호출 직전에 캡처" 수정이 실제로 이 문제를 막는지 검증할 수 있다.
 */
class FakeNativeRecorder {
  currentTime = 0;
  uri: string | null = "file:///fake.m4a";
  prepareToRecordAsync = vi.fn().mockResolvedValue(undefined);
  record = vi.fn();
  pause = vi.fn();
  stop = vi.fn(async () => {
    this.currentTime = 0;
  });
}

let fakeRecorderInstance: FakeNativeRecorder;

vi.mock("expo-audio", () => ({
  AudioModule: {
    // 화살표 함수는 `new`로 호출할 수 없으므로(constructor 불가) 일반 function으로 만든다.
    AudioRecorder: vi.fn().mockImplementation(function AudioRecorderMock() {
      fakeRecorderInstance = new FakeNativeRecorder();
      return fakeRecorderInstance;
    }),
  },
  AudioQuality: { MEDIUM: "medium" },
  IOSOutputFormat: { MPEG4AAC: "mpeg4aac" },
  setAudioModeAsync: mocks.setAudioModeAsync,
}));

/** vi.mock()이 파일 최상단으로 호이스팅되므로, import/first 경고를 피하려면 테스트 모듈을
 * 정적 import 대신 동적으로 불러온다(audio-permissions.test.ts와 동일한 관례). */
async function loadModule() {
  return import("./real-audio-recorder");
}

describe("RealAudioRecorder.stop()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("stop() 호출 직전의 currentTime을 캡처해 반환한다(네이티브 reset 이후 값이 아님)", async () => {
    const { realAudioRecorderFactory } = await loadModule();
    const recorder = realAudioRecorderFactory.create();
    await recorder.start();
    fakeRecorderInstance.currentTime = 42.4;

    const result = await recorder.stop();

    expect(result.durationSeconds).toBe(42);
    expect(result.fileUri).toBe("file:///fake.m4a");
    // 네이티브 stop()이 실제로 currentTime을 0으로 reset했음을 확인 — 그런데도 위 결과는 42였다.
    expect(fakeRecorderInstance.currentTime).toBe(0);
  });

  it("이미 정지된 뒤 stop()을 다시 불러도 캐시된 duration을 그대로 반환한다", async () => {
    const { realAudioRecorderFactory } = await loadModule();
    const recorder = realAudioRecorderFactory.create();
    await recorder.start();
    fakeRecorderInstance.currentTime = 10;

    const first = await recorder.stop();
    const second = await recorder.stop();

    expect(first.durationSeconds).toBe(10);
    expect(second.durationSeconds).toBe(10);
  });

  it("일시정지 후 정지해도 정지 시점의 currentTime을 정확히 캡처한다", async () => {
    const { realAudioRecorderFactory } = await loadModule();
    const recorder = realAudioRecorderFactory.create();
    await recorder.start();
    await recorder.pause();
    fakeRecorderInstance.currentTime = 17;

    const result = await recorder.stop();

    expect(result.durationSeconds).toBe(17);
  });
});
