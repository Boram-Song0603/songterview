import { apiNotesRepository } from "./api-notes-repository";
import { mockNotesRepository } from "../mocks/mock-notes-repository";
import type { NotesRepository } from "./notes-repository";
import { getDevAuthState, useDevAuthState } from "../state/dev-auth-store";

/** 기본 데이터 소스는 항상 Mock — dev-auth-store의 mode가 "production"일 때만 실제 API를 쓴다. */
export function getActiveNotesRepository(): NotesRepository {
  return getDevAuthState().mode === "production" ? apiNotesRepository : mockNotesRepository;
}

/** 데이터 소스 전환 시 화면이 다시 렌더링되도록 dev-auth-store를 구독하는 훅. */
export function useActiveNotesRepository(): NotesRepository {
  useDevAuthState();
  return getActiveNotesRepository();
}
