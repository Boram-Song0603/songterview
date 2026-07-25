import { File } from "expo-file-system";

export type RecordingFileInfo = {
  exists: boolean;
  sizeBytes: number;
};

/** 업로드 전 파일 존재 여부와 실제 크기를 확인한다(요구사항 4번). */
export function getRecordingFileInfo(fileUri: string): RecordingFileInfo {
  const file = new File(fileUri);
  return { exists: file.exists, sizeBytes: file.exists ? file.size : 0 };
}

/**
 * 로컬 녹음 파일을 삭제한다. 처리 시작까지 성공한 뒤 또는 사용자가 취소/다시 녹음을 선택했을
 * 때만 호출해야 한다 — 업로드가 완료되기 전에는 호출하지 않는다(요구사항 4번). 삭제 실패로
 * 앱이 죽지 않도록 예외를 조용히 삼킨다.
 */
export function deleteRecordingFile(fileUri: string | null): void {
  if (!fileUri) return;
  try {
    const file = new File(fileUri);
    if (file.exists) file.delete();
  } catch {
    // 캐시/파일 정리 실패는 사용자에게 보여줄 만한 오류가 아니다 — 무시한다.
  }
}
