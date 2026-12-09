export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export class CircuitOpenError extends Error {
  constructor(name: string) {
    super(`Circuit "${name}" is open`);
    this.name = 'CircuitOpenError';
  }
}

export interface CircuitBreakerOptions {
  timeoutMs?: number;
  failureThreshold?: number;
  baseCooldownMs?: number;
  maxCooldownMs?: number;
}

export class CircuitBreaker {
  private state: CircuitState = 'CLOSED';
  private consecutiveFailures = 0;
  private openCount = 0;
  private openUntil = 0;

  private readonly timeoutMs: number;
  private readonly failureThreshold: number;
  private readonly baseCooldownMs: number;
  private readonly maxCooldownMs: number;

  constructor(
    private readonly name: string,
    options: CircuitBreakerOptions = {}
  ) {
    this.timeoutMs = options.timeoutMs ?? 3000;
    this.failureThreshold = options.failureThreshold ?? 2;
    this.baseCooldownMs = options.baseCooldownMs ?? 5000;
    this.maxCooldownMs = options.maxCooldownMs ?? 120_000;
  }

  getState(): CircuitState {
    if (this.state === 'OPEN' && Date.now() >= this.openUntil) {
      return 'HALF_OPEN';
    }
    return this.state;
  }

  async exec<T>(task: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const current = this.getState();
    if (current === 'OPEN') {
      throw new CircuitOpenError(this.name);
    }
    this.state = current;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const result = await task(controller.signal);
      this.recordSuccess();
      return result;
    } catch (err) {
      this.recordFailure();
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  private recordSuccess(): void {
    this.state = 'CLOSED';
    this.consecutiveFailures = 0;
    this.openCount = 0;
  }

  private recordFailure(): void {
    this.consecutiveFailures += 1;
    // A failed probe in HALF_OPEN reopens immediately with a longer cooldown.
    if (this.state === 'HALF_OPEN' || this.consecutiveFailures >= this.failureThreshold) {
      this.openCount += 1;
      const cooldown = Math.min(
        this.maxCooldownMs,
        this.baseCooldownMs * 2 ** (this.openCount - 1)
      );
      this.openUntil = Date.now() + cooldown;
      this.state = 'OPEN';
    }
  }
}
