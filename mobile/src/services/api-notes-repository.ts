import type { NotesRepository } from "./notes-repository";
import { apiDelete, apiGet, ApiClientError } from "./api-client";
import { apiNotesListResponseSchema, apiPublicNoteSchema, mapApiNoteToDetail, mapApiNoteToSummary } from "./note-mapping";
import type { NoteDetail, NoteSummary } from "../types/note";

const NOTES_LIST_LIMIT = 20;

/** `DELETE /api/notes/:id` — done/error 상태의 노트만 삭제할 수 있다(backend가 그 외 상태는
 * 409로 거부한다). 반복 호출해도 두 번째부터는 404(ApiClientError NOT_FOUND)만 던진다. */
export async function deleteNote(id: string): Promise<void> {
  await apiDelete(`/api/notes/${encodeURIComponent(id)}`);
}

class ApiNotesRepository implements NotesRepository {
  async list(): Promise<NoteSummary[]> {
    const result = await apiGet(`/api/notes?limit=${NOTES_LIST_LIMIT}`, (json) =>
      apiNotesListResponseSchema.parse(json)
    );
    return result.notes.map(mapApiNoteToSummary);
  }

  async get(id: string): Promise<NoteDetail | null> {
    try {
      const note = await apiGet(`/api/notes/${encodeURIComponent(id)}`, (json) => apiPublicNoteSchema.parse(json));
      return mapApiNoteToDetail(note);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "NOT_FOUND") {
        return null;
      }
      throw err;
    }
  }

  async remove(id: string): Promise<void> {
    await deleteNote(id);
  }
}

export const apiNotesRepository: NotesRepository = new ApiNotesRepository();
