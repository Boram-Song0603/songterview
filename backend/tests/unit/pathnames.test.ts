import { describe, expect, it } from "vitest";
import {
  buildAudioPathname,
  buildTranscriptPathname,
  extensionFromAudioPathname,
  extensionFromFileName,
  isValidAudioPathname,
} from "../../lib/pathnames";

const NOTE_ID = "0d3f1a2b-4c5d-4e6f-8a9b-1234567890ab";
const OTHER_ID = "ffffffff-ffff-ffff-ffff-ffffffffffff";

describe("buildAudioPathname / buildTranscriptPathname", () => {
  it("builds the standard audio pathname", () => {
    expect(buildAudioPathname(NOTE_ID, "m4a")).toBe(`audio/${NOTE_ID}/original.m4a`);
  });

  it("builds the standard transcript pathname", () => {
    expect(buildTranscriptPathname(NOTE_ID)).toBe(`transcripts/${NOTE_ID}/full.txt`);
  });
});

describe("extensionFromFileName", () => {
  it("extracts a supported extension", () => {
    expect(extensionFromFileName("recording.m4a")).toBe("m4a");
    expect(extensionFromFileName("recording.MP3")).toBe("mp3");
  });

  it("returns null for unsupported or missing extensions", () => {
    expect(extensionFromFileName("recording.aac")).toBeNull();
    expect(extensionFromFileName("recording")).toBeNull();
  });
});

describe("isValidAudioPathname — noteId와 pathname 연관성 검증", () => {
  it("accepts the exact server-derived pathname for the given noteId", () => {
    expect(isValidAudioPathname(NOTE_ID, buildAudioPathname(NOTE_ID, "m4a"))).toBe(true);
  });

  it("rejects a pathname belonging to a different noteId", () => {
    expect(isValidAudioPathname(NOTE_ID, buildAudioPathname(OTHER_ID, "m4a"))).toBe(false);
  });

  it("rejects arbitrary or path-traversal-like pathnames", () => {
    expect(isValidAudioPathname(NOTE_ID, `audio/${NOTE_ID}/../../etc/passwd`)).toBe(false);
    expect(isValidAudioPathname(NOTE_ID, "https://evil.example.com/audio.m4a")).toBe(false);
    expect(isValidAudioPathname(NOTE_ID, `transcripts/${NOTE_ID}/full.txt`)).toBe(false);
  });

  it("rejects an unsupported extension even with a matching noteId", () => {
    expect(isValidAudioPathname(NOTE_ID, `audio/${NOTE_ID}/original.exe`)).toBe(false);
  });
});

describe("extensionFromAudioPathname", () => {
  it("returns the extension for a valid pathname", () => {
    expect(extensionFromAudioPathname(buildAudioPathname(NOTE_ID, "wav"))).toBe("wav");
  });

  it("returns null for an invalid pathname", () => {
    expect(extensionFromAudioPathname("not-a-valid-pathname")).toBeNull();
  });
});
