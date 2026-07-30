/** 녹음 중 화면의 실시간 스톱워치 표시 전용(mm:ss, 1시간 이상이면 hh:mm:ss). */
export function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

export function formatRecordedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * 녹음 길이를 사람이 읽기 자연스러운 한국어 문구로 표현한다 — 녹음 완료/처리/상세 화면이 전부
 * 이 함수 하나만 쓴다("강의 · 0분" 같은 어색한 표현을 없애기 위한 공통 포맷터).
 *
 * - 59초 이하: "35초"
 * - 1시간 미만: "12분 08초" (초는 2자리 padding)
 * - 1시간 이상: "1시간 24분" (분은 2자리 padding, 초는 표시하지 않음)
 */
export function formatDurationLabel(totalSecondsInput: number): string {
  const totalSeconds = Math.max(0, Math.round(totalSecondsInput));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) return `${hours}시간 ${pad2(minutes)}분`;
  if (totalSeconds >= 60) return `${minutes}분 ${pad2(seconds)}초`;
  return `${seconds}초`;
}
