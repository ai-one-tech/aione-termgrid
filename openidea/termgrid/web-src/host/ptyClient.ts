/**
 * [INPUT]: depends on a send(text) function that posts JSON strings through window.openidea.postMessage
 * [OUTPUT]: exports the PtyClient class and the PtyEvents, PtySpawnOptions types
 * [POS]: protocol layer of the OpenIDEA plugin host. It speaks the pty-spawn/input/resize/kill/ack messages and decodes pty-data/exit/error. It knows nothing about cells or shells; termGridHost.ts owns that mapping.
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

export interface PtySpawnOptions {
  program: string;
  args: string[];
  cols: number;
  rows: number;
}

export interface PtyEvents {
  data(sessionId: string, data: string): void;
  exit(sessionId: string, exitCode: number | null): void;
  error(sessionId: string, error: string): void;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, Math.round(value) || min));

export class PtyClient {
  constructor(
    private readonly send: (text: string) => void,
    private readonly events: PtyEvents
  ) {}

  spawn(sessionId: string, options: PtySpawnOptions): void {
    this.post({
      op: 'pty-spawn',
      sessionId,
      program: options.program,
      args: options.args,
      cols: clamp(options.cols, 2, 500),
      rows: clamp(options.rows, 1, 500),
    });
  }

  input(sessionId: string, data: string): void {
    this.post({ op: 'pty-input', sessionId, data });
  }

  resize(sessionId: string, cols: number, rows: number): void {
    this.post({ op: 'pty-resize', sessionId, cols: clamp(cols, 2, 500), rows: clamp(rows, 1, 500) });
  }

  kill(sessionId: string): void {
    this.post({ op: 'pty-kill', sessionId });
  }

  // 返回 true 表示这是一条 pty-* 消息并已处理。
  handle(text: string): boolean {
    let message: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object') return false;
      message = parsed as Record<string, unknown>;
    } catch {
      return false;
    }

    const sessionId = message.sessionId;
    if (typeof sessionId !== 'string') return false;

    switch (message.op) {
      case 'pty-data':
        try {
          this.events.data(sessionId, String(message.data ?? ''));
        } finally {
          // 只有确认消费后才回执，宿主每次只放行一块未确认输出。
          this.post({ op: 'pty-ack', sessionId, sequence: message.sequence });
        }
        return true;
      case 'pty-exit':
        this.events.exit(sessionId, typeof message.exitCode === 'number' ? message.exitCode : null);
        return true;
      case 'pty-error':
        this.events.error(sessionId, String(message.error ?? 'unknown error'));
        return true;
      default:
        return false;
    }
  }

  private post(message: Record<string, unknown>): void {
    this.send(JSON.stringify(message));
  }
}
