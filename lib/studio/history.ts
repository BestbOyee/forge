import type { StudioDocument } from "./design";

export const STUDIO_HISTORY_LIMIT = 50;

export interface StudioHistory {
  past: StudioDocument[];
  present: StudioDocument;
  future: StudioDocument[];
}

export function createStudioHistory(present: StudioDocument): StudioHistory {
  return { past: [], present, future: [] };
}

function sameDocument(a: StudioDocument, b: StudioDocument): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Commit a new document as one undoable step. */
export function commitStudioDocument(history: StudioHistory, next: StudioDocument): StudioHistory {
  if (sameDocument(history.present, next)) return history;
  return {
    past: [...history.past, history.present].slice(-STUDIO_HISTORY_LIMIT),
    present: next,
    future: [],
  };
}

/** Replace the live document (for drag or typing) without adding a history step yet. */
export function replaceStudioDocument(
  history: StudioHistory,
  next: StudioDocument,
): StudioHistory {
  if (sameDocument(history.present, next)) return history;
  return { ...history, present: next };
}

/**
 * Turn a live interaction into one undoable step. The caller passes the
 * document captured when the drag or field edit started.
 */
export function commitStudioSnapshot(
  history: StudioHistory,
  start: StudioDocument,
): StudioHistory {
  if (sameDocument(start, history.present)) return history;
  return {
    past: [...history.past, start].slice(-STUDIO_HISTORY_LIMIT),
    present: history.present,
    future: [],
  };
}

export function undoStudioHistory(history: StudioHistory): StudioHistory {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future].slice(0, STUDIO_HISTORY_LIMIT),
  };
}

export function redoStudioHistory(history: StudioHistory): StudioHistory {
  if (history.future.length === 0) return history;
  const next = history.future[0];
  return {
    past: [...history.past, history.present].slice(-STUDIO_HISTORY_LIMIT),
    present: next,
    future: history.future.slice(1),
  };
}

export function canUndoStudioHistory(history: StudioHistory): boolean {
  return history.past.length > 0;
}

export function canRedoStudioHistory(history: StudioHistory): boolean {
  return history.future.length > 0;
}
