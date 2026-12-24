/**
 * A circuit breaker per (target service, method).
 *
 * Closed: calls flow; outcomes are counted over a rolling window. It opens when the window holds at
 * least `minCalls` calls and the failure ratio reaches `failureRatio`, or after `consecutive`
 * failures in a row. Open: calls fail at once for `openMs`. Half-open: one probe call is let
 * through; success closes the breaker, failure opens it again.
 */
export type BreakerOptions = {
  windowMs: number;
  minCalls: number;
  failureRatio: number;
  consecutive: number;
  openMs: number;
};

export const DEFAULT_BREAKER: BreakerOptions = { windowMs: 30_000, minCalls: 10, failureRatio: 0.5, consecutive: 5, openMs: 15_000 };

export type BreakerState = "closed" | "open" | "half-open";

export class CircuitBreaker {
  private outcomes: { at: number; ok: boolean }[] = [];
  private consecutiveFailures = 0;
  private openedAt = 0;
  private probing = false;
  state: BreakerState = "closed";
  private readonly options: BreakerOptions;

  constructor(options: BreakerOptions = DEFAULT_BREAKER) {
    this.options = options;
  }

  /** Whether a call may go ahead now. In half-open, only one caller gets true until it reports. */
  allow(now = Date.now()): boolean {
    if (this.state === "open") {
      if (now - this.openedAt < this.options.openMs) return false;
      this.state = "half-open";
      this.probing = false;
    }
    if (this.state === "half-open") {
      if (this.probing) return false;
      this.probing = true;
      return true;
    }
    return true;
  }

  /** Reports a call's outcome. Only infrastructure failures count; business errors are successes. */
  record(ok: boolean, now = Date.now()): void {
    if (this.state === "half-open") {
      this.probing = false;
      if (ok) this.close();
      else this.open(now);
      return;
    }
    this.outcomes.push({ at: now, ok });
    const since = now - this.options.windowMs;
    while (this.outcomes.length && this.outcomes[0]!.at < since) this.outcomes.shift();
    this.consecutiveFailures = ok ? 0 : this.consecutiveFailures + 1;
    const failures = this.outcomes.filter((o) => !o.ok).length;
    const ratioTripped = this.outcomes.length >= this.options.minCalls && failures / this.outcomes.length >= this.options.failureRatio;
    if (!ok && (ratioTripped || this.consecutiveFailures >= this.options.consecutive)) this.open(now);
  }

  private open(now: number) {
    this.state = "open";
    this.openedAt = now;
    this.outcomes = [];
  }

  private close() {
    this.state = "closed";
    this.outcomes = [];
    this.consecutiveFailures = 0;
  }
}
