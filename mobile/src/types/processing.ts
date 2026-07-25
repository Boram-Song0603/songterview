import type { ProcessingStage } from "./note";

/** 목 처리 흐름 시나리오 — 개발자 설정 화면에서 각 상태를 바로 확인할 때 쓴다. */
export type ProcessingScenario =
  | "success"
  | "error-transcribe"
  | "error-notion"
  | "error-network";

export const PROCESSING_STAGE_ORDER: ProcessingStage[] = [
  "uploading",
  "validating",
  "transcribing",
  "structuring",
  "publishing",
  "done",
];

/** 지금 진행 중인 단계에 쓰는 "~하는 중" 문구. */
export const PROCESSING_STAGE_IN_PROGRESS_LABEL: Record<ProcessingStage, string> = {
  uploading: "오디오 업로드 중",
  validating: "업로드 확인 중",
  transcribing: "음성을 텍스트로 변환하는 중",
  structuring: "회의 내용을 정리하는 중",
  publishing: "Notion에 등록하는 중",
  done: "처리 완료",
  error: "오류 발생",
};

/** 끝난 단계에 쓰는 "~완료" 문구. */
export const PROCESSING_STAGE_DONE_LABEL: Record<ProcessingStage, string> = {
  uploading: "오디오 업로드 완료",
  validating: "업로드 확인 완료",
  transcribing: "전사 완료",
  structuring: "내용 정리 완료",
  publishing: "Notion 등록 완료",
  done: "처리 완료",
  error: "오류 발생",
};

/** 실패한 단계에 쓰는 "~실패" 문구. */
export const PROCESSING_STAGE_FAIL_LABEL: Record<ProcessingStage, string> = {
  uploading: "오디오 업로드 실패",
  validating: "업로드 확인 실패",
  transcribing: "전사 실패",
  structuring: "내용 정리 실패",
  publishing: "Notion 등록 실패",
  done: "처리 완료",
  error: "처리 실패",
};

/** 아직 시작하지 않은 단계는 어떤 단계든 동일한 문구를 쓴다. */
export const PROCESSING_STAGE_PENDING_LABEL = "대기 중";

/** 지금 진행 중인 단계 아래에만 보여주는 부연 설명. */
export const PROCESSING_STAGE_DESCRIPTION: Record<ProcessingStage, string> = {
  uploading: "녹음 파일을 서버로 안전하게 전송하고 있어요.",
  validating: "업로드된 파일이 정상적인지 확인하고 있어요.",
  transcribing: "음성을 글자로 옮기고 있어요. 녹음이 길수록 시간이 더 걸려요.",
  structuring: "전사된 내용에서 요약과 핵심 포인트를 뽑아내고 있어요.",
  publishing: "정리된 회의록을 Notion 페이지로 만들고 있어요.",
  done: "회의록이 준비됐어요.",
  error: "처리 중 문제가 발생했어요.",
};
