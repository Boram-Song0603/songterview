import { FatalError, RetryableError, getStepMetadata } from "workflow";
import { toAppError } from "../lib/errors";
import * as notesRepo from "../repositories/notes-repository";
import { publishNoteToNotion } from "../services/publish-notion";
import { structureNoteTranscript } from "../services/structure-notes";
import { transcribeNoteAudio } from "../services/transcribe-audio";
import { validateNoteAudio } from "../services/validate-audio";

/**
 * 단계 함수(validate/transcribe/structure/publish)와 동일한 실패 처리 정책을 공유한다.
 * - AppError.retryable이 false거나 이번이 마지막 허용 시도이면: 최종 실패로 Neon에 기록하고
 *   FatalError를 던져 이 스텝을 즉시 중단시킨다(더 이상 재시도하지 않음).
 * - 그 외(일시적 오류이고 재시도 여지가 남음): Neon 상태는 건드리지 않고(재시도 중 status가
 *   'error'로 잠깐 깜빡이는 것을 피하기 위함) RetryableError만 던져 SDK가 자동 재시도하게 한다.
 *
 * "use step" 함수가 아니라 일반 함수다 — 이미 스텝 실행 컨텍스트 안에서 호출되므로
 * getStepMetadata()/DB 접근이 그대로 가능하다.
 */
async function handleStepFailure(noteId: string, err: unknown, maxRetries: number): Promise<never> {
  const appError = toAppError(err, "INTERNAL_ERROR");
  const { attempt } = getStepMetadata();
  const isFinalAttempt = attempt >= maxRetries;

  if (!appError.retryable || isFinalAttempt) {
    await notesRepo.markError(noteId, appError);
    throw new FatalError(`${appError.code}: ${appError.message}`);
  }
  throw new RetryableError(`${appError.code}: ${appError.message}`);
}

async function runValidateStep(noteId: string): Promise<void> {
  "use step";
  const note = await notesRepo.findById(noteId);
  if (!note) throw new FatalError(`NOTE_NOT_FOUND: 노트를 찾을 수 없습니다 (${noteId})`);
  if ((note.completedStages ?? []).includes("validated")) return;

  try {
    await notesRepo.update(noteId, { status: "validating" });
    await validateNoteAudio(note);
    await notesRepo.appendCompletedStage(noteId, "validated");
  } catch (err) {
    await handleStepFailure(noteId, err, runValidateStep.maxRetries);
  }
}
runValidateStep.maxRetries = 2;

async function runTranscribeStep(noteId: string): Promise<void> {
  "use step";
  const note = await notesRepo.findById(noteId);
  if (!note) throw new FatalError(`NOTE_NOT_FOUND: 노트를 찾을 수 없습니다 (${noteId})`);
  if ((note.completedStages ?? []).includes("transcribed")) return;

  try {
    await notesRepo.update(noteId, { status: "transcribing" });
    await transcribeNoteAudio(note);
    await notesRepo.appendCompletedStage(noteId, "transcribed");
  } catch (err) {
    await handleStepFailure(noteId, err, runTranscribeStep.maxRetries);
  }
}
runTranscribeStep.maxRetries = 3;

async function runStructureStep(noteId: string): Promise<void> {
  "use step";
  const note = await notesRepo.findById(noteId);
  if (!note) throw new FatalError(`NOTE_NOT_FOUND: 노트를 찾을 수 없습니다 (${noteId})`);
  if ((note.completedStages ?? []).includes("structured")) return;

  try {
    await notesRepo.update(noteId, { status: "summarizing" });
    await structureNoteTranscript(note);
    await notesRepo.appendCompletedStage(noteId, "structured");
  } catch (err) {
    await handleStepFailure(noteId, err, runStructureStep.maxRetries);
  }
}
runStructureStep.maxRetries = 3;

async function runPublishStep(noteId: string): Promise<void> {
  "use step";
  const note = await notesRepo.findById(noteId);
  if (!note) throw new FatalError(`NOTE_NOT_FOUND: 노트를 찾을 수 없습니다 (${noteId})`);
  if ((note.completedStages ?? []).includes("published")) return;

  try {
    await notesRepo.update(noteId, { status: "publishing" });
    // publishNoteToNotion 자체가 note.notionPageId가 이미 있으면 재게시하지 않는다
    // (services/publish-notion.ts) — 이 스텝이 재시도돼도 Notion 페이지가 중복 생성되지 않는다.
    await publishNoteToNotion(note);
    await notesRepo.appendCompletedStage(noteId, "published");
  } catch (err) {
    await handleStepFailure(noteId, err, runPublishStep.maxRetries);
  }
}
runPublishStep.maxRetries = 3;

async function runMarkDoneStep(noteId: string): Promise<void> {
  "use step";
  const note = await notesRepo.findById(noteId);
  if (!note) throw new FatalError(`NOTE_NOT_FOUND: 노트를 찾을 수 없습니다 (${noteId})`);
  if (note.status === "done") return;

  try {
    await notesRepo.markDone(noteId);
  } catch (err) {
    await handleStepFailure(noteId, err, runMarkDoneStep.maxRetries);
  }
}
runMarkDoneStep.maxRetries = 3;

/**
 * 회의 노트 하나를 validate -> transcribe -> structure -> publish -> done까지 처리한다.
 * 각 스텝은 시작할 때 notes.completed_stages를 다시 읽어 이미 끝난 단계면 자기 몸을 건너뛰므로,
 * 이 워크플로를 실패한 노트에 대해 처음부터 다시 start()해도(재시도) 완료된 단계를 반복하지
 * 않는다 — Workflow SDK에는 "특정 단계부터 재개"하는 내장 기능이 없어 이 패턴으로 구현한다
 * (docs/DECISIONS.md 4번).
 *
 * 워크플로 함수 자체는 샌드박스 VM에서 실행되며 DB/외부 API 접근이 불가능하다 — 모든 실제 작업은
 * "use step" 함수 안에서만 수행한다.
 */
export async function processMeetingWorkflow(noteId: string): Promise<void> {
  "use workflow";
  await runValidateStep(noteId);
  await runTranscribeStep(noteId);
  await runStructureStep(noteId);
  await runPublishStep(noteId);
  await runMarkDoneStep(noteId);
}
