export type LockStatus = 'VERIFIED' | 'LOCKED';

export type ConnectionState =
  | 'CONNECTED'
  | 'NETWORK_UNAVAILABLE'
  | 'SERVER_UNAVAILABLE'
  | 'AUTHENTICATION_REQUIRED'
  | 'ACCESS_REVOKED'
  | 'SESSION_EXPIRED'
  | 'VERIFICATION_PENDING';

export interface GuardState {
  status: LockStatus;
  connectionState: ConnectionState;
  reason: string | null;
  lastVerifiedAt: number | null;
}

export type StateListener = (state: GuardState) => void;

/**
 * Shared Online Guard State Machine.
 * Manages foreground polling (every 15s), focus trigger,
 * memory cache purge on disconnect/failure, and lock screen state.
 */
export class OnlineGuardManager {
  private state: GuardState = {
    status: 'LOCKED',
    connectionState: 'VERIFICATION_PENDING',
    reason: 'Initializing connection verification...',
    lastVerifiedAt: null,
  };

  private listeners: Set<StateListener> = new Set();
  private heartbeatIntervalMs: number = 15000;
  private timer: ReturnType<typeof setInterval> | null = null;
  private onPurgeMemory: (() => void) | null = null;
  private verifySessionFn: (() => Promise<boolean>) | null = null;

  constructor(options?: {
    heartbeatIntervalMs?: number;
    verifySessionFn?: () => Promise<boolean>;
    onPurgeMemory?: () => void;
  }) {
    if (options?.heartbeatIntervalMs) {
      this.heartbeatIntervalMs = options.heartbeatIntervalMs;
    }
    if (options?.verifySessionFn) {
      this.verifySessionFn = options.verifySessionFn;
    }
    if (options?.onPurgeMemory) {
      this.onPurgeMemory = options.onPurgeMemory;
    }
  }

  public getState(): GuardState {
    return { ...this.state };
  }

  public subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    const currentState = this.getState();
    this.listeners.forEach((listener) => listener(currentState));
  }

  public setMemoryPurgeCallback(fn: () => void) {
    this.onPurgeMemory = fn;
  }

  public setVerifyFunction(fn: () => Promise<boolean>) {
    this.verifySessionFn = fn;
  }

  /**
   * Immediately wipes all in-memory school data and mounts the lock screen.
   */
  public lock(reason: string, connectionState: ConnectionState = 'SERVER_UNAVAILABLE') {
    this.state = {
      status: 'LOCKED',
      connectionState,
      reason,
      lastVerifiedAt: this.state.lastVerifiedAt,
    };
    if (this.onPurgeMemory) {
      try {
        this.onPurgeMemory();
      } catch (err) {
        console.error('Error during memory purge on lock:', err);
      }
    }
    this.notify();
  }

  /**
   * Marks the session as verified and unlocks the application.
   */
  public unlock() {
    this.state = {
      status: 'VERIFIED',
      connectionState: 'CONNECTED',
      reason: null,
      lastVerifiedAt: Date.now(),
    };
    this.notify();
  }

  /**
   * Triggers an immediate verification check.
   */
  public async verifyNow(): Promise<boolean> {
    if (!this.verifySessionFn) {
      return false;
    }

    this.state.connectionState = 'VERIFICATION_PENDING';
    this.notify();

    try {
      const isValid = await this.verifySessionFn();
      if (isValid) {
        this.unlock();
        return true;
      } else {
        this.lock('Session verification rejected or expired.', 'AUTHENTICATION_REQUIRED');
        return false;
      }
    } catch (err) {
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      this.lock(
        'Network disconnected or server unavailable.',
        isOffline ? 'NETWORK_UNAVAILABLE' : 'SERVER_UNAVAILABLE'
      );
      return false;
    }
  }

  public startHeartbeat() {
    this.stopHeartbeat();
    this.verifyNow();
    this.timer = setInterval(() => {
      this.verifyNow();
    }, this.heartbeatIntervalMs);
  }

  public stopHeartbeat() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
