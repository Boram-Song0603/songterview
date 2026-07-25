import type {
  AudioRecorderFactory,
  AudioRecorderHandle,
  AudioRecorderResult,
  AudioRecorderStatus,
} from "../services/audio-recorder";

/** 실제 마이크를 쓰지 않고 1초마다 경과 시간만 늘리는 목 구현. */
class MockAudioRecorder implements AudioRecorderHandle {
  private status: AudioRecorderStatus = "idle";
  private elapsedSeconds = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<() => void>();

  private emit() {
    this.listeners.forEach((listener) => listener());
  }

  private tick() {
    this.elapsedSeconds += 1;
    this.emit();
  }

  async start(): Promise<void> {
    this.status = "recording";
    this.elapsedSeconds = 0;
    this.timer = setInterval(() => this.tick(), 1000);
    this.emit();
  }

  async pause(): Promise<void> {
    if (this.status !== "recording") return;
    this.status = "paused";
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.emit();
  }

  async resume(): Promise<void> {
    if (this.status !== "paused") return;
    this.status = "recording";
    this.timer = setInterval(() => this.tick(), 1000);
    this.emit();
  }

  async stop(): Promise<AudioRecorderResult> {
    this.status = "stopped";
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.emit();
    return { durationSeconds: this.elapsedSeconds, fileUri: null };
  }

  getStatus(): AudioRecorderStatus {
    return this.status;
  }

  getElapsedSeconds(): number {
    return this.elapsedSeconds;
  }

  getLastError(): string | null {
    return null;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export const mockAudioRecorderFactory: AudioRecorderFactory = {
  create: () => new MockAudioRecorder(),
};
