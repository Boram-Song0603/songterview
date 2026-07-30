import { describe, expect, it } from "vitest";
import {
  buildDiarizedSegmentsJson,
  buildFallbackDiarizedJson,
  buildReadableTranscript,
  diarizedTranscriptionSchema,
  mergeConsecutiveSameSpeaker,
  type DiarizedSegment,
} from "../../lib/diarization";

function seg(overrides: Partial<DiarizedSegment>): DiarizedSegment {
  return { id: "seg_001", speaker: "A", start: 0, end: 1, text: "text", ...overrides };
}

describe("mergeConsecutiveSameSpeaker — 동일 화자 연속 segment 병합", () => {
  it("연속된 동일 화자 segment를 하나로 합친다 (start/end 보존)", () => {
    const merged = mergeConsecutiveSameSpeaker([
      seg({ id: "1", speaker: "A", start: 0, end: 2, text: "안녕하세요" }),
      seg({ id: "2", speaker: "A", start: 2, end: 5, text: "회의를 시작합니다" }),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ speaker: "A", start: 0, end: 5, text: "안녕하세요 회의를 시작합니다" });
  });

  it("다른 화자의 segment는 분리된 채로 유지한다", () => {
    const merged = mergeConsecutiveSameSpeaker([
      seg({ id: "1", speaker: "A", text: "질문입니다" }),
      seg({ id: "2", speaker: "B", text: "답변입니다" }),
    ]);
    expect(merged).toHaveLength(2);
    expect(merged.map((s) => s.speaker)).toEqual(["A", "B"]);
  });

  it("A -> B -> A처럼 같은 화자가 떨어져 있으면 합치지 않고 순서를 유지한다", () => {
    const merged = mergeConsecutiveSameSpeaker([
      seg({ id: "1", speaker: "A", text: "하나" }),
      seg({ id: "2", speaker: "B", text: "둘" }),
      seg({ id: "3", speaker: "A", text: "셋" }),
    ]);
    expect(merged.map((s) => s.text)).toEqual(["하나", "둘", "셋"]);
  });

  it("빈 배열을 그대로 빈 배열로 반환한다", () => {
    expect(mergeConsecutiveSameSpeaker([])).toEqual([]);
  });
});

describe("buildReadableTranscript — 사람이 읽는 전사문(발화자 라벨, 시간 미포함)", () => {
  it("발화자 라벨과 텍스트를 줄바꿈으로, 발화 사이를 빈 줄로 구분한다", () => {
    const text = buildReadableTranscript([
      seg({ id: "1", speaker: "A", text: "회의를 시작하겠습니다." }),
      seg({ id: "2", speaker: "B", text: "먼저 지난주 결과를 말씀드리겠습니다." }),
    ]);
    expect(text).toBe(
      "발화자 A\n회의를 시작하겠습니다.\n\n발화자 B\n먼저 지난주 결과를 말씀드리겠습니다."
    );
  });

  it("시간(HH:MM:SS 등)은 어디에도 포함하지 않는다", () => {
    const text = buildReadableTranscript([seg({ speaker: "A", start: 12.3, end: 45.6, text: "내용" })]);
    expect(text).not.toMatch(/\d{2}:\d{2}:\d{2}/);
  });

  it("공백만 있는 segment는 제외한다", () => {
    const text = buildReadableTranscript([
      seg({ id: "1", speaker: "A", text: "실제 발화" }),
      seg({ id: "2", speaker: "B", text: "   " }),
    ]);
    expect(text).toBe("발화자 A\n실제 발화");
  });

  it("speaker가 빈 문자열이면 '발화자 미상'으로 표시한다", () => {
    const text = buildReadableTranscript([seg({ speaker: "", text: "누군가 말함" })]);
    expect(text).toBe("발화자 미상\n누군가 말함");
  });

  it("동일 화자 연속 발화는 하나의 블록으로 합쳐 출력한다", () => {
    const text = buildReadableTranscript([
      seg({ id: "1", speaker: "A", text: "안녕하세요" }),
      seg({ id: "2", speaker: "A", text: "시작하겠습니다" }),
      seg({ id: "3", speaker: "B", text: "네 알겠습니다" }),
    ]);
    expect(text).toBe("발화자 A\n안녕하세요 시작하겠습니다\n\n발화자 B\n네 알겠습니다");
  });

  it("segment 순서를 그대로 유지한다", () => {
    const text = buildReadableTranscript([
      seg({ id: "1", speaker: "B", text: "먼저" }),
      seg({ id: "2", speaker: "A", text: "다음" }),
    ]);
    expect(text.indexOf("먼저")).toBeLessThan(text.indexOf("다음"));
  });

  it("한국어/이모지가 섞인 UTF-8 텍스트를 그대로 보존한다", () => {
    const text = buildReadableTranscript([seg({ speaker: "A", text: "좋습니다 👍 진행하죠" })]);
    expect(text).toContain("좋습니다 👍 진행하죠");
  });

  it("segments가 비어 있으면 빈 문자열을 반환한다", () => {
    expect(buildReadableTranscript([])).toBe("");
  });
});

describe("buildDiarizedSegmentsJson — 구조화 원본(diarized.json) 정규화", () => {
  it("version/model/diarizationApplied/duration/text/segments를 포함한다", () => {
    const json = buildDiarizedSegmentsJson({
      model: "gpt-4o-transcribe-diarize",
      duration: 120.5,
      text: "전체 전사문",
      segments: [seg({ id: "seg_001", speaker: "A", start: 0, end: 4.8, text: "회의를 시작하겠습니다." })],
    });
    expect(json).toEqual({
      version: 1,
      model: "gpt-4o-transcribe-diarize",
      diarizationApplied: true,
      duration: 120.5,
      text: "전체 전사문",
      segments: [{ id: "seg_001", speaker: "A", start: 0, end: 4.8, text: "회의를 시작하겠습니다." }],
    });
  });

  it("원본 speaker 라벨('A' 등)을 '발화자 A'로 바꾸지 않고 그대로 저장한다", () => {
    const json = buildDiarizedSegmentsJson({
      model: "gpt-4o-transcribe-diarize",
      duration: 1,
      text: "t",
      segments: [seg({ speaker: "B" })],
    });
    expect(json.segments[0]?.speaker).toBe("B");
  });

  it("공백만 있는 segment는 저장하지 않는다", () => {
    const json = buildDiarizedSegmentsJson({
      model: "gpt-4o-transcribe-diarize",
      duration: 1,
      text: "t",
      segments: [seg({ id: "1", text: "실제 발화" }), seg({ id: "2", text: "  " })],
    });
    expect(json.segments).toHaveLength(1);
  });

  it("API 키/헤더/usage 같은 불필요한 정보를 포함하지 않는다", () => {
    const json = buildDiarizedSegmentsJson({
      model: "gpt-4o-transcribe-diarize",
      duration: 1,
      text: "t",
      segments: [seg({})],
    });
    expect(Object.keys(json).sort()).toEqual(
      ["version", "model", "diarizationApplied", "duration", "text", "segments"].sort()
    );
  });
});

describe("buildFallbackDiarizedJson — segments 없음/미적용 fallback", () => {
  it("diarizationApplied:false와 reason을 기록하고 segments는 빈 배열이다", () => {
    const json = buildFallbackDiarizedJson({
      model: "gpt-4o-transcribe-diarize",
      text: "전사된 일반 텍스트",
      reason: "segments_missing",
    });
    expect(json).toEqual({
      version: 1,
      model: "gpt-4o-transcribe-diarize",
      diarizationApplied: false,
      reason: "segments_missing",
      duration: null,
      text: "전사된 일반 텍스트",
      segments: [],
    });
  });

  it("diarize 모델이 아닐 때의 reason(model_not_diarize)도 그대로 기록한다", () => {
    const json = buildFallbackDiarizedJson({ model: "whisper-1", text: "t", reason: "model_not_diarize" });
    expect(json.reason).toBe("model_not_diarize");
    expect(json.model).toBe("whisper-1");
  });
});

describe("diarizedTranscriptionSchema — OpenAI diarized_json 런타임 검증", () => {
  it("정상적인 diarized 응답 형태를 허용한다", () => {
    const result = diarizedTranscriptionSchema.safeParse({
      text: "전체 전사문",
      duration: 120.5,
      segments: [{ id: "seg_001", speaker: "A", start: 0, end: 4.8, text: "안녕하세요" }],
    });
    expect(result.success).toBe(true);
  });

  it("segments 필드가 아예 없으면 거부한다 (일반 Transcription 응답과 구분)", () => {
    const result = diarizedTranscriptionSchema.safeParse({ text: "그냥 텍스트" });
    expect(result.success).toBe(false);
  });

  it("segments가 빈 배열이면 스키마 자체는 통과하지만 호출부에서 applied:false로 처리한다", () => {
    const result = diarizedTranscriptionSchema.safeParse({ text: "t", duration: 1, segments: [] });
    expect(result.success).toBe(true);
    expect(result.success && result.data.segments.length === 0).toBe(true);
  });

  it("segment에 필수 필드가 빠지면 거부한다", () => {
    const result = diarizedTranscriptionSchema.safeParse({
      text: "t",
      duration: 1,
      segments: [{ id: "1", speaker: "A" }],
    });
    expect(result.success).toBe(false);
  });
});
