import { useCallback, useEffect, useRef, useState } from "react";
import { mockAudioRecorderFactory } from "../mocks/mock-audio-recorder";
import { realAudioRecorderFactory } from "../services/real-audio-recorder";
import type { AudioRecorderHandle, AudioRecorderResult, AudioRecorderStatus } from "../services/audio-recorder";
import { useDevAuthState } from "../state/dev-auth-store";

/**
 * 녹음기 인터페이스(src/services/audio-recorder.ts)를 화면에서 쓰기 좋은 훅으로 감싼다.
 * 데이터 소스가 Production이면 실제 마이크로 녹음하는 realAudioRecorderFactory를, Mock이면
 * 기존 mockAudioRecorderFactory를 쓴다(요구사항 10번). 화면이 마운트될 때의 mode를 기준으로
 * 한 번만 레코더를 생성한다 — 녹음 도중 데이터 소스를 바꾸는 시나리오는 다루지 않는다.
 */
export function useAudioRecorder() {
  const { mode, hydrated } = useDevAuthState();
  const recorderRef = useRef<AudioRecorderHandle | null>(null);
  // hydration이 끝나기 전에는 mode가 항상 기본값 "mock"이므로, 이 시점에 레코더를 만들면
  // 실제로는 Production 기기인데도 Mock 레코더로 영구 고정될 수 있다(빠른 녹음처럼 화면이
  // hydration 완료 전에 먼저 mount될 수 있는 경로에서 실제로 발생 가능 — 감사 중 발견).
  // hydrated가 true인 렌더에서만 생성해 이 문제를 막는다. (바깥 if로 hydrated를 먼저 분리해야
  // React Compiler의 react-hooks/refs 규칙이 인식하는 "지연 초기화" 패턴 형태가 유지된다.)
  if (hydrated) {
    if (recorderRef.current === null) {
      const factory = mode === "production" ? realAudioRecorderFactory : mockAudioRecorderFactory;
      recorderRef.current = factory.create();
    }
  }

  const [status, setStatus] = useState<AudioRecorderStatus>("idle");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    return recorder.subscribe(() => {
      setStatus(recorder.getStatus());
      setElapsedSeconds(recorder.getElapsedSeconds());
    });
    // hydrated가 false -> true로 바뀌는 순간에만 recorderRef가 새로 채워지므로, 그 전환에
    // 맞춰 구독도 다시 걸어야 한다(그 전에는 위 effect가 아무 것도 구독할 대상이 없었다).
  }, [hydrated]);

  const start = useCallback(async () => {
    await recorderRef.current?.start();
  }, []);

  const pause = useCallback(async () => {
    await recorderRef.current?.pause();
  }, []);

  const resume = useCallback(async () => {
    await recorderRef.current?.resume();
  }, []);

  const stop = useCallback(async (): Promise<AudioRecorderResult> => {
    if (!recorderRef.current) return { durationSeconds: 0, fileUri: null };
    return recorderRef.current.stop();
  }, []);

  const getLastError = useCallback((): string | null => {
    return recorderRef.current?.getLastError() ?? null;
  }, []);

  return { status, elapsedSeconds, start, pause, resume, stop, getLastError };
}
