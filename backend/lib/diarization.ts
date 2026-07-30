import { z } from "zod";

/** 이 모델일 때만 diarized_json을 요청한다. 다른 모델(whisper-1 등)은 기존 동작 그대로. */
export const DIARIZE_TRANSCRIBE_MODEL = "gpt-4o-transcribe-diarize";

export const diarizedSegmentSchema = z.object({
  id: z.string(),
  speaker: z.string(),
  start: z.number(),
  end: z.number(),
  text: z.string(),
});
export type DiarizedSegment = z.infer<typeof diarizedSegmentSchema>;

/** OpenAI SDK가 diarized_json 응답을 `Transcription`(text만 있는 타입)으로만 타이핑하므로
 * (openai 6.49.0 기준 `TranscriptionDiarized`로 좁혀주는 오버로드가 없음), 런타임에 직접 검증한다. */
export const diarizedTranscriptionSchema = z.object({
  text: z.string(),
  duration: z.number(),
  segments: z.array(diarizedSegmentSchema),
});
export type DiarizedTranscription = z.infer<typeof diarizedTranscriptionSchema>;

const UNKNOWN_SPEAKER_LABEL = "발화자 미상";

function speakerLabel(speaker: string): string {
  const trimmed = speaker.trim();
  return trimmed ? `발화자 ${trimmed}` : UNKNOWN_SPEAKER_LABEL;
}

/** 공백만 있는 segment를 제거한다. */
function dropBlankSegments(segments: DiarizedSegment[]): DiarizedSegment[] {
  return segments.filter((s) => s.text.trim().length > 0);
}

/**
 * 연속된 동일 화자 segment를 하나로 합친다. speaker 문자열이 동일한 경우만 합치므로(빈
 * 문자열끼리도 하나의 그룹) 순서는 항상 그대로 유지된다. 합친 segment는 첫 segment의 start,
 * 마지막 segment의 end를 보존하고 text는 공백 하나로 이어붙인다.
 */
export function mergeConsecutiveSameSpeaker(segments: DiarizedSegment[]): DiarizedSegment[] {
  const merged: DiarizedSegment[] = [];
  for (const segment of segments) {
    const last = merged[merged.length - 1];
    if (last && last.speaker === segment.speaker) {
      merged[merged.length - 1] = {
        ...last,
        end: segment.end,
        text: `${last.text} ${segment.text}`.trim(),
      };
      continue;
    }
    merged.push({ ...segment });
  }
  return merged;
}

/**
 * 사람이 읽는 전사문을 만든다 — "발화자 A" 다음 줄에 텍스트, 발화 사이 빈 줄. 시간은 표시하지
 * 않는다(사용자 요청). 공백 segment 제거 + 동일 화자 연속 병합을 거친 뒤 포맷팅만 한다 —
 * LLM을 호출하지 않는 순수 문자열 처리다.
 */
export function buildReadableTranscript(segments: DiarizedSegment[]): string {
  const merged = mergeConsecutiveSameSpeaker(dropBlankSegments(segments));
  return merged.map((s) => `${speakerLabel(s.speaker)}\n${s.text.trim()}`).join("\n\n");
}

export type DiarizedJsonV1 = {
  version: 1;
  model: string;
  diarizationApplied: boolean;
  reason?: string;
  duration: number | null;
  text: string;
  segments: DiarizedSegment[];
};

/**
 * R2에 저장할 구조화 원본(diarized.json)을 만든다. OpenAI 응답 객체를 그대로 직렬화하지 않고
 * 필요한 값만 뽑는다(API 키/헤더/usage 등은 포함하지 않음). segments는 공백만 제거하고 원본
 * speaker 라벨("A" 등)을 그대로 보존한다 — "발화자 A" 변환은 buildReadableTranscript에서만 한다.
 */
export function buildDiarizedSegmentsJson(input: {
  model: string;
  duration: number;
  text: string;
  segments: DiarizedSegment[];
}): DiarizedJsonV1 {
  return {
    version: 1,
    model: input.model,
    diarizationApplied: true,
    duration: input.duration,
    text: input.text,
    segments: dropBlankSegments(input.segments),
  };
}

/** segments가 없거나(모델이 diarize가 아니거나 응답 형식이 예상과 다름) 비어 있을 때 저장할 형태. */
export function buildFallbackDiarizedJson(input: { model: string; text: string; reason: string }): DiarizedJsonV1 {
  return {
    version: 1,
    model: input.model,
    diarizationApplied: false,
    reason: input.reason,
    duration: null,
    text: input.text,
    segments: [],
  };
}
