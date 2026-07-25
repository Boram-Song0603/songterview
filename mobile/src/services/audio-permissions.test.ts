import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `vi.mock()` 팩토리는 파일 최상단으로 호이스팅되므로, 팩토리 안에서 참조할 값은
 * `vi.hoisted()`로 함께 호이스팅해야 한다(그냥 `const`로 선언하면 TDZ 오류가 난다).
 */
const mocks = vi.hoisted(() => ({
  requestNotificationPermissionsAsync: vi.fn(),
  getRecordingPermissionsAsync: vi.fn(),
  requestRecordingPermissionsAsync: vi.fn(),
  platform: { os: "android" as "android" | "ios" },
}));

vi.mock("expo-audio", () => ({
  requestNotificationPermissionsAsync: mocks.requestNotificationPermissionsAsync,
  getRecordingPermissionsAsync: mocks.getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync: mocks.requestRecordingPermissionsAsync,
}));

vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return mocks.platform.os;
    },
  },
}));

/** 모듈 내부의 `cachedNotificationPermissionGranted` 상태가 테스트 간에 새지 않도록 매번
 * 모듈을 새로 불러온다. */
async function loadModule() {
  vi.resetModules();
  return import("./audio-permissions");
}

beforeEach(() => {
  mocks.platform.os = "android";
  mocks.requestNotificationPermissionsAsync.mockReset();
  mocks.getRecordingPermissionsAsync.mockReset();
  mocks.requestRecordingPermissionsAsync.mockReset();
});

describe("ensureNotificationPermission", () => {
  it("Android에서 알림 권한을 허용하면 granted를 반환한다", async () => {
    mocks.requestNotificationPermissionsAsync.mockResolvedValue({ granted: true, status: "granted" });
    const { ensureNotificationPermission } = await loadModule();

    const result = await ensureNotificationPermission();

    expect(result).toBe("granted");
    expect(mocks.requestNotificationPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it("Android에서 알림 권한을 거부하면 denied를 반환한다", async () => {
    mocks.requestNotificationPermissionsAsync.mockResolvedValue({ granted: false, status: "denied" });
    const { ensureNotificationPermission } = await loadModule();

    const result = await ensureNotificationPermission();

    expect(result).toBe("denied");
  });

  it("iOS에서는 알림 권한 요청 자체를 생략한다(not-required)", async () => {
    mocks.platform.os = "ios";
    const { ensureNotificationPermission } = await loadModule();

    const result = await ensureNotificationPermission();

    expect(result).toBe("not-required");
    expect(mocks.requestNotificationPermissionsAsync).not.toHaveBeenCalled();
  });

  it("이미 허용된 뒤에는 같은 세션에서 다시 네이티브 함수를 호출하지 않는다(반복 요청 방지)", async () => {
    mocks.requestNotificationPermissionsAsync.mockResolvedValue({ granted: true, status: "granted" });
    const { ensureNotificationPermission } = await loadModule();

    await ensureNotificationPermission();
    await ensureNotificationPermission();

    expect(mocks.requestNotificationPermissionsAsync).toHaveBeenCalledTimes(1);
  });
});

describe("prepareRecordingIfPermitted — 권한 거부 시 prepareToRecordAsync(onPermitted) 미호출", () => {
  it("알림 권한이 거부되면 onPermitted를 호출하지 않고, 마이크 권한도 확인하지 않는다", async () => {
    mocks.requestNotificationPermissionsAsync.mockResolvedValue({ granted: false, status: "denied" });
    const { prepareRecordingIfPermitted } = await loadModule();
    const onPermitted = vi.fn();

    const result = await prepareRecordingIfPermitted(onPermitted);

    expect(result).toEqual({ kind: "denied", reason: "notification" });
    expect(onPermitted).not.toHaveBeenCalled();
    expect(mocks.getRecordingPermissionsAsync).not.toHaveBeenCalled();
  });

  it("마이크 권한이 거부되면 onPermitted를 호출하지 않는다", async () => {
    mocks.requestNotificationPermissionsAsync.mockResolvedValue({ granted: true, status: "granted" });
    mocks.getRecordingPermissionsAsync.mockResolvedValue({ granted: false, status: "denied" });
    mocks.requestRecordingPermissionsAsync.mockResolvedValue({ granted: false, status: "denied" });
    const { prepareRecordingIfPermitted } = await loadModule();
    const onPermitted = vi.fn();

    const result = await prepareRecordingIfPermitted(onPermitted);

    expect(result).toEqual({ kind: "denied", reason: "microphone" });
    expect(onPermitted).not.toHaveBeenCalled();
  });

  it("두 권한이 모두 허용되면 onPermitted를 정확히 한 번 호출한다", async () => {
    mocks.requestNotificationPermissionsAsync.mockResolvedValue({ granted: true, status: "granted" });
    mocks.getRecordingPermissionsAsync.mockResolvedValue({ granted: true, status: "granted" });
    const { prepareRecordingIfPermitted } = await loadModule();
    const onPermitted = vi.fn();

    const result = await prepareRecordingIfPermitted(onPermitted);

    expect(result).toEqual({ kind: "granted" });
    expect(onPermitted).toHaveBeenCalledTimes(1);
  });

  it("iOS에서는 알림 권한 요청 없이 마이크 권한만 확인하고, 허용되면 onPermitted를 호출한다", async () => {
    mocks.platform.os = "ios";
    mocks.getRecordingPermissionsAsync.mockResolvedValue({ granted: true, status: "granted" });
    const { prepareRecordingIfPermitted } = await loadModule();
    const onPermitted = vi.fn();

    const result = await prepareRecordingIfPermitted(onPermitted);

    expect(result).toEqual({ kind: "granted" });
    expect(mocks.requestNotificationPermissionsAsync).not.toHaveBeenCalled();
    expect(onPermitted).toHaveBeenCalledTimes(1);
  });
});
