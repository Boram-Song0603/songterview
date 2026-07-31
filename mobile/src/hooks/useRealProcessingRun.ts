import { useCallback, useEffect, useRef, useState } from "react";
import { deleteRecordingFile, getRecordingFileInfo } from "../services/recording-file";
import { exceedsUploadSizeLimit } from "../config/limits";
import { mapApiNoteToDetail } from "../services/note-mapping";
import { retryProcessing, startProcessing } from "../services/process-service";
import { RecordingFlowError } from "../services/recording-flow-error";
import { uploadRecording } from "../services/upload-service";
import type { NoteDetail, ProcessingError, ProcessingStage } from "../types/note";
import { PROCESSING_STAGE_ORDER } from "../types/processing";
import { useProcessingPoll } from "./useProcessingPoll";

export type RealProcessingRunInput = {
  noteId: string;
  /** 정지 직후 얻은 로컬 파일 URI. 없으면 즉시 "녹음 파일 없음" 오류로 처리한다. */
  fileUri: string | null;
  /** 녹음 시작 시각 ISO 8601 문자열. */
  recordedAt: string;
  /** 실제 녹음 시간(초). */
  durationSeconds: number;
};

export type RealProcessingRunState = {
  stage: ProcessingStage;
  error: ProcessingError | null;
  isOffline: boolean;
  /** 서버 상태 조회(GET /api/notes/:id)가 일시적으로 안 되고 있다는 뜻일 뿐, 서버 처리 자체가
   * 실패했다는 뜻이 아니다. stage는 마지막으로 확인된 값을 그대로 유지하고, 이 값만 true가 된다
   * (useProcessingPoll.ts의 "connection-error"에 대응). */
  connectionIssue: boolean;
  /** 실제로 지나온 단계만 담는다 — backend 공개 API가 completedStages를 반환하지 않으므로,
   * status의 진행 순서(PROCESSING_STAGE_ORDER)에서만 파생한다(임의로 완료 처리하지 않음). */
  completedStages: ProcessingStage[];
  /** 완료됐을 때 실제 회의록 상세. 상세 화면 이동에 쓴다. */
  note: NoteDetail | null;
};

/** 현재 상태 이전의 단계들을 실제로 지나온 것으로 표시한다 — 그 이상은 지어내지 않는다. */
function completedStagesBefore(stage: ProcessingStage): ProcessingStage[] {
  const idx = PROCESSING_STAGE_ORDER.indexOf(stage);
  return idx <= 0 ? [] : PROCESSING_STAGE_ORDER.slice(0, idx);
}

function toProcessingError(err: RecordingFlowError): ProcessingError {
  return { code: err.stage.toUpperCase(), message: err.message, retryable: err.retryable };
}

/**
 * 실제 마이크 녹음 결과를 업로드하고 처리를 시작·폴링하는 훅. `useMockProcessingRun`과 비슷하게
 * `{ state, retry }`를 반환하되, 화면의 "다시 확인" 버튼을 위한 `checkNow`도 함께 반환한다.
 *
 * 단계: 파일 확인 -> 업로드(presign+PUT) -> 처리 시작(POST /api/process) -> 폴링
 * (GET /api/notes/:id). 처리 시작 요청이 성공적으로 서버에 받아들여진 뒤에만 로컬 파일을
 * 지운다(요구사항 4번) — 그 전에 실패하면 파일을 그대로 남겨 재시도할 수 있게 한다.
 *
 * 폴링(useProcessingPoll)이 "서버 상태 조회 자체가 안 되는 상태"(connection-error)를 보고하면
 * `state.stage`는 마지막으로 확인된 값을 그대로 유지하고 `state.connectionIssue`만 켠다 — 단순
 * 조회 실패를 실제 처리 실패(stage:"error")로 승격시키지 않는다. 서버가 실제로 note.status:
 * "error"를 반환했을 때만(poll.kind === "note-error") stage를 "error"로 바꾼다.
 */
export function useRealProcessingRun(input: RealProcessingRunInput) {
  const { noteId, fileUri, recordedAt, durationSeconds } = input;

  const [state, setState] = useState<RealProcessingRunState>({
    stage: "uploading",
    error: null,
    isOffline: false,
    connectionIssue: false,
    completedStages: [],
    note: null,
  });
  const [pollingNoteId, setPollingNoteId] = useState<string | null>(null);
  const runIdRef = useRef(0);

  const { state: poll, pollNow } = useProcessingPoll(pollingNoteId);

  const failWith = useCallback((err: unknown, fallbackStage: "upload" | "process") => {
    const flowError =
      err instanceof RecordingFlowError ? err : new RecordingFlowError(fallbackStage, "알 수 없는 오류가 발생했어요.");
    setState((prev) => ({
      ...prev,
      stage: "error",
      isOffline: false,
      connectionIssue: false,
      error: toProcessingError(flowError),
    }));
  }, []);

  const runUploadAndProcess = useCallback(async () => {
    runIdRef.current += 1;
    const myRunId = runIdRef.current;

    setPollingNoteId(null);
    setState({
      stage: "uploading",
      error: null,
      isOffline: false,
      connectionIssue: false,
      completedStages: [],
      note: null,
    });

    if (!fileUri) {
      failWith(new RecordingFlowError("file", "녹음 파일을 찾을 수 없어요.", false), "upload");
      return;
    }

    const info = getRecordingFileInfo(fileUri);
    if (!info.exists) {
      failWith(new RecordingFlowError("file", "녹음 파일을 찾을 수 없어요.", false), "upload");
      return;
    }
    if (exceedsUploadSizeLimit(info.sizeBytes)) {
      failWith(
        new RecordingFlowError(
          "file",
          "현재는 긴 녹음 파일을 처리할 수 없습니다. 녹음을 나누어 진행해주세요.",
          false
        ),
        "upload"
      );
      return;
    }

    let uploaded;
    try {
      uploaded = await uploadRecording({ noteId, fileUri, sizeBytes: info.sizeBytes });
    } catch (err) {
      if (myRunId !== runIdRef.current) return;
      failWith(err, "upload");
      return;
    }

    if (myRunId !== runIdRef.current) return;
    setState((prev) => ({ ...prev, stage: "validating", completedStages: ["uploading"] }));

    let result;
    try {
      result = await startProcessing({
        noteId,
        audioPathname: uploaded.audioPathname,
        recordedAt,
        durationSeconds,
      });
    } catch (err) {
      if (myRunId !== runIdRef.current) return;
      failWith(err, "process");
      return;
    }

    if (myRunId !== runIdRef.current) return;

    // 처리 시작 요청이 서버에 성공적으로 받아들여졌다 — 이제 로컬 파일을 지운다(요구사항 4번).
    deleteRecordingFile(fileUri);

    if (result.kind === "accepted") {
      setPollingNoteId(result.noteId);
      return;
    }

    const note = mapApiNoteToDetail(result.note);
    if (note.status === "error") {
      setState((prev) => ({ ...prev, stage: "error", connectionIssue: false, note, error: note.error }));
      return;
    }
    if (note.status === "done") {
      setState((prev) => ({
        ...prev,
        stage: "done",
        connectionIssue: false,
        completedStages: PROCESSING_STAGE_ORDER,
        note,
      }));
      return;
    }
    // done/error가 아니면(드묾 — 이미 존재하던 노트를 그대로 반환한 경우) 폴링으로 이어간다.
    setPollingNoteId(note.id);
  }, [noteId, fileUri, recordedAt, durationSeconds, failWith]);

  useEffect(() => {
    // setState를 effect 안에서 동기적으로 호출하지 않도록(react-hooks/set-state-in-effect) 다음
    // 태스크로 한 틱 미룬다(이 코드베이스의 기존 관용구 — app/upload/[noteId].tsx 등 참고).
    const timer = setTimeout(() => {
      runUploadAndProcess();
    }, 0);
    return () => clearTimeout(timer);
  }, [runUploadAndProcess]);

  // 폴링 결과를 화면 상태에 반영한다.
  useEffect(() => {
    if (!pollingNoteId) return;
    const timer = setTimeout(() => {
      if (poll.kind === "polling") {
        const note = poll.note;
        if (!note) return;
        setState((prev) => ({
          ...prev,
          stage: note.status,
          connectionIssue: false,
          completedStages: completedStagesBefore(note.status),
          note,
        }));
        return;
      }
      if (poll.kind === "connection-error") {
        // 서버 상태 조회만 일시적으로 안 되는 상태 — stage/completedStages는 마지막으로 확인된
        // 값을 그대로 두고 connectionIssue만 켠다. 실제 처리 실패로 바꾸지 않는다.
        setState((prev) => ({ ...prev, connectionIssue: true, note: poll.note ?? prev.note }));
        return;
      }
      if (poll.kind === "done") {
        setState((prev) => ({
          ...prev,
          stage: "done",
          connectionIssue: false,
          completedStages: PROCESSING_STAGE_ORDER,
          note: poll.note,
        }));
        return;
      }
      if (poll.kind === "note-error") {
        setState((prev) => ({ ...prev, stage: "error", connectionIssue: false, note: poll.note, error: poll.note.error }));
        return;
      }
      if (poll.kind === "timeout") {
        setState((prev) => ({
          ...prev,
          stage: "error",
          connectionIssue: false,
          error: {
            code: "PROCESSING_TIMEOUT",
            message: "처리 시간이 너무 오래 걸리고 있어요. 나중에 다시 확인해주세요.",
            retryable: true,
          },
        }));
        return;
      }
      if (poll.kind === "failed") {
        setState((prev) => ({ ...prev, stage: "error", connectionIssue: false, error: toProcessingError(poll.error) }));
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [poll, pollingNoteId]);

  /** 화면의 "다시 확인" 버튼 전용 — `GET /api/notes/:id` 조회만 즉시 한 번 더 트리거한다.
   * `/api/process`나 `/retry`는 절대 호출하지 않는다(connection-error는 재처리 대상이 아니다). */
  const checkNow = useCallback(() => {
    pollNow();
  }, [pollNow]);

  /** 실패 지점에 따라 다르게 재시도한다 — 업로드/처리 시작 실패면 처음부터, 이미 서버에 노트가
   * 생성된 뒤 처리 자체가 실패(note-error/timeout)했다면 `POST /api/notes/:id/retry`로 이어서
   * 재처리한다(오디오를 다시 올리지 않는다 — 이미 R2에 있다). */
  const retry = useCallback(async () => {
    const existingNote = state.note;
    if (!existingNote) {
      await runUploadAndProcess();
      return;
    }

    runIdRef.current += 1;
    const myRunId = runIdRef.current;
    setState((prev) => ({ ...prev, error: null }));

    try {
      const result = await retryProcessing(existingNote.id);
      if (myRunId !== runIdRef.current) return;
      if (result.kind === "accepted") {
        setPollingNoteId(result.noteId);
        return;
      }
      const note = mapApiNoteToDetail(result.note);
      if (note.status === "done") {
        setState((prev) => ({
          ...prev,
          stage: "done",
          connectionIssue: false,
          completedStages: PROCESSING_STAGE_ORDER,
          note,
        }));
        return;
      }
      if (note.status === "error") {
        setState((prev) => ({ ...prev, stage: "error", connectionIssue: false, note, error: note.error }));
        return;
      }
      setPollingNoteId(note.id);
    } catch (err) {
      if (myRunId !== runIdRef.current) return;
      failWith(err, "process");
    }
  }, [state.note, runUploadAndProcess, failWith]);

  return { state, retry, checkNow };
}
