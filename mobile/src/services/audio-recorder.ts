/**
 * 실제 녹음 모듈(expo-audio)로 교체 가능하도록 인터페이스를 분리한다. mocks/mock-audio-recorder.ts
 * (UI 흐름 검증용, Mock 데이터 소스)와 services/real-audio-recorder.ts(실제 마이크 녹음,
 * Production 데이터 소스) 두 구현체가 이 인터페이스를 따른다. 사용하는 쪽(useAudioRecorder 훅)은
 * 데이터 소스 선택(mock/production)에 따라 팩토리만 바꿔 끼운다.
 */
export type AudioRecorderStatus = "idle" | "recording" | "paused" | "stopped" | "error";

export type AudioRecorderResult = {
  durationSeconds: number;
  /** 실제 구현에서는 로컬 파일 URI가 들어간다. Mock 구현은 항상 null을 반환한다. */
  fileUri: string | null;
};

export interface AudioRecorderHandle {
  start(): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  stop(): Promise<AudioRecorderResult>;
  getStatus(): AudioRecorderStatus;
  getElapsedSeconds(): number;
  /** 녹음 중 발생한 마지막 오류 메시지. 오류가 없으면 null(Mock 구현은 항상 null). */
  getLastError(): string | null;
  /** 상태/경과 시간이 바뀔 때마다 호출된다. 구독 해제 함수를 반환한다. */
  subscribe(listener: () => void): () => void;
}

export interface AudioRecorderFactory {
  create(): AudioRecorderHandle;
}
