import { describe, expect, it } from "vitest";
import {
  ERROR_STAGE_TO_RESUME_STAGE,
  IN_PROGRESS_STATUSES,
  NOTE_STATUSES,
  PROCESSING_STAGES,
  STAGE_TO_NEXT_STATUS,
  type ErrorStage,
} from "../../lib/processing-status";

describe("NoteStatus / ProcessingStage 테이블", () => {
  it("defines the 8 statuses requested for Version 0.1", () => {
    expect(NOTE_STATUSES).toEqual([
      "uploaded",
      "queued",
      "validating",
      "transcribing",
      "summarizing",
      "publishing",
      "done",
      "error",
    ]);
  });

  it("in-progress statuses exclude terminal states (done/error/uploaded)", () => {
    expect(IN_PROGRESS_STATUSES).not.toContain("uploaded");
    expect(IN_PROGRESS_STATUSES).not.toContain("done");
    expect(IN_PROGRESS_STATUSES).not.toContain("error");
    expect(IN_PROGRESS_STATUSES).toEqual([
      "queued",
      "validating",
      "transcribing",
      "summarizing",
      "publishing",
    ]);
  });

  it("STAGE_TO_NEXT_STATUS covers every ProcessingStage exactly once", () => {
    expect(Object.keys(STAGE_TO_NEXT_STATUS).sort()).toEqual([...PROCESSING_STAGES].sort());
  });
});

describe("재시도 시작 단계 계산 (ERROR_STAGE_TO_RESUME_STAGE)", () => {
  it("resumes from the beginning if the error happened during validation", () => {
    expect(ERROR_STAGE_TO_RESUME_STAGE.validating).toBe("start");
  });

  it("skips validation if the error happened during transcription (already validated)", () => {
    expect(ERROR_STAGE_TO_RESUME_STAGE.transcribing).toBe("validated");
  });

  it("skips transcription if the error happened during summarizing (already transcribed)", () => {
    expect(ERROR_STAGE_TO_RESUME_STAGE.summarizing).toBe("transcribed");
  });

  it("skips summarizing if the error happened during publishing (already structured)", () => {
    expect(ERROR_STAGE_TO_RESUME_STAGE.publishing).toBe("structured");
  });

  it("has a resume rule for every ErrorStage", () => {
    const stages: ErrorStage[] = ["validating", "transcribing", "summarizing", "publishing"];
    for (const stage of stages) {
      expect(ERROR_STAGE_TO_RESUME_STAGE[stage]).toBeDefined();
    }
  });
});
