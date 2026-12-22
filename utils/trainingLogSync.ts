import type { Workout } from '../types/workout';

/** What this phone knows: its logs, plus changes the account hasn't got yet. */
export interface LocalLogState {
  logs: Workout[];
  /** Ids added or edited here and not saved to the account yet. */
  dirty: string[];
  /** Ids deleted here and not deleted from the account yet. */
  deleted: string[];
}

export const EMPTY_LOG_STATE: LocalLogState = { logs: [], dirty: [], deleted: [] };

export function newestFirst(logs: Workout[]): Workout[] {
  return [...logs].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

/**
 * Combine the account's logs with this phone's. The account wins, except for
 * changes made here that haven't been saved yet: those are never lost.
 */
export function mergeLogs(local: LocalLogState, remote: Workout[]): Workout[] {
  const dirty = new Set(local.dirty);
  const deleted = new Set(local.deleted);
  const merged = new Map<string, Workout>();
  for (const log of remote) {
    if (!deleted.has(log.id)) merged.set(log.id, log);
  }
  for (const log of local.logs) {
    if (dirty.has(log.id)) merged.set(log.id, log);
  }
  return newestFirst(Array.from(merged.values()));
}

export function withSaved(state: LocalLogState, changed: Workout[]): LocalLogState {
  const ids = new Set(changed.map((log) => log.id));
  return {
    logs: newestFirst([...changed, ...state.logs.filter((log) => !ids.has(log.id))]),
    dirty: Array.from(new Set([...state.dirty, ...ids])),
    deleted: state.deleted.filter((id) => !ids.has(id)),
  };
}

export function withDeleted(state: LocalLogState, id: string): LocalLogState {
  return {
    logs: state.logs.filter((log) => log.id !== id),
    dirty: state.dirty.filter((item) => item !== id),
    deleted: Array.from(new Set([...state.deleted, id])),
  };
}

/** Read saved state safely; anything unexpected starts empty instead of crashing. */
export function parseLogState(raw: string | null): LocalLogState {
  if (!raw) return EMPTY_LOG_STATE;
  try {
    const value = JSON.parse(raw) as Partial<LocalLogState>;
    return {
      logs: Array.isArray(value.logs) ? value.logs : [],
      dirty: Array.isArray(value.dirty) ? value.dirty : [],
      deleted: Array.isArray(value.deleted) ? value.deleted : [],
    };
  } catch {
    return EMPTY_LOG_STATE;
  }
}
