import { AudioModule, AudioQuality, IOSOutputFormat, setAudioModeAsync } from "expo-audio";
import type { RecordingOptions } from "expo-audio";
import type {
  AudioRecorderFactory,
  AudioRecorderHandle,
  AudioRecorderResult,
  AudioRecorderStatus,
} from "./audio-recorder";

/**
 * PROJECT_SPEC.md 5.1 기준 목표(mono, 16~24kHz, ~32kbps AAC, .m4a)를 그대로 따른다.
 * `RecordingOptions` 타입이 ios/web 설정도 요구하므로(이 앱은 Android 전용 타깃이지만 타입
 * 계약을 만족시켜야 한다), 실제로 쓰지 않는 플랫폼에는 SDK가 예시로 제공하는 합리적인 기본값만
 * 채운다 — 임의로 지원되지 않는 값을 넣지 않는다(`node_modules/expo-audio` 타입 정의로 확인).
 *
 * 장시간 녹음 파일 크기: 32kbps 기준 1분≈0.24MB, 60분≈14.4MB, 90분≈21.6MB (PROJECT_SPEC 5.1).
 */
export const MEETING_RECORDING_OPTIONS: RecordingOptions = {
  extension: ".m4a",
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 32000,
  // 처리 완료 전까지 로컬에 안전하게 보존해야 하므로(요구사항 4번) 시스템이 임의로 지울 수 있는
  // cache가 아니라 document 디렉터리에 저장한다.
  directory: "document",
  android: {
    outputFormat: "mpeg4",
    audioEncoder: "aac",
  },
  ios: {
    audioQuality: AudioQuality.MEDIUM,
    outputFormat: IOSOutputFormat.MPEG4AAC,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
  web: {
    mimeType: "audio/webm",
    bitsPerSecond: 32000,
  },
};

/** expo-audio의 AudioRecorder(SharedObject 기반 클래스)를 AudioRecorderHandle 인터페이스로 감싼다. */
class RealAudioRecorder implements AudioRecorderHandle {
  // AudioModule.AudioRecorder는 런타임 인스턴스 프로퍼티(생성자)이고 expo-audio 자체 소스도
  // 이 패턴을 그대로 쓴다(node_modules/expo-audio/build/ExpoAudio.js) — eslint-plugin-import의
  // 정적 네임스페이스 분석이 이를 잘못 감지하는 오탐이라 이 줄만 비활성화한다.
  // eslint-disable-next-line import/namespace
  private recorder = new AudioModule.AudioRecorder(MEETING_RECORDING_OPTIONS);
  private status: AudioRecorderStatus = "idle";
  private lastError: string | null = null;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<() => void>();
  // 중복 start/stop 호출 방지
  private starting = false;
  private stopping = false;
  /**
   * stop() 호출 직전에 캡처한 최종 녹음 시간(초). expo-audio의 네이티브 stop() 구현은 정확한
   * 길이를 계산한 직후 내부 카운터를 reset하므로, stop()이 끝난 뒤 recorder.currentTime을 다시
   * 읽으면 0에 가까운 값이 나온다(실측: 실제 기기 녹음이 전부 DB에 1초로 저장되던 원인). 그래서
   * stop()을 호출하기 전에 미리 읽어 캐시해두고, 이후에는 이 값만 재사용한다.
   */
  private finalDurationSeconds: number | null = null;

  private emit(): void {
    this.listeners.forEach((listener) => listener());
  }

  private startTicking(): void {
    this.stopTicking();
    this.tickTimer = setInterval(() => this.emit(), 1000);
  }

  private stopTicking(): void {
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.tickTimer = null;
  }

  async start(): Promise<void> {
    if (this.starting || this.status === "recording") return;
    this.starting = true;
    try {
      // allowsBackgroundRecording — 화면이 꺼지거나 앱이 백그라운드로 가도 녹음이 계속되게 한다
      // (PROJECT_SPEC 5.2, foreground service는 app.json의 expo-audio 플러그인
      // enableBackgroundRecording 옵션이 등록한다).
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        allowsBackgroundRecording: true,
      });
      await this.recorder.prepareToRecordAsync();
      this.recorder.record();
      this.status = "recording";
      this.lastError = null;
      this.startTicking();
      this.emit();
    } catch (err) {
      this.status = "error";
      this.lastError = err instanceof Error ? err.message : "녹음을 시작하지 못했어요.";
      this.emit();
      throw err;
    } finally {
      this.starting = false;
    }
  }

  async pause(): Promise<void> {
    if (this.status !== "recording") return;
    this.recorder.pause();
    this.status = "paused";
    this.stopTicking();
    this.emit();
  }

  async resume(): Promise<void> {
    if (this.status !== "paused") return;
    this.recorder.record();
    this.status = "recording";
    this.startTicking();
    this.emit();
  }

  async stop(): Promise<AudioRecorderResult> {
    if (this.status === "stopped") {
      return { durationSeconds: this.finalDurationSeconds ?? 0, fileUri: this.recorder.uri };
    }
    if (this.stopping) {
      return { durationSeconds: this.finalDurationSeconds ?? 0, fileUri: this.recorder.uri };
    }
    this.stopping = true;
    // 정지되기 전(recording 또는 paused) 상태에서 미리 최종 시간을 읽는다 — pause 중이었다면
    // currentTime은 이미 pause 시점 값에 멈춰 있으므로 그대로 최종 시간이 된다.
    const capturedSeconds = Math.round(this.recorder.currentTime);
    try {
      await this.recorder.stop();
      this.status = "stopped";
      this.stopTicking();
      this.finalDurationSeconds = capturedSeconds;
      const result: AudioRecorderResult = {
        durationSeconds: capturedSeconds,
        fileUri: this.recorder.uri,
      };
      this.emit();
      return result;
    } catch (err) {
      this.status = "error";
      this.lastError = err instanceof Error ? err.message : "녹음을 종료하지 못했어요.";
      this.emit();
      throw err;
    } finally {
      this.stopping = false;
    }
  }

  getStatus(): AudioRecorderStatus {
    return this.status;
  }

  getElapsedSeconds(): number {
    return Math.round(this.recorder.currentTime);
  }

  getLastError(): string | null {
    return this.lastError;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export const realAudioRecorderFactory: AudioRecorderFactory = {
  create: () => new RealAudioRecorder(),
};
