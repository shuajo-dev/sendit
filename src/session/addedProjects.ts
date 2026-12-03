/**
 * Projects from earlier sessions that the climber put on today's list but has
 * not tried yet. The server only lists a problem in a session once it has an
 * attempt there, so this list is kept on the device (best effort).
 */
export const ADDED_KEY = "sendit_session_projects";

type Added = Record<string, Record<string, number>>; // sessionId -> problemId -> addedAt

let memory: Added = {};

function read(): Added {
  try {
    const raw = localStorage.getItem(ADDED_KEY);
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
    localStorage.setItem(ADDED_KEY, JSON.stringify(all));
  } catch {
    // Memory only.
  }
}

export function addedProjects(sessionId: string): Record<string, number> {
  const s = read()[sessionId];
  return s && typeof s === "object" ? { ...s } : {};
}

export function addProject(sessionId: string, problemId: string, at: number): void {
  // Only the current session matters; drop older sessions' lists.
  write({ [sessionId]: { ...addedProjects(sessionId), [problemId]: at } });
}

export function forgetSession(sessionId: string): void {
  const all = read();
  if (!(sessionId in all)) return;
  delete all[sessionId];
  write(all);
}
