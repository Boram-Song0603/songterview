/**
 * R2 오디오/전사문 경로 규칙을 한 곳에서 관리한다. 서버가 항상 이 함수로 pathname을 만들고,
 * 클라이언트가 보낸 pathname은 이 규칙과 정확히 일치하는지만 검증한다 (임의 pathname 금지).
 */

export const ALLOWED_AUDIO_EXTENSIONS = ["m4a", "mp4", "mp3", "wav", "webm", "ogg", "flac"] as const;
export type AllowedAudioExtension = (typeof ALLOWED_AUDIO_EXTENSIONS)[number];

const AUDIO_PATHNAME_PATTERN = new RegExp(
  `^audio/([0-9a-fA-F-]{36})/original\\.(${ALLOWED_AUDIO_EXTENSIONS.join("|")})$`
);

export function extensionFromFileName(fileName: string): AllowedAudioExtension | null {
  const dotIndex = fileName.lastIndexOf(".");
  if (dotIndex === -1) return null;
  const ext = fileName.slice(dotIndex + 1).toLowerCase();
  return (ALLOWED_AUDIO_EXTENSIONS as readonly string[]).includes(ext)
    ? (ext as AllowedAudioExtension)
    : null;
}

export function buildAudioPathname(noteId: string, extension: AllowedAudioExtension): string {
  return `audio/${noteId}/original.${extension}`;
}

export function buildTranscriptPathname(noteId: string): string {
  return `transcripts/${noteId}/full.txt`;
}

/** 발화자 diarization 구조화 원본(diarized.json) 경로. noteId로부터 결정적으로 계산되므로
 * 별도 DB 컬럼에 저장할 필요가 없다. */
export function buildDiarizedJsonPathname(noteId: string): string {
  return `transcripts/${noteId}/diarized.json`;
}

/** pathname이 정확히 이 noteId의 표준 오디오 경로 형식인지 확인한다 (임의 경로 주입 방지). */
export function isValidAudioPathname(noteId: string, pathname: string): boolean {
  const match = AUDIO_PATHNAME_PATTERN.exec(pathname);
  if (!match) return false;
  return match[1]?.toLowerCase() === noteId.toLowerCase();
}

export function extensionFromAudioPathname(pathname: string): AllowedAudioExtension | null {
  const match = AUDIO_PATHNAME_PATTERN.exec(pathname);
  const ext = match?.[2];
  return ext ? (ext as AllowedAudioExtension) : null;
}
