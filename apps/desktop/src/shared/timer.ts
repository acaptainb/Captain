/** Pausable working-time timer on a monotonic clock. Pure; time is passed in. */

export interface TimerState {
  readonly accumulatedMs: number;
  /**
   * Monotonic time when the current running segment began; null when paused.
   * Only meaningful within one app session: when a persistent store reloads an
   * attempt after restart, it must load it paused (runningSince = null).
   */
  readonly runningSince: number | null;
}

export const startTimer = (nowMono: number): TimerState => ({ accumulatedMs: 0, runningSince: nowMono });

export function pauseTimer(t: TimerState, nowMono: number): TimerState {
  return t.runningSince === null ? t : { accumulatedMs: t.accumulatedMs + Math.max(0, nowMono - t.runningSince), runningSince: null };
}

export function resumeTimer(t: TimerState, nowMono: number): TimerState {
  return t.runningSince === null ? { ...t, runningSince: nowMono } : t;
}

export function elapsedMs(t: TimerState, nowMono: number): number {
  return t.accumulatedMs + (t.runningSince === null ? 0 : Math.max(0, nowMono - t.runningSince));
}
