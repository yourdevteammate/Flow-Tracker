import { useSyncExternalStore } from "react";
import { buildEmptyDb, buildSeed } from "./seed";
import type { Database } from "./types";

const STORAGE_KEY = "chronoly.db.v1";

let db: Database = buildEmptyDb();
let hydrated = false;
const listeners = new Set<() => void>();

function persist() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    /* quota or private mode — the in-memory copy still works */
  }
}

export function hydrate() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Database;
      if (parsed && parsed.version === db.version) db = parsed;
    } else {
      persist();
    }
  } catch {
    /* fall back to the seeded dataset */
  }
  emit();
}

function emit() {
  listeners.forEach((l) => l());
}

export function getDb(): Database {
  return db;
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Apply a mutation to the database, persist it and notify subscribers. */
export function mutate(fn: (draft: Database) => void) {
  const next: Database = JSON.parse(JSON.stringify(db));
  fn(next);
  db = next;
  persist();
  emit();
}

/** Clears everything back to an empty workspace. */
export function resetDb() {
  db = buildEmptyDb();
  persist();
  emit();
}

/** Loads the built-in example company so people can explore the features. */
export function loadSampleData() {
  db = buildSeed();
  persist();
  emit();
}

export function useDb(): Database {
  return useSyncExternalStore(subscribe, getDb, getDb);
}

export function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}
