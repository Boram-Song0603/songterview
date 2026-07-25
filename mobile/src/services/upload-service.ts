import { File, UploadType } from "expo-file-system";
import { apiPost } from "./api-client";
import { presignResponseSchema } from "./pipeline-schemas";
import { RecordingFlowError, wrapApiError } from "./recording-flow-error";

const AUDIO_CONTENT_TYPE = "audio/mp4";

export type UploadRecordingInput = {
  noteId: string;
  fileUri: string;
  sizeBytes: number;
};

export type UploadRecordingResult = {
  audioPathname: string;
};

/**
 * presigned URL을 발급받아(`POST /api/uploads/presign`) 파일을 바이너리 그대로 PUT 업로드한다.
 * base64 변환이나 multipart/form-data는 쓰지 않는다(요구사항 6번) — `expo-file-system`의
 * `File.upload()`가 파일 URI를 직접 요청 바디로 스트리밍한다. presigned URL·토큰·Authorization
 * 헤더는 어디에도 로그로 남기지 않는다.
 */
export async function uploadRecording(input: UploadRecordingInput): Promise<UploadRecordingResult> {
  let presign;
  try {
    presign = await apiPost(
      "/api/uploads/presign",
      {
        noteId: input.noteId,
        fileName: `${input.noteId}.m4a`,
        contentType: AUDIO_CONTENT_TYPE,
        sizeBytes: input.sizeBytes,
      },
      (json) => presignResponseSchema.parse(json)
    );
  } catch (err) {
    throw wrapApiError("presign", err);
  }

  const file = new File(input.fileUri);
  let result;
  try {
    result = await file.upload(presign.uploadUrl, {
      httpMethod: "PUT",
      uploadType: UploadType.BINARY_CONTENT,
      mimeType: AUDIO_CONTENT_TYPE,
      headers: { "Content-Type": AUDIO_CONTENT_TYPE },
    });
  } catch {
    throw new RecordingFlowError("upload", "서버에 연결할 수 없습니다.", true);
  }

  if (result.status < 200 || result.status >= 300) {
    throw new RecordingFlowError("upload", "오디오 업로드에 실패했어요.", true);
  }

  return { audioPathname: presign.audioPathname };
}
