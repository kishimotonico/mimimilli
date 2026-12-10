export interface PortLockOptions {
  port: number;
  host?: string;
  pollIntervalMs?: number;
  signal?: AbortSignal;
  onWait?: (port: number) => void;
}

export function acquirePortLock(options: PortLockOptions): Promise<() => Promise<void>>;
