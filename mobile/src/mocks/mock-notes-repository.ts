import type { NotesRepository } from "../services/notes-repository";
import type { NoteDetail, NoteSummary } from "../types/note";
import { MOCK_NOTES, findMockNoteById, removeMockNote } from "./mock-notes-data";

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toSummary(note: NoteDetail): NoteSummary {
  const { id, title, recordedAt, contentType, durationSeconds, status } = note;
  return { id, title, recordedAt, contentType, durationSeconds, status };
}

class MockNotesRepository implements NotesRepository {
  async list(): Promise<NoteSummary[]> {
    await delay(500);
    return [...MOCK_NOTES]
      .sort((a, b) => (a.recordedAt < b.recordedAt ? 1 : -1))
      .map(toSummary);
  }

  async get(id: string): Promise<NoteDetail | null> {
    await delay(400);
    return findMockNoteById(id) ?? null;
  }

  async remove(id: string): Promise<void> {
    await delay(300);
    removeMockNote(id);
  }
}

export const mockNotesRepository: NotesRepository = new MockNotesRepository();
