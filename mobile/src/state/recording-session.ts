/**
 * "지금 녹음 화면(app/record/active.tsx)이 떠 있고, 아직 정지 전인가"만 나타내는 아주 얇은
 * 전역 신호. AudioRecorder 인스턴스나 noteId/파일 URI 같은 실제 세션 데이터는 절대 담지 않는다
 * (요구사항 — 새 AudioRecorder singleton이나 새 저장소를 만들지 말 것). 오직 "지금 새 빠른 녹음
 * 요청이 기존 화면을 건드려도 되는가"를 gateway route가 판단하는 용도로만 쓴다.
 *
 * 마운트~정지 사이(요구사항 7번의 preparing/starting/recording/paused/stopping에 해당하는
 * 구간) 동안 active로 표시한다. 정지가 완료되어 "reviewing"(업로드 대기) 단계로 넘어가면 더
 * 이상 "진행 중인 녹음"이 아니므로 즉시 해제한다.
 */
let recordingSessionActive = false;

export function markRecordingSessionActive(): void {
  recordingSessionActive = true;
}

export function markRecordingSessionEnded(): void {
  recordingSessionActive = false;
}

export function isRecordingSessionActive(): boolean {
  return recordingSessionActive;
}
