import type { NoteDetail, NoteSummary } from "../types/note";

/**
 * mockNotesRepository(mocks/)와 apiNotesRepository(api-notes-repository.ts, 실제
 * GET /api/notes·GET /api/notes/:id 호출) 두 구현체가 이 인터페이스를 따른다. 화면 코드는
 * NotesRepository 타입에만 의존하고, 실제로 어느 구현체를 쓸지는 active-notes-repository.ts가
 * dev-auth-store의 데이터 소스 선택(mode)에 따라 결정한다.
 */
export interface NotesRepository {
  list(): Promise<NoteSummary[]>;
  get(id: string): Promise<NoteDetail | null>;
  /** done/error 상태의 노트를 삭제한다. 처리 중인 노트에 대한 차단은 화면/backend가 담당한다. */
  remove(id: string): Promise<void>;
}
