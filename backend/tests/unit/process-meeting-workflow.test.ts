/**
 * workflows/process-meeting-workflow.ts의 스텝 로직(비즈니스 로직) 단위 테스트.
 *
 * "use workflow"/"use step" 디렉티브는 Next 빌드 파이프라인(SWC 플러그인)을 통해서만 컴파일되고
 * (docs/DECISIONS.md 4번), vitest는 이 변환을 거치지 않는다 — 즉 이 테스트에서는 디렉티브가
 * 아무 효과 없는 문자열로 취급되고, 함수들이 평범한 중첩 async 호출로 그대로 실행된다.
 * 그래서 스텝 내부의 completedStages skip 로직 / 실패 시 markError·FatalError·RetryableError
 * 분기를 여기서 검증할 수 있다. 실제 durable 실행/재개 자체는 실행 중인 Next 서버(로컬 dev 또는
 * 실제 Vercel 배포)를 통해서만 검증 가능하다 — Phase 0 당시 이 목적으로 썼던 로컬 전용 검증
 * 라우트(`/api/verify-workflow`)는 인증 없이 외부에서 Workflow를 실행/조회할 수 있는 문제가
 * 있어 Production 보안 정리 때 제거했다(docs/DECISIONS.md 17번). 실제 durable 실행은 이후
 * `processMeetingWorkflow`를 통해 로컬(14번)과 실제 Vercel Production(17번) 양쪽에서 이미
 * end-to-end로 검증됐다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("workflow", async (importOriginal) => {
  const actual = await importOriginal<typeof import("workflow")>();
  return { ...actual, getStepMetadata: vi.fn() };
});

vi.mock("@/repositories/notes-repository", () => ({
  findById: vi.fn(),
  update: vi.fn(),
  appendCompletedStage: vi.fn(),
  markError: vi.fn(),
  markDone: vi.fn(),
}));

vi.mock("@/services/validate-audio", () => ({ validateNoteAudio: vi.fn() }));
vi.mock("@/services/transcribe-audio", () => ({ transcribeNoteAudio: vi.fn() }));
vi.mock("@/services/structure-notes", () => ({ structureNoteTranscript: vi.fn() }));
vi.mock("@/services/publish-notion", () => ({ publishNoteToNotion: vi.fn() }));

import { AppError } from "@/lib/errors";
import * as notesRepo from "@/repositories/notes-repository";
import { validateNoteAudio } from "@/services/validate-audio";
import { transcribeNoteAudio } from "@/services/transcribe-audio";
import { structureNoteTranscript } from "@/services/structure-notes";
import { publishNoteToNotion } from "@/services/publish-notion";
import { getStepMetadata } from "workflow";
import { processMeetingWorkflow } from "../../workflows/process-meeting-workflow";

const NOTE_ID = "0d3f1a2b-4c5d-4e6f-8a9b-1234567890ab";

function fakeNote(overrides: Record<string, unknown> = {}) {
  return {
    id: NOTE_ID,
    status: "queued",
    completedStages: [] as string[],
    ...overrides,
  };
}

describe("processMeetingWorkflow — 스텝 skip 로직", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getStepMetadata).mockReturnValue({ attempt: 1 } as never);
  });

  it("건너뛰지 않고 4단계를 전부 실행한 뒤 markDone을 호출한다 (completedStages가 비어있을 때)", async () => {
    vi.mocked(notesRepo.findById).mockResolvedValue(fakeNote() as never);
    vi.mocked(validateNoteAudio).mockResolvedValue(fakeNote() as never);
    vi.mocked(transcribeNoteAudio).mockResolvedValue(fakeNote() as never);
    vi.mocked(structureNoteTranscript).mockResolvedValue(fakeNote() as never);
    vi.mocked(publishNoteToNotion).mockResolvedValue(fakeNote() as never);

    await processMeetingWorkflow(NOTE_ID);

    expect(validateNoteAudio).toHaveBeenCalledTimes(1);
    expect(transcribeNoteAudio).toHaveBeenCalledTimes(1);
    expect(structureNoteTranscript).toHaveBeenCalledTimes(1);
    expect(publishNoteToNotion).toHaveBeenCalledTimes(1);
    expect(notesRepo.appendCompletedStage).toHaveBeenCalledWith(NOTE_ID, "validated");
    expect(notesRepo.appendCompletedStage).toHaveBeenCalledWith(NOTE_ID, "transcribed");
    expect(notesRepo.appendCompletedStage).toHaveBeenCalledWith(NOTE_ID, "structured");
    expect(notesRepo.appendCompletedStage).toHaveBeenCalledWith(NOTE_ID, "published");
    expect(notesRepo.markDone).toHaveBeenCalledWith(NOTE_ID);
  });

  it("이미 completedStages에 있는 단계는 서비스 함수를 다시 호출하지 않는다 (재시도 재개)", async () => {
    vi.mocked(notesRepo.findById).mockResolvedValue(
      fakeNote({ completedStages: ["validated", "transcribed"] }) as never
    );
    vi.mocked(structureNoteTranscript).mockResolvedValue(fakeNote() as never);
    vi.mocked(publishNoteToNotion).mockResolvedValue(fakeNote() as never);

    await processMeetingWorkflow(NOTE_ID);

    expect(validateNoteAudio).not.toHaveBeenCalled();
    expect(transcribeNoteAudio).not.toHaveBeenCalled();
    expect(structureNoteTranscript).toHaveBeenCalledTimes(1);
    expect(publishNoteToNotion).toHaveBeenCalledTimes(1);
    expect(notesRepo.markDone).toHaveBeenCalledWith(NOTE_ID);
  });

  it("status가 이미 done이면 markDone을 다시 호출하지 않는다", async () => {
    vi.mocked(notesRepo.findById).mockResolvedValue(
      fakeNote({
        status: "done",
        completedStages: ["validated", "transcribed", "structured", "published"],
      }) as never
    );

    await processMeetingWorkflow(NOTE_ID);

    expect(notesRepo.markDone).not.toHaveBeenCalled();
  });
});

describe("processMeetingWorkflow — 실패 처리(FatalError/RetryableError)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(notesRepo.findById).mockResolvedValue(fakeNote() as never);
  });
  afterEach(() => vi.restoreAllMocks());

  it("재시도 불가능한 AppError는 즉시 markError를 기록하고 FatalError를 던진다", async () => {
    vi.mocked(getStepMetadata).mockReturnValue({ attempt: 1 } as never);
    vi.mocked(validateNoteAudio).mockRejectedValue(
      new AppError({
        code: "AUDIO_INVALID_FORMAT",
        message: "지원하지 않는 형식입니다.",
        stage: "validating",
        retryable: false,
      })
    );

    await expect(processMeetingWorkflow(NOTE_ID)).rejects.toThrow(/AUDIO_INVALID_FORMAT/);
    expect(notesRepo.markError).toHaveBeenCalledTimes(1);
    const [, recordedError] = vi.mocked(notesRepo.markError).mock.calls[0]!;
    expect(recordedError.code).toBe("AUDIO_INVALID_FORMAT");
  });

  it("재시도 가능한 AppError는 재시도 여지가 남아있으면 markError 없이 재시도만 유도한다", async () => {
    vi.mocked(getStepMetadata).mockReturnValue({ attempt: 1 } as never); // maxRetries=3보다 작음
    vi.mocked(transcribeNoteAudio).mockRejectedValue(
      new AppError({
        code: "TRANSCRIPTION_FAILED",
        message: "일시적 오류",
        stage: "transcribing",
        retryable: true,
      })
    );
    vi.mocked(validateNoteAudio).mockResolvedValue(fakeNote() as never);
    vi.mocked(notesRepo.findById).mockResolvedValue(
      fakeNote({ completedStages: ["validated"] }) as never
    );

    await expect(processMeetingWorkflow(NOTE_ID)).rejects.toThrow(/TRANSCRIPTION_FAILED/);
    expect(notesRepo.markError).not.toHaveBeenCalled();
  });

  it("재시도 가능한 AppError라도 마지막 허용 시도이면 markError를 기록한다", async () => {
    vi.mocked(getStepMetadata).mockReturnValue({ attempt: 3 } as never); // transcribe maxRetries=3
    vi.mocked(notesRepo.findById).mockResolvedValue(
      fakeNote({ completedStages: ["validated"] }) as never
    );
    vi.mocked(transcribeNoteAudio).mockRejectedValue(
      new AppError({
        code: "TRANSCRIPTION_FAILED",
        message: "일시적 오류",
        stage: "transcribing",
        retryable: true,
      })
    );

    await expect(processMeetingWorkflow(NOTE_ID)).rejects.toThrow(/TRANSCRIPTION_FAILED/);
    expect(notesRepo.markError).toHaveBeenCalledTimes(1);
  });

  it("빈 transcript로 인한 TRANSCRIPTION_FAILED(retryable:false)는 첫 시도(attempt:1)에도 즉시 markError를 기록하고 FatalError를 던진다", async () => {
    // 위 "재시도 가능한 AppError는 재시도 여지가 남아있으면..." 테스트와 대조된다 — 그 테스트는
    // 동일한 attempt:1(maxRetries=3보다 훨씬 이전)인데도 retryable:true라 markError 없이 재시도만
    // 유도했다. retryable:false(services/transcribe-audio.ts의 빈 transcript 가드)면 시도 횟수와
    // 무관하게 첫 시도부터 즉시 최종 실패로 기록된다 — handleStepFailure의
    // `!appError.retryable || isFinalAttempt` 분기 중 앞쪽 조건만으로 성립한다.
    //
    // 다만 이 단위 테스트는 transcribeNoteAudio를 통째로 모킹하므로, 실제로 Vercel Workflow SDK가
    // FatalError를 받고 이 스텝을 다시 실행하지 않는지(durable 재실행 자체)는 이 테스트 범위 밖이며
    // 파일 상단 주석대로 로컬/Vercel 배포로만 최종 확인 가능하다. 여기서 검증하는 것은 "빈
    // transcript 오류가 RetryableError가 아니라 FatalError 경로를 타는가"라는, 이 코드 수준에서
    // 확인 가능한 신호다.
    vi.mocked(getStepMetadata).mockReturnValue({ attempt: 1 } as never);
    vi.mocked(transcribeNoteAudio).mockRejectedValue(
      new AppError({
        code: "TRANSCRIPTION_FAILED",
        message: "전사 결과가 비어 있습니다.",
        stage: "transcribing",
        retryable: false,
      })
    );

    await expect(processMeetingWorkflow(NOTE_ID)).rejects.toThrow(/TRANSCRIPTION_FAILED/);

    expect(notesRepo.markError).toHaveBeenCalledTimes(1);
    const [, recordedError] = vi.mocked(notesRepo.markError).mock.calls[0]!;
    expect(recordedError.code).toBe("TRANSCRIPTION_FAILED");
    expect(recordedError.retryable).toBe(false);
    // 이번 워크플로 실행 안에서 전사 함수가 한 번만 호출됐다 — 같은 실행 내에서 스스로 재호출하지
    // 않는다(재시도가 일어난다면 durable 재실행을 통해 processMeetingWorkflow 자체가 다시
    // 호출되는 형태이지, 이 한 번의 실행 안에서 반복 호출되는 구조가 아니다).
    expect(transcribeNoteAudio).toHaveBeenCalledTimes(1);
  });
});
