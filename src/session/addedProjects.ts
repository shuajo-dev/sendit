/**
 * Projects from earlier sessions that the climber put on today's list but has
 * not tried yet. The server only lists a problem in a session once it has an
 * attempt there, so this list is kept on the device (best effort).
 */
export const ADDED_KEY = "sendit_session_projects";

type Added = Record<string, Record<string, number>>; // sessionId -> problemId -> addedAt

export interface AddedProjectsStore {
  addedProjects(sessionId: string): Record<string, number>;
  addProject(sessionId: string, problemId: string, at: number): void;
  forgetSession(sessionId: string): void;
}

/** An added-projects store over `storage()`; null (or a throw) keeps it in memory only. */
export function createAddedProjectsStore(storage: () => Storage | null): AddedProjectsStore {
  let memory: Added = {};

  function read(): Added {
    try {
      const raw = storage()?.getItem(ADDED_KEY) ?? null;
      if (raw === null) return { ...memory };
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? (parsed as Added) : {};
    } catch {
      return { ...memory };
    }
  }

  function write(all: Added): void {
    memory = all;
    try {
      storage()?.setItem(ADDED_KEY, JSON.stringify(all));
    } catch {
      // Memory only.
    }
  }

  const store: AddedProjectsStore = {
    addedProjects(sessionId) {
      const s = read()[sessionId];
      return s && typeof s === "object" ? { ...s } : {};
    },
    addProject(sessionId, problemId, at) {
      // Only the current session matters; drop older sessions' lists.
      write({ [sessionId]: { ...store.addedProjects(sessionId), [problemId]: at } });
    },
    forgetSession(sessionId) {
      const all = read();
      if (!(sessionId in all)) return;
      delete all[sessionId];
      write(all);
    },
  };
  return store;
}

/** The device store, backed by localStorage. */
export const deviceAddedProjects = createAddedProjectsStore(() => localStorage);
export const { addedProjects, addProject, forgetSession } = deviceAddedProjects;
