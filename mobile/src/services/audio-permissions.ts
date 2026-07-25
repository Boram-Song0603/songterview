import { Platform } from "react-native";
import { getRecordingPermissionsAsync, requestNotificationPermissionsAsync, requestRecordingPermissionsAsync } from "expo-audio";

/**
 * 화면에서 다루기 쉬운 3가지 상태로 단순화한다.
 * - "granted": 바로 녹음 가능
 * - "denied": 거부됨(다시 요청해도 시스템 다이얼로그가 안 뜰 수 있음 — canAskAgain 참고)
 * - "undetermined": 아직 한 번도 물어보지 않음
 */
export type MicrophonePermissionStatus = "granted" | "denied" | "undetermined";

/**
 * "not-required": Android가 아니라서 애초에 이 권한 자체가 없는 플랫폼(iOS/web).
 * expo-audio의 `requestNotificationPermissionsAsync()`는 "Android에서만 사용 가능하고
 * 다른 플랫폼에서는 throw한다"고 명시되어 있어(ExpoAudio.d.ts), 반드시 Android에서만 호출한다.
 */
export type NotificationPermissionStatus = "granted" | "denied" | "not-required";

function toMicrophonePermissionStatus(response: {
  granted: boolean;
  status: string;
}): MicrophonePermissionStatus {
  if (response.granted) return "granted";
  if (response.status === "denied") return "denied";
  return "undetermined";
}

/** 이미 허용되어 있으면 그대로 반환하고, 아니면 시스템 권한 요청 다이얼로그를 띄운다. */
export async function ensureMicrophonePermission(): Promise<MicrophonePermissionStatus> {
  const current = await getRecordingPermissionsAsync();
  if (current.granted) return "granted";

  const requested = await requestRecordingPermissionsAsync();
  return toMicrophonePermissionStatus(requested);
}

export async function checkMicrophonePermission(): Promise<MicrophonePermissionStatus> {
  const current = await getRecordingPermissionsAsync();
  return toMicrophonePermissionStatus(current);
}

/**
 * 한 번 허용된 뒤에는 다시 네이티브 브리지를 타지 않도록 이번 앱 세션 동안만 기억한다(요구사항
 * 7번 — 불필요한 반복 요청 방지). 앱을 재시작하면 다시 확인하지만, expo-audio의 요청 함수는
 * 이미 허용된 상태에서 호출해도 다이얼로그 없이 즉시 granted를 반환하므로 이 캐시가 없어도
 * 사용자에게 반복 다이얼로그가 뜨지는 않는다 — 다만 불필요한 비동기 브리지 호출 자체를 줄인다.
 */
let cachedNotificationPermissionGranted = false;

/**
 * Android에서 `enableBackgroundRecording`을 쓰는 녹음을 준비(`prepareToRecordAsync`)하기
 * 전에는 `POST_NOTIFICATIONS` 권한이 있어야 한다 — 없으면 네이티브가
 * "POST_NOTIFICATIONS permission has not been granted..." 예외를 던진다. iOS/web에는 이
 * 권한/API 자체가 없으므로 Android에서만 호출한다(요구사항 4번).
 */
export async function ensureNotificationPermission(): Promise<NotificationPermissionStatus> {
  if (Platform.OS !== "android") return "not-required";
  if (cachedNotificationPermissionGranted) return "granted";

  const response = await requestNotificationPermissionsAsync();
  if (response.granted) {
    cachedNotificationPermissionGranted = true;
    return "granted";
  }
  return "denied";
}

export type RecordingPermissionResult =
  | { kind: "granted" }
  | { kind: "denied"; reason: "notification" | "microphone" };

/**
 * 녹음을 시작하기 전 필요한 권한을 순서대로 확인한다: Android 알림 권한 → 마이크 권한
 * (요구사항 3번). 하나라도 거부되면 그 이유(reason)를 반환하고 더 진행하지 않는다 — 마이크
 * 권한 거부와 알림 권한 거부는 이 `reason` 값으로 서로 다르게 구분된다(요구사항 6번).
 */
export async function ensureRecordingPermissions(): Promise<RecordingPermissionResult> {
  const notification = await ensureNotificationPermission();
  if (notification === "denied") {
    return { kind: "denied", reason: "notification" };
  }

  const microphone = await ensureMicrophonePermission();
  if (microphone !== "granted") {
    return { kind: "denied", reason: "microphone" };
  }

  return { kind: "granted" };
}

/**
 * 권한이 전부 허용된 경우에만 `onPermitted`(실제로는 `recorder.start()` — 내부적으로
 * `setAudioModeAsync` → `prepareToRecordAsync` → `record` 순서로 진행됨)를 호출한다. 권한이
 * 하나라도 거부되면 `onPermitted`를 절대 호출하지 않는다(요구사항 5번 —
 * `prepareToRecordAsync` 미호출을 이 함수 레벨에서 보장한다).
 */
export async function prepareRecordingIfPermitted(
  onPermitted: () => Promise<void> | void
): Promise<RecordingPermissionResult> {
  const result = await ensureRecordingPermissions();
  if (result.kind === "granted") {
    await onPermitted();
  }
  return result;
}
