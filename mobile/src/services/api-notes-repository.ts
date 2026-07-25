import type { NotesRepository } from "./notes-repository";
import { apiGet, ApiClientError } from "./api-client";
import { apiNotesListResponseSchema, apiPublicNoteSchema, mapApiNoteToDetail, mapApiNoteToSummary } from "./note-mapping";
import type { NoteDetail, NoteSummary } from "../types/note";

const NOTES_LIST_LIMIT = 20;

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
}

export const apiNotesRepository: NotesRepository = new ApiNotesRepository();
