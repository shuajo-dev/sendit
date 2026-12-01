export type ScaleKind = "color" | "v" | "slices";
export type AttemptResult = "fell" | "sent";
export interface Grade { id: string; gymId: string; label: string; sortOrder: number | null; colorKey: string | null; vMin: number | null; vMax: number | null }
export interface Gym { id: string; slug: string; name: string; scaleKind: ScaleKind; grades: Grade[] }
export interface Me { id: string; email: string; name: string; isDemo: boolean }
export interface ClimbSession { id: string; gymId: string; startedAt: number; endedAt: number | null }
export interface Problem { id: string; gymId: string; gradeId: string; label: string | null; createdAt: number }
export interface Attempt { id: string; sessionId: string; problemId: string; startedAt: number | null; endedAt: number; result: AttemptResult }
export interface SessionDetail { session: ClimbSession; problems: Problem[]; attempts: Attempt[] }
export interface OpenProject extends Problem { firstTriedAt: number; attemptCount: number }
export interface ProgressionRow { sessionId: string; startedAt: number; gradeId: string; flashed: number; sent: number; triedNotSent: number; attempts: number }
export interface Progression { gymId: string; rows: ProgressionRow[] }
export interface ApiErrorBody { error: { code: string; message: string } }
