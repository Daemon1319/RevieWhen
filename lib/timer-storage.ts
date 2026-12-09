export const TIMER_STORAGE_KEY = "reviewhen-timer-v1";
export const TIMER_SESSION_KEY = "reviewhen-timer-session-active";
export const HEARTBEAT_STALE_MS = 90_000;
export const MIN_SESSION_SEC = 30;
export const POMODORO_WORK_SEC = 25 * 60;
export const POMODORO_BREAK_SEC = 5 * 60;

export type TimerMode = "stopwatch" | "pomodoro";
export type TimerPhase = "work" | "break";
export type TimerRunState = "idle" | "running" | "paused";

export type PersistedTimer = {
  state: TimerRunState;
  mode: TimerMode;
  phase: TimerPhase;
  /** Seconds accumulated while paused / before current run segment */
  accumulatedSec: number;
  /** ISO timestamp when current running segment started; null if paused/idle */
  segmentStartedAt: string | null;
  subjectId: string;
  topicId: string;
  /** Absolute session wall-clock start (for DB) */
  sessionStartedAt: string | null;
  /** ISO timestamp of last heartbeat while tab was alive (crash/force-quit fallback) */
  lastActiveAt?: string | null;
  /** Set when auto-paused because the browser/tab was exited */
  pausedOnExit?: boolean;
};

export function loadPersistedTimer(): PersistedTimer | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(TIMER_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PersistedTimer;
  } catch {
    return null;
  }
}

export function savePersistedTimer(data: PersistedTimer | null) {
  if (typeof window === "undefined") return;
  try {
    if (!data || data.state === "idle") {
      localStorage.removeItem(TIMER_STORAGE_KEY);
    } else {
      localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(data));
    }
  } catch {
    // ignore
  }
}

export function markTimerSessionActive() {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(TIMER_SESSION_KEY, "1");
  } catch {
    // ignore
  }
}

export function hasActiveTimerSession(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return sessionStorage.getItem(TIMER_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function computeElapsed(
  p: Pick<PersistedTimer, "accumulatedSec" | "segmentStartedAt" | "state">,
  nowMs = Date.now(),
): number {
  let total = p.accumulatedSec;
  if (p.state === "running" && p.segmentStartedAt) {
    total += Math.floor(
      (nowMs - new Date(p.segmentStartedAt).getTime()) / 1000,
    );
  }
  return Math.max(0, total);
}

/**
 * Synchronously pauses a running timer in localStorage (used on `pagehide`
 * when the browser/tab is exited).
 */
export function pausePersistedTimerOnExit(
  atMs = Date.now(),
): PersistedTimer | null {
  const saved = loadPersistedTimer();
  if (!saved || saved.state !== "running") return saved;
  const elapsed = computeElapsed(saved, atMs);
  const paused: PersistedTimer = {
    ...saved,
    state: "paused",
    accumulatedSec: elapsed,
    segmentStartedAt: null,
    lastActiveAt: new Date(atMs).toISOString(),
    pausedOnExit: true,
  };
  savePersistedTimer(paused);
  return paused;
}

/**
 * Updates `lastActiveAt` while a timer is running so a forced exit/crash
 * can still pause near the last time the browser was alive.
 */
export function touchPersistedTimerHeartbeat() {
  const saved = loadPersistedTimer();
  if (!saved || saved.state !== "running") return;
  markTimerSessionActive();
  savePersistedTimer({
    ...saved,
    lastActiveAt: new Date().toISOString(),
  });
}

/**
 * Loads the persisted timer and handles the fallback case where the browser
 * was force-closed/crashed without firing `pagehide`.
 */
export function reconcilePersistedTimerOnLoad(): PersistedTimer | null {
  const saved = loadPersistedTimer();
  const hadSession = hasActiveTimerSession();
  markTimerSessionActive();

  if (!saved || saved.state !== "running") return saved;

  if (!hadSession) {
    const lastActiveMs = saved.lastActiveAt
      ? new Date(saved.lastActiveAt).getTime()
      : saved.segmentStartedAt
        ? new Date(saved.segmentStartedAt).getTime()
        : null;

    // Only treat as an unclean browser exit if no other tab has heartbeated recently.
    if (lastActiveMs !== null && Date.now() - lastActiveMs >= HEARTBEAT_STALE_MS) {
      return pausePersistedTimerOnExit(lastActiveMs);
    }
  }

  return saved;
}

export function formatClock(totalSec: number): string {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}
