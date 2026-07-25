/**
 * 모바일에서 안전하게 다룰 녹음 업로드 파일 크기 상한. backend가 현재 whisper-1 전사 모델을
 * 쓰는 한 요청 한 번의 실질 처리 한도를 고려해 24 MiB로 제한한다(요구사항 5번).
 *
 * **`backend/.env.local`의 `R2_MAX_UPLOAD_BYTES`와는 다른 값이다.** 그 값은 R2 저장소 자체가
 * 받아들일 수 있는 업로드 상한(현재 200MiB)이고, 이 상수는 장시간 녹음 분할 전사를 아직
 * 구현하지 않은 이번 단계에서 모바일이 스스로 더 낮게 거는 안전 제한이다. 두 값은 절대 같은
 * 곳에서 재사용하지 않는다.
 */
export const MAX_RECORDING_UPLOAD_BYTES = 24 * 1024 * 1024;

export function exceedsUploadSizeLimit(sizeBytes: number): boolean {
  return sizeBytes > MAX_RECORDING_UPLOAD_BYTES;
}
