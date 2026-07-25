import { apiPost } from "./api-client";
import { parseProcessResponse, type ProcessResult } from "./pipeline-schemas";
import { wrapApiError } from "./recording-flow-error";

export type StartProcessingInput = {
  noteId: string;
  audioPathname: string;
  /** 녹음 시작 시각 ISO 8601 문자열. */
  recordedAt: string;
  /** 실제 녹음 시간(초), 양의 정수. */
  durationSeconds: number;
};

/** `POST /api/process`를 호출한다. 200(완료/기존 노트) 또는 202(방금 큐에 들어감) 둘 다
 * `ProcessResult`로 통일해서 반환한다 — 상태 코드 자체는 호출부가 신경 쓰지 않아도 된다. */
export async function startProcessing(input: StartProcessingInput): Promise<ProcessResult> {
  try {
    return await apiPost(
      "/api/process",
      {
        noteId: input.noteId,
        audioPathname: input.audioPathname,
        recordedAt: input.recordedAt,
        durationSeconds: Math.max(1, Math.round(input.durationSeconds)),
      },
      (json) => parseProcessResponse(json)
    );
  } catch (err) {
    throw wrapApiError("process", err);
  }
}

/**
 * `POST /api/notes/:id/retry` — error 상태인 노트만 재시도할 수 있다. backend가
 * `completedStages`를 기준으로 이미 끝난 단계는 반복하지 않고 실패한 단계부터 이어서
 * 재처리한다(`backend/app/api/notes/[id]/retry/route.ts`). 응답 형태는 `/api/process`와
 * 동일하게 `ProcessResult`로 통일된다.
 */
export async function retryProcessing(noteId: string): Promise<ProcessResult> {
  try {
    return await apiPost(`/api/notes/${encodeURIComponent(noteId)}/retry`, undefined, (json) =>
      parseProcessResponse(json)
    );
  } catch (err) {
    throw wrapApiError("process", err);
  }
}
