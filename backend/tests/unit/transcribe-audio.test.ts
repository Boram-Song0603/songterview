/**
 * services/transcribe-audio.ts(transcribeNoteAudio)의 서비스 레벨 테스트.
 *
 * lib/openai.ts의 transcribeAudioBuffer만 모킹하고(실제 OpenAI 호출 없음), lib/diarization.ts의
 * 순수 함수(buildReadableTranscript/buildDiarizedSegmentsJson/buildFallbackDiarizedJson)는 실제
 * 구현을 그대로 통과시킨다 — 이 함수들 자체는 tests/unit/diarization.test.ts에서 이미 단위
 * 검증됐으므로, 여기서는 "서비스가 그 결과를 올바른 pathname/content type으로 R2에 저장하고
 * notesRepo.update에 올바른 값을 넘기는지"라는 배선(wiring)만 검증한다.
 *
 * object storage(R2)와 note repository(Neon)도 모킹한다 — 실제 네트워크/DB 접근 없음.
 * process-meeting-workflow.test.ts와 동일하게 `@/` 경로 별칭 + importOriginal 부분 모킹 패턴을 쓴다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/openai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/openai")>();
  return { ...actual, transcribeAudioBuffer: vi.fn() };
});

vi.mock("@/lib/storage", () => ({
  objectStorage: { downloadObject: vi.fn(), putObject: vi.fn() },
}));

vi.mock("@/repositories/notes-repository", () => ({ update: vi.fn() }));

import { AppError } from "@/lib/errors";
import { transcribeAudioBuffer, type TranscribeResult } from "@/lib/openai";
import { buildDiarizedJsonPathname, buildTranscriptPathname } from "@/lib/pathnames";
import { objectStorage } from "@/lib/storage";
import * as notesRepo from "@/repositories/notes-repository";
import type { Note } from "@/db/schema";
import { transcribeNoteAudio } from "@/services/transcribe-audio";

const NOTE_ID = "11111111-2222-4333-8444-555555555555";
const AUDIO_PATHNAME = `audio/${NOTE_ID}/original.m4a`;
const FULL_TXT_PATHNAME = buildTranscriptPathname(NOTE_ID);
const DIARIZED_JSON_PATHNAME = buildDiarizedJsonPathname(NOTE_ID);

function fakeNote(overrides: Partial<Note> = {}): Note {
  return { id: NOTE_ID, audioPathname: AUDIO_PATHNAME, ...overrides } as Note;
}

function fakeTranscribeResult(overrides: Partial<TranscribeResult> = {}): TranscribeResult {
  return {
    text: "기본 텍스트",
    fileSizeBytes: 1234,
    model: "gpt-4o-transcribe-diarize",
    containerBrandFixed: false,
    originalContainerBrand: null,
    diarization: { applied: false, reason: "model_not_diarize" },
    ...overrides,
  };
}

describe("transcribeNoteAudio — 서비스 레벨 (외부 API/DB 전부 모킹)", () => {
  beforeEach(() => {
    vi.mocked(objectStorage.downloadObject).mockResolvedValue(new Uint8Array([1, 2, 3]));
    vi.mocked(objectStorage.putObject).mockResolvedValue(undefined);
    vi.mocked(notesRepo.update).mockImplementation(async (_id, patch) => ({ ...fakeNote(), ...patch }) as Note);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("6.1 화자분리 성공", () => {
    it("전사 함수 1회 호출, 화자 라벨이 병합된 full.txt와 diarized.json을 올바른 pathname/content-type으로 저장한다", async () => {
      vi.mocked(transcribeAudioBuffer).mockResolvedValue(
        fakeTranscribeResult({
          text: "전체 합쳐진 전사문",
          model: "gpt-4o-transcribe-diarize",
          diarization: {
            applied: true,
            duration: 12.5,
            segments: [
              { id: "seg_001", speaker: "A", start: 0, end: 4, text: "안녕하세요" },
              { id: "seg_002", speaker: "A", start: 4, end: 6, text: "회의를 시작합니다" },
              { id: "seg_003", speaker: "B", start: 6, end: 10, text: "네 알겠습니다" },
            ],
          },
        })
      );

      const result = await transcribeNoteAudio(fakeNote());

      // 전사 API는 정확히 1회, 실제 다운로드된 buffer와 파일명이 그대로 전달된다.
      expect(transcribeAudioBuffer).toHaveBeenCalledTimes(1);
      expect(vi.mocked(transcribeAudioBuffer).mock.calls[0]?.[0]).toEqual(Buffer.from([1, 2, 3]));
      expect(vi.mocked(transcribeAudioBuffer).mock.calls[0]?.[1]).toBe("original.m4a");

      expect(objectStorage.putObject).toHaveBeenCalledTimes(2);

      const [fullTxtCall, diarizedJsonCall] = vi.mocked(objectStorage.putObject).mock.calls;
      expect(fullTxtCall?.[0]).toBe(FULL_TXT_PATHNAME);
      // 동일 화자(A) 연속 segment가 병합되고, 화자 라벨이 사람이 읽는 형태로 바뀐다.
      expect(fullTxtCall?.[1]).toBe("발화자 A\n안녕하세요 회의를 시작합니다\n\n발화자 B\n네 알겠습니다");
      expect(fullTxtCall?.[2]).toBe("text/plain; charset=utf-8");

      expect(diarizedJsonCall?.[0]).toBe(DIARIZED_JSON_PATHNAME);
      expect(diarizedJsonCall?.[2]).toBe("application/json; charset=utf-8");
      const diarizedJson = JSON.parse(diarizedJsonCall?.[1] as string);
      expect(diarizedJson.diarizationApplied).toBe(true);
      expect(diarizedJson.segments).toHaveLength(3); // diarized.json은 원본 segment 단위를 보존(병합은 full.txt 전용)
      expect(diarizedJson.segments[0]).toEqual({ id: "seg_001", speaker: "A", start: 0, end: 4, text: "안녕하세요" });

      // 반환값과 notesRepo.update 호출: 기존 transcriptPathname 계약 유지.
      expect(notesRepo.update).toHaveBeenCalledWith(NOTE_ID, {
        transcriptPathname: FULL_TXT_PATHNAME,
        audioSizeBytes: 1234,
        originalContainerBrand: null,
        containerBrandFixed: false,
      });
      expect(result.transcriptPathname).toBe(FULL_TXT_PATHNAME);
    });
  });

  describe("6.2 화자분리 segments가 비어 있음 (fallback)", () => {
    it("전사 API 추가 호출 없이 원문 텍스트로 fallback 저장한다", async () => {
      vi.mocked(transcribeAudioBuffer).mockResolvedValue(
        fakeTranscribeResult({
          text: "화자 구분 없이 그냥 이어진 텍스트입니다.",
          model: "gpt-4o-transcribe-diarize",
          diarization: { applied: false, reason: "segments_missing" },
        })
      );

      await transcribeNoteAudio(fakeNote());

      expect(transcribeAudioBuffer).toHaveBeenCalledTimes(1);
      const [fullTxtCall, diarizedJsonCall] = vi.mocked(objectStorage.putObject).mock.calls;
      expect(fullTxtCall?.[1]).toBe("화자 구분 없이 그냥 이어진 텍스트입니다.");
      expect(fullTxtCall?.[1]).not.toContain("발화자");

      const diarizedJson = JSON.parse(diarizedJsonCall?.[1] as string);
      expect(diarizedJson).toEqual({
        version: 1,
        model: "gpt-4o-transcribe-diarize",
        diarizationApplied: false,
        reason: "segments_missing",
        duration: null,
        text: "화자 구분 없이 그냥 이어진 텍스트입니다.",
        segments: [],
      });
    });
  });

  describe("6.3 화자 정보가 불완전(그러나 schema상 유효)한 segment", () => {
    it("공백 segment는 제거하고, 순서가 뒤섞이거나 동일 화자가 반복돼도 전체 내용을 잃지 않는다", async () => {
      vi.mocked(transcribeAudioBuffer).mockResolvedValue(
        fakeTranscribeResult({
          text: "무시됨(세그먼트 기준으로 재구성)",
          diarization: {
            applied: true,
            duration: 9,
            segments: [
              { id: "1", speaker: "B", start: 5, end: 6, text: "나중 발화처럼 보이지만 먼저 옴" },
              { id: "2", speaker: "", start: 0, end: 0, text: "   " }, // 공백뿐 -> 제거 대상
              { id: "3", speaker: "A", start: 1, end: 2, text: "짧음" }, // 비정상적으로 짧은 segment
              { id: "4", speaker: "A", start: 2, end: 3, text: "이어짐" }, // 동일 화자 연속 -> 병합
              { id: "5", speaker: "", start: 3, end: 4, text: "화자 미상 발화" }, // speaker 누락
            ],
          },
        })
      );

      await transcribeNoteAudio(fakeNote());

      const [fullTxtCall, diarizedJsonCall] = vi.mocked(objectStorage.putObject).mock.calls;
      const fullText = fullTxtCall?.[1] as string;

      // 공백 segment의 흔적은 없어야 하고, 나머지 실제 발화 내용은 전부 남아 있어야 한다.
      expect(fullText).toContain("나중 발화처럼 보이지만 먼저 옴");
      expect(fullText).toContain("짧음 이어짐"); // 동일 화자(A) 연속 병합
      expect(fullText).toContain("화자 미상 발화");
      expect(fullText).toContain("발화자 미상"); // speaker: "" -> 미상 라벨

      const diarizedJson = JSON.parse(diarizedJsonCall?.[1] as string);
      expect(diarizedJson.diarizationApplied).toBe(true);
      // 공백 segment(2번)만 제거되고 나머지 4개는 diarized.json에 원본 단위 그대로 남는다.
      expect(diarizedJson.segments).toHaveLength(4);
      expect(transcribeAudioBuffer).toHaveBeenCalledTimes(1);
    });
  });

  describe("6.4 diarization 필드 자체가 없는 기존(비 diarize) 모델 응답", () => {
    it("기존 whisper-1 등과 완전히 동일하게 원문 텍스트만 저장한다 (하위 호환)", async () => {
      vi.mocked(transcribeAudioBuffer).mockResolvedValue(
        fakeTranscribeResult({
          text: "예전 방식 그대로의 전사 결과",
          model: "whisper-1",
          diarization: { applied: false, reason: "model_not_diarize" },
        })
      );

      await transcribeNoteAudio(fakeNote());

      const [fullTxtCall, diarizedJsonCall] = vi.mocked(objectStorage.putObject).mock.calls;
      // 기존 코드(diarization 도입 이전)가 result.text를 그대로 저장하던 것과 완전히 동일한 값.
      expect(fullTxtCall?.[1]).toBe("예전 방식 그대로의 전사 결과");

      const diarizedJson = JSON.parse(diarizedJsonCall?.[1] as string);
      expect(diarizedJson.diarizationApplied).toBe(false);
      expect(diarizedJson.reason).toBe("model_not_diarize");
      expect(diarizedJson.model).toBe("whisper-1");
      expect(transcribeAudioBuffer).toHaveBeenCalledTimes(1);
    });
  });

  describe("6.5 빈 transcript 결과 — 전사 실패로 처리(운영 적용 전 보완)", () => {
    it("text가 빈 문자열이면 TRANSCRIPTION_FAILED로 실패하고 아무것도 저장하지 않는다", async () => {
      vi.mocked(transcribeAudioBuffer).mockResolvedValue(
        fakeTranscribeResult({ text: "", diarization: { applied: false, reason: "model_not_diarize" } })
      );

      const caught: unknown = await transcribeNoteAudio(fakeNote()).catch((err) => err);

      expect(caught).toBeInstanceOf(AppError);
      expect(caught).toMatchObject({ code: "TRANSCRIPTION_FAILED", stage: "transcribing", retryable: false });
      expect(objectStorage.putObject).not.toHaveBeenCalled();
      expect(notesRepo.update).not.toHaveBeenCalled();
      expect(transcribeAudioBuffer).toHaveBeenCalledTimes(1); // 다른 모델로 재호출하지 않는다
    });

    it("text가 공백뿐이면(개행/탭 포함) 마찬가지로 TRANSCRIPTION_FAILED(retryable:false)로 실패한다", async () => {
      vi.mocked(transcribeAudioBuffer).mockResolvedValue(
        fakeTranscribeResult({ text: "   \n\t  ", diarization: { applied: false, reason: "model_not_diarize" } })
      );

      const caught: unknown = await transcribeNoteAudio(fakeNote()).catch((err) => err);

      expect(caught).toBeInstanceOf(AppError);
      expect(caught).toMatchObject({ code: "TRANSCRIPTION_FAILED", stage: "transcribing", retryable: false });
      expect(objectStorage.putObject).not.toHaveBeenCalled();
      expect(notesRepo.update).not.toHaveBeenCalled();
      expect(transcribeAudioBuffer).toHaveBeenCalledTimes(1);
    });

    it("오류 메시지에 전사 내용이나 OpenAI 응답 원문을 포함하지 않는다", async () => {
      vi.mocked(transcribeAudioBuffer).mockResolvedValue(
        fakeTranscribeResult({ text: "", diarization: { applied: false, reason: "model_not_diarize" } })
      );

      const caught = (await transcribeNoteAudio(fakeNote()).catch((err) => err)) as AppError;
      expect(caught.message).not.toContain("기본 텍스트"); // fakeTranscribeResult 기본값 등 실제 내용 미포함
      expect(typeof caught.message).toBe("string");
      expect(caught.message.length).toBeLessThan(50); // 고정된 일반 안내 문구 수준
    });
  });

  describe("6.6 object storage 저장 실패", () => {
    it("full.txt 저장이 실패하면 R2_UPLOAD_FAILED로 던지고, diarized.json은 시도하지 않으며 notesRepo.update도 호출하지 않는다", async () => {
      vi.mocked(transcribeAudioBuffer).mockResolvedValue(fakeTranscribeResult());
      vi.mocked(objectStorage.putObject).mockRejectedValueOnce(new Error("R2 network error"));

      const caught: unknown = await transcribeNoteAudio(fakeNote()).catch((err) => err);

      expect(caught).toBeInstanceOf(AppError);
      expect(caught).toMatchObject({ code: "R2_UPLOAD_FAILED", stage: "transcribing" });
      // full.txt 저장에서 바로 실패했으므로 diarized.json putObject는 시도되지 않는다(호출 1회뿐).
      expect(objectStorage.putObject).toHaveBeenCalledTimes(1);
      expect(notesRepo.update).not.toHaveBeenCalled();
      expect(transcribeAudioBuffer).toHaveBeenCalledTimes(1); // 저장 실패는 전사 재호출로 이어지지 않는다
    });

    it("diarized.json 저장이 실패하면(full.txt는 성공) R2_UPLOAD_FAILED로 던지고 notesRepo.update는 호출하지 않는다", async () => {
      vi.mocked(transcribeAudioBuffer).mockResolvedValue(fakeTranscribeResult());
      vi.mocked(objectStorage.putObject)
        .mockResolvedValueOnce(undefined) // full.txt 성공
        .mockRejectedValueOnce(new Error("R2 network error")); // diarized.json 실패

      await expect(transcribeNoteAudio(fakeNote())).rejects.toMatchObject({
        code: "R2_UPLOAD_FAILED",
        stage: "transcribing",
      });

      expect(objectStorage.putObject).toHaveBeenCalledTimes(2);
      expect(notesRepo.update).not.toHaveBeenCalled();
      expect(transcribeAudioBuffer).toHaveBeenCalledTimes(1);
    });
  });
});
