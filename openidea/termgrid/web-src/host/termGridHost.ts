/**
 * [INPUT]: depends on OpenIdeaApi from ./openidea; PtyClient from ./ptyClient; shell builders from ./shellScript; the config schema and message types from @shared; HostBridge from @webview/lib/bridge; ExecutionQueue from @extension/terminal/executionQueue
 * [OUTPUT]: exports the TermGridHost class (a HostBridge), parseConfigText, and the Notice, TermGridHostOptions types
 * [POS]: replaces the VS Code extension host inside the OpenIDEA plugin page. It maps WebviewMessage to document edits and PTY sessions, and answers with ExtensionMessage, so the shared App renders unchanged. The .tg file is the only source of truth; sessions live and die with the page.
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

import YAML from 'yaml';
import { TermGridConfigSchema, type TermGridConfig, type TerminalCell } from '@shared/schema';
import { DEFAULT_CONFIG } from '@shared/types';
import type { ExtensionMessage, TerminalStatus, WebviewMessage } from '@shared/types';
import type { HostBridge } from '@webview/lib/bridge';
import { ExecutionQueue } from '@extension/terminal/executionQueue';
import type { OpenIdeaApi } from './openidea';
import { PtyClient } from './ptyClient';
import {
  buildStartupInput,
  shellCandidates,
  type Platform,
  type ShellCandidate,
} from './shellScript';

export interface Notice {
  level: 'error' | 'info';
  text: string;
}

export interface TermGridHostOptions {
  api: OpenIdeaApi;
  platform: Platform;
  // 打开文件后是否自动启动所有终端；默认关闭，由用户手动点击启动。
  autoStart?: boolean;
  reload?: () => void;
}

type ParseResult = { ok: true; config: TermGridConfig } | { ok: false; error: string };

interface Session {
  id: string;
  key: string;
  kind: 'cell' | 'test';
  cell: TerminalCell;
  candidate: number;
  received: boolean;
  size: { cols: number; rows: number };
  timer?: ReturnType<typeof setTimeout>;
}

const DEFAULT_SIZE = { cols: 100, rows: 28 };
const TEST_KEY = 'test';
const STARTUP_AFTER_READY_MS = 200;

export function parseConfigText(text: string): ParseResult {
  if (!text.trim()) {
    return { ok: true, config: structuredClone(DEFAULT_CONFIG) };
  }

  try {
    return { ok: true, config: TermGridConfigSchema.parse(YAML.parse(text)) };
  } catch (error) {
    const issues = (error as { issues?: { path: (string | number)[]; message: string }[] }).issues;
    const detail = issues
      ? issues
          .slice(0, 5)
          .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
          .join('\n')
      : error instanceof Error
        ? error.message
        : String(error);
    return { ok: false, error: detail };
  }
}

const cellKey = (cellId: string): string => `cell:${cellId}`;
const isStale = (error: unknown): boolean => /stale/i.test(error instanceof Error ? error.message : String(error));

export class TermGridHost implements HostBridge {
  private readonly api: OpenIdeaApi;
  private readonly platform: Platform;
  private readonly autoStart: boolean;
  private readonly reload: () => void;
  private readonly shells: ShellCandidate[];
  private readonly pty: PtyClient;

  private readonly listeners = new Set<(message: ExtensionMessage) => void>();
  private readonly noticeListeners = new Set<(notice: Notice | null) => void>();
  private readonly sessions = new Map<string, Session>();
  private readonly sessionsById = new Map<string, Session>();
  private readonly sizes = new Map<string, { cols: number; rows: number }>();
  private readonly pendingStarts = new Set<string>();

  private config: TermGridConfig | undefined;
  private docVersion = 0;
  private lastWritten: string | null = null;
  private loading: Promise<void> | undefined;
  private queue: ExecutionQueue | null = null;
  private autoStarted = false;
  private generation = 0;

  constructor(options: TermGridHostOptions) {
    this.api = options.api;
    this.platform = options.platform;
    this.autoStart = options.autoStart ?? false;
    this.reload = options.reload ?? (() => globalThis.location?.reload());
    this.shells = shellCandidates(options.platform);
    this.pty = new PtyClient((text) => this.api.postMessage(text), {
      data: (sessionId, data) => this.onPtyData(sessionId, data),
      exit: (sessionId, code) => this.onPtyExit(sessionId, code),
      error: (sessionId, error) => this.onPtyError(sessionId, error),
    });
    this.api.onMessage((text) => {
      this.pty.handle(text);
    });
  }

  // ── HostBridge ───────────────────────────────────────────────

  postMessage(message: WebviewMessage): void {
    this.dispatch(message).catch((error: unknown) => {
      this.setNotice({ level: 'error', text: error instanceof Error ? error.message : String(error) });
    });
  }

  onMessage(callback: (message: ExtensionMessage) => void): () => void {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  onNotice(callback: (notice: Notice | null) => void): () => void {
    this.noticeListeners.add(callback);
    return () => this.noticeListeners.delete(callback);
  }

  // ── 消息分发 ─────────────────────────────────────────────────

  private async dispatch(message: WebviewMessage): Promise<void> {
    switch (message.type) {
      case 'webview:ready':
        await this.handleReady();
        break;
      case 'config:requestSavedSnapshot':
        await this.handleSnapshotRequest();
        break;
      case 'config:save':
        await this.saveConfig(message.payload.config);
        break;
      case 'config:saveAs':
        await this.saveConfigAs(message.payload.name, message.payload.config);
        break;
      case 'terminal:start':
      case 'terminal:restart': {
        const cell = this.config?.cells.find((c) => c.id === message.payload.cellId);
        if (cell) this.startCell(cell);
        break;
      }
      case 'terminal:stop':
        this.stopCell(message.payload.cellId);
        break;
      case 'terminal:restartAll':
        this.startAll();
        break;
      case 'terminal:clear':
        this.emit({ type: 'terminal:cleared', payload: { cellId: message.payload.cellId } });
        break;
      case 'terminal:clearAll':
        this.emit({ type: 'terminal:allCleared', payload: {} });
        break;
      case 'terminal:input': {
        const session = this.sessions.get(cellKey(message.payload.cellId));
        if (session) this.pty.input(session.id, message.payload.data);
        break;
      }
      case 'terminal:resize':
        this.handleResize(message.payload.cellId, message.payload.cols, message.payload.rows);
        break;
      case 'terminal:testStart':
        this.startTest(message.payload.cell);
        break;
      case 'terminal:testStop':
        this.killSession(TEST_KEY);
        break;
      case 'webview:reload':
        this.reload();
        break;
      case 'app:openExternal':
        if (message.payload.url.startsWith('https://')) {
          window.open(message.payload.url, '_blank', 'noopener,noreferrer');
        }
        break;
      default:
        break;
    }
  }

  private async handleReady(): Promise<void> {
    await this.load();
    if (!this.config) return;

    this.emit({ type: 'config:loaded', payload: { config: this.config } });

    if (this.autoStart && !this.autoStarted) {
      this.autoStarted = true;
      // 等格子挂载并上报真实尺寸，再起终端，避免 shell 先按默认尺寸排版。
      setTimeout(() => this.startAll(), STARTUP_AFTER_READY_MS);
    }
  }

  // ── 文档（.tg YAML） ─────────────────────────────────────────

  private load(): Promise<void> {
    this.loading ??= this.api.document.get().then((doc) => {
      this.docVersion = doc.version;
      this.applyDocumentText(doc.text, false);
      this.api.document.onChange((change) => {
        this.docVersion = change.version;
        if (change.text === this.lastWritten) return;
        this.applyDocumentText(change.text, true);
      });
    });
    return this.loading;
  }

  private applyDocumentText(text: string, notify: boolean): void {
    const result = parseConfigText(text);
    if (!result.ok) {
      this.setNotice({ level: 'error', text: result.error });
      return;
    }

    this.setNotice(null);
    this.config = result.config;
    if (notify) this.emit({ type: 'config:updated', payload: { config: result.config } });
  }

  private async handleSnapshotRequest(): Promise<void> {
    const doc = await this.api.document.get();
    const result = parseConfigText(doc.text);

    if (result.ok) {
      this.emit({ type: 'config:savedSnapshot', payload: { config: result.config } });
    } else {
      this.emit({ type: 'config:savedSnapshotError', payload: { message: result.error } });
    }
  }

  private async saveConfig(config: TermGridConfig): Promise<void> {
    const text = YAML.stringify(config, { sortMapEntries: true, indent: 2 });
    this.lastWritten = text;

    for (let attempt = 0; ; attempt += 1) {
      try {
        const result = await this.api.document.replace(this.docVersion, text);
        this.docVersion = result?.version ?? this.docVersion;
        break;
      } catch (error) {
        if (attempt > 0 || !isStale(error)) throw error;
        this.docVersion = (await this.api.document.get()).version;
      }
    }

    this.config = config;
    this.emit({ type: 'config:saved', payload: { config } });
  }

  private async saveConfigAs(name: string, config: TermGridConfig): Promise<void> {
    const safeName = name.trim().replace(/[\\/:*?"<>|]/g, '-') || 'term-grid';
    const data = YAML.stringify({ ...config, name }, { sortMapEntries: true, indent: 2 });
    const filePath = await this.api.saveFile({ name: `${safeName}.tg`, data });
    if (filePath) this.emit({ type: 'config:savedAs', payload: { filePath } });
  }

  // ── 终端会话 ─────────────────────────────────────────────────

  private startAll(): void {
    const config = this.config;
    if (!config) return;

    this.queue?.stop();
    const queue = new ExecutionQueue();
    this.queue = queue;

    for (const cell of config.cells) this.killSession(cellKey(cell.id));
    this.pendingStarts.clear();

    for (const cell of config.cells) {
      this.pendingStarts.add(cell.id);
      this.setCellStatus(cell.id, 'pending');
      queue.add({
        id: cell.id,
        order: cell.order ?? 1,
        delay: cell.delay ?? 0,
        // 排队期间被单独停止的格子不再启动。
        execute: async () => {
          if (this.pendingStarts.delete(cell.id)) this.startCell(cell);
        },
      });
    }

    queue.runAll().catch((error: unknown) => {
      this.setNotice({ level: 'error', text: error instanceof Error ? error.message : String(error) });
    });
  }

  private startCell(cell: TerminalCell): void {
    this.pendingStarts.delete(cell.id);
    this.killSession(cellKey(cell.id));
    this.setCellStatus(cell.id, 'pending');
    this.beginSession(cellKey(cell.id), 'cell', cell);
  }

  private startTest(cell: TerminalCell): void {
    this.killSession(TEST_KEY);
    this.beginSession(TEST_KEY, 'test', cell);
  }

  private stopCell(cellId: string): void {
    this.pendingStarts.delete(cellId);
    this.killSession(cellKey(cellId));
    this.setCellStatus(cellId, 'stopped');
  }

  private beginSession(key: string, kind: Session['kind'], cell: TerminalCell): void {
    const session: Session = {
      id: '',
      key,
      kind,
      cell,
      candidate: 0,
      received: false,
      size: this.sizes.get(key) ?? DEFAULT_SIZE,
    };
    this.sessions.set(key, session);
    this.spawn(session);
  }

  // 同一个 session 可能因 shell 未授权而换下一个候选 shell 重新 spawn，所以每次用新 id。
  private spawn(session: Session): void {
    const shell = this.shells[session.candidate];
    session.id = `${session.kind === 'test' ? '_test' : session.cell.id}.${++this.generation}`;
    this.sessionsById.set(session.id, session);

    this.pty.spawn(session.id, { program: shell.program, args: shell.args, ...session.size });
    if (session.kind === 'cell') this.setCellStatus(session.cell.id, 'running');

    const delay = this.config?.initialDelay ?? 2000;
    session.timer = setTimeout(() => this.sendStartup(session, shell), delay);
  }

  private sendStartup(session: Session, shell: ShellCandidate): void {
    if (this.sessionsById.get(session.id) !== session) return;
    const input = buildStartupInput(session.cell, shell.family, this.platform);
    if (input) this.pty.input(session.id, input);
  }

  private killSession(key: string): void {
    const session = this.sessions.get(key);
    if (!session) return;

    clearTimeout(session.timer);
    this.sessions.delete(key);
    this.sessionsById.delete(session.id);
    this.pty.kill(session.id);
  }

  private handleResize(cellId: string, cols: number, rows: number): void {
    const key = cellKey(cellId);
    this.sizes.set(key, { cols, rows });

    const session = this.sessions.get(key);
    if (session?.received) this.pty.resize(session.id, cols, rows);
  }

  // ── PTY 事件 ─────────────────────────────────────────────────

  private onPtyData(sessionId: string, data: string): void {
    const session = this.sessionsById.get(sessionId);
    if (!session) return;

    if (!session.received) {
      session.received = true;
      // 终端在 spawn 完成前上报的尺寸，等宿主确认会话存在后再应用。
      const size = this.sizes.get(session.key);
      if (size && (size.cols !== session.size.cols || size.rows !== session.size.rows)) {
        this.pty.resize(session.id, size.cols, size.rows);
      }
    }

    this.emitOutput(session, data);
  }

  private onPtyExit(sessionId: string, exitCode: number | null): void {
    const session = this.sessionsById.get(sessionId);
    if (!session) return;
    this.releaseSession(session);

    const code = exitCode ?? 0;
    if (session.kind === 'test') {
      this.emit({ type: 'terminal:testExit', payload: { code } });
    } else {
      this.emit({ type: 'terminal:exited', payload: { cellId: session.cell.id, code } });
    }
  }

  private onPtyError(sessionId: string, error: string): void {
    const session = this.sessionsById.get(sessionId);
    if (!session) return;

    this.sessionsById.delete(sessionId);
    clearTimeout(session.timer);

    // spawn 还没出过数据就失败：多半是该 shell 未授权或不存在，换下一个候选。
    if (!session.received && session.candidate + 1 < this.shells.length) {
      session.candidate += 1;
      this.spawn(session);
      return;
    }

    this.sessions.delete(session.key);
    this.emitOutput(session, this.describeFailure(session, error));
    if (session.kind === 'test') {
      this.emit({ type: 'terminal:testExit', payload: { code: 1 } });
    } else {
      this.setCellStatus(session.cell.id, 'error');
    }
  }

  private describeFailure(session: Session, error: string): string {
    const granted = this.shells.map((shell) => `process:${shell.program}`).join(' / ');
    const zh = this.config?.language !== 'en';
    // 窗口没有本地项目根（例如打开的是远程文件）时，宿主拒绝起 PTY，与 shell 授权无关。
    const noProject = /no project in this window/i.test(error);
    const hint = noProject
      ? zh
        ? '当前窗口没有本地项目（打开远程文件时不支持终端）。请在本地打开项目文件夹后再打开 .tg 文件。'
        : 'This window has no local project (terminals are not supported for remote files). Open a project folder locally, then open the .tg file.'
      : zh
        ? `请在「设置 › 插件」中授权以下任一权限：${granted}`
        : `Grant one of these in Settings › Plugins: ${granted}`;
    const lines = session.received
      ? [error]
      : [zh ? `无法启动终端：${error}` : `Cannot start the terminal: ${error}`, hint];
    return `\r\n\x1b[31m${lines.join('\r\n')}\x1b[0m\r\n`;
  }

  private releaseSession(session: Session): void {
    clearTimeout(session.timer);
    this.sessionsById.delete(session.id);
    if (this.sessions.get(session.key) === session) this.sessions.delete(session.key);
  }

  // ── 向页面发消息 ─────────────────────────────────────────────

  private emitOutput(session: Session, data: string): void {
    if (session.kind === 'test') {
      this.emit({ type: 'terminal:testData', payload: { data } });
    } else {
      this.emit({ type: 'terminal:data', payload: { cellId: session.cell.id, data } });
    }
  }

  private setCellStatus(cellId: string, status: TerminalStatus): void {
    this.emit({ type: 'terminal:status', payload: { cellId, status } });
  }

  private emit(message: ExtensionMessage): void {
    this.listeners.forEach((listener) => listener(message));
  }

  private setNotice(notice: Notice | null): void {
    this.noticeListeners.forEach((listener) => listener(notice));
  }
}
