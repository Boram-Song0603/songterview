import * as Haptics from "expo-haptics";

/**
 * 녹음이 실제로 시작된 뒤에만 호출하는 짧은 진동 피드백. `impactAsync(Light)`는 SDK가 제공하는
 * 가장 가벼운 강도(요구사항 6번)로, 과하지 않은 짧은 피드백에 해당한다.
 *
 * haptic이 지원되지 않는 기기/OS 상태에서도 녹음 자체는 영향을 받지 않아야 하므로, 이 함수는
 * 절대 예외를 던지지 않는다(내부에서 흡수) — 호출부는 결과를 기다리지 않고 fire-and-forget으로
 * 써도 안전하다.
 */
export async function triggerRecordingStartHaptic(): Promise<void> {
  try {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch {
    // haptic 실패를 녹음 실패로 바꾸지 않는다 — 조용히 무시한다.
  }
}
