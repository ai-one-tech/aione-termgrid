import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import YAML from 'yaml';
import type { ExtensionMessage } from '@shared/types';
import type { OpenIdeaApi } from './openidea';
import { TermGridHost, parseConfigText } from './termGridHost';

const CONFIG_YAML = YAML.stringify({
  name: 'demo',
  layout: { rows: 1, cols: 2 },
  initialDelay: 100,
  cells: [
    { id: 'a', title: 'A', cwd: 'sub', order: 1, delay: 0, command: { default: 'echo a' } },
    { id: 'b', title: 'B', cwd: '.', order: 2, delay: 0 },
  ],
});

function createApi(text: string) {
  const sent: Record<string, unknown>[] = [];
  let messageHandler: (text: string) => void = () => {};
  let changeHandler: (change: { version: number; text: string }) => void = () => {};
  const writes: string[] = [];
  const replace = vi.fn(async (version: number, text: string) => {
    writes.push(text);
    return { version: version + 1 };
  });
  const api: OpenIdeaApi = {
    postMessage: (raw) => sent.push(JSON.parse(raw)),
    onMessage: (handler) => {
      messageHandler = handler;
    },
    document: {
      get: async () => ({ version: 1, text, readOnly: false, name: 'demo.tg' }),
      replace,
      onChange: (handler) => {
        changeHandler = handler;
      },
    },
    saveFile: vi.fn(async () => '/tmp/x.tg'),
  };
  return {
    api,
    sent,
    replace,
    writes,
    receive: (message: Record<string, unknown>) => messageHandler(JSON.stringify(message)),
    change: (text: string) => changeHandler({ version: 9, text }),
  };
}

const ops = (sent: Record<string, unknown>[], op: string) => sent.filter((m) => m.op === op);
const flush = () => vi.advanceTimersByTimeAsync(0);

describe('parseConfigText', () => {
  it('falls back to the default config for an empty file', () => {
    const result = parseConfigText('  \n');
    expect(result.ok && result.config.cells.length).toBeGreaterThan(0);
  });

  it('reports schema problems with their path', () => {
    const result = parseConfigText('name: x\nlayout: { rows: 0, cols: 1 }\ncells: []\n');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('layout.rows');
  });
});

describe('TermGridHost', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(text = CONFIG_YAML, platform: 'darwin' | 'linux' = 'darwin') {
    const fake = createApi(text);
    const host = new TermGridHost({ api: fake.api, platform, autoStart: false });
    const messages: ExtensionMessage[] = [];
    host.onMessage((m) => messages.push(m));
    return { ...fake, host, messages };
  }

  it('answers webview:ready with config:loaded', async () => {
    const { host, messages } = setup();
    host.postMessage({ type: 'webview:ready', payload: {} });
    await flush();
    expect(messages[0]).toMatchObject({ type: 'config:loaded', payload: { config: { name: 'demo' } } });
  });

  it('reports a broken document through the notice channel', async () => {
    const { host, messages } = setup('name: x\ncells: []\n');
    const notices: unknown[] = [];
    host.onNotice((n) => notices.push(n));
    host.postMessage({ type: 'webview:ready', payload: {} });
    await flush();
    expect(messages).toEqual([]);
    expect(notices[0]).toMatchObject({ level: 'error' });
  });

  it('saves through document.replace and confirms with config:saved', async () => {
    const { host, messages, replace } = setup();
    host.postMessage({ type: 'webview:ready', payload: {} });
    await flush();
    const config = (messages[0] as Extract<ExtensionMessage, { type: 'config:loaded' }>).payload.config;

    host.postMessage({ type: 'config:save', payload: { config: { ...config, name: 'renamed' } } });
    await flush();

    expect(replace).toHaveBeenCalledWith(1, expect.stringContaining('name: renamed'));
    expect(messages.at(-1)).toMatchObject({ type: 'config:saved' });
  });

  it('ignores the change event of its own write but applies external edits', async () => {
    const { host, messages, change, writes } = setup();
    host.postMessage({ type: 'webview:ready', payload: {} });
    await flush();
    const config = (messages[0] as Extract<ExtensionMessage, { type: 'config:loaded' }>).payload.config;

    host.postMessage({ type: 'config:save', payload: { config } });
    await flush();
    const written = writes[0];
    messages.length = 0;

    change(written);
    expect(messages).toEqual([]);

    change(CONFIG_YAML.replace('name: demo', 'name: external'));
    expect(messages[0]).toMatchObject({ type: 'config:updated', payload: { config: { name: 'external' } } });
  });

  it('does not auto-start terminals after webview:ready by default', async () => {
    const fake = createApi(CONFIG_YAML);
    const host = new TermGridHost({ api: fake.api, platform: 'darwin' });
    host.postMessage({ type: 'webview:ready', payload: {} });
    await flush();
    await vi.advanceTimersByTimeAsync(500);

    expect(ops(fake.sent, 'pty-spawn')).toHaveLength(0);
  });

  it('auto-starts every terminal after webview:ready when autoStart is enabled', async () => {
    const fake = createApi(CONFIG_YAML);
    const host = new TermGridHost({ api: fake.api, platform: 'darwin', autoStart: true });
    host.postMessage({ type: 'webview:ready', payload: {} });
    await flush();
    await vi.advanceTimersByTimeAsync(500);

    expect(ops(fake.sent, 'pty-spawn').map((m) => String(m.sessionId).split('.')[0])).toEqual(['a', 'b']);
  });

  it('starts a cell in the default shell and types cwd and command after the initial delay', async () => {
    const { host, sent, receive, messages } = setup();
    host.postMessage({ type: 'webview:ready', payload: {} });
    await flush();

    host.postMessage({ type: 'terminal:start', payload: { cellId: 'a' } });
    await flush();

    const spawn = ops(sent, 'pty-spawn')[0];
    expect(spawn).toMatchObject({ program: 'zsh', args: ['-l'] });
    expect(messages).toContainEqual({ type: 'terminal:status', payload: { cellId: 'a', status: 'running' } });
    expect(ops(sent, 'pty-input')).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(100);
    expect(ops(sent, 'pty-input')[0]).toMatchObject({
      sessionId: spawn.sessionId,
      data: " cd -- 'sub'; clear\recho a\r",
    });

    receive({ op: 'pty-data', sessionId: spawn.sessionId, data: 'hello', sequence: 1 });
    expect(messages).toContainEqual({ type: 'terminal:data', payload: { cellId: 'a', data: 'hello' } });
    expect(ops(sent, 'pty-ack')[0]).toMatchObject({ sessionId: spawn.sessionId, sequence: 1 });
  });

  it('falls back to the next shell when the first one is not granted', async () => {
    const { host, sent, receive } = setup();
    host.postMessage({ type: 'webview:ready', payload: {} });
    await flush();
    host.postMessage({ type: 'terminal:start', payload: { cellId: 'b' } });
    await flush();

    const first = ops(sent, 'pty-spawn')[0];
    receive({ op: 'pty-error', sessionId: first.sessionId, error: 'process:zsh is not granted' });

    const spawns = ops(sent, 'pty-spawn');
    expect(spawns).toHaveLength(2);
    expect(spawns[1]).toMatchObject({ program: 'bash' });
    expect(spawns[1].sessionId).not.toBe(first.sessionId);
  });

  it('shows a permission hint and the error status when every shell fails', async () => {
    const { host, sent, receive, messages } = setup();
    host.postMessage({ type: 'webview:ready', payload: {} });
    await flush();
    host.postMessage({ type: 'terminal:start', payload: { cellId: 'b' } });
    await flush();

    for (let i = 0; i < 3; i += 1) {
      const spawns = ops(sent, 'pty-spawn');
      receive({ op: 'pty-error', sessionId: spawns[spawns.length - 1].sessionId, error: 'denied' });
    }

    expect(messages).toContainEqual({ type: 'terminal:status', payload: { cellId: 'b', status: 'error' } });
    const output = messages.find((m) => m.type === 'terminal:data' && m.payload.data.includes('process:zsh'));
    expect(output).toBeDefined();
  });

  it('shows an open-a-local-project hint instead of a permission hint when the window has no project', async () => {
    const { host, sent, receive, messages } = setup();
    host.postMessage({ type: 'webview:ready', payload: {} });
    await flush();
    host.postMessage({ type: 'terminal:start', payload: { cellId: 'b' } });
    await flush();

    for (let i = 0; i < 3; i += 1) {
      const spawns = ops(sent, 'pty-spawn');
      receive({
        op: 'pty-error',
        sessionId: spawns[spawns.length - 1].sessionId,
        error: 'IpcError: no project in this window',
      });
    }

    const output = messages.flatMap((m) => (m.type === 'terminal:data' ? [m.payload.data] : [])).join('');
    expect(output).toContain('本地项目');
    expect(output).not.toContain('process:zsh');
  });

  it('kills the session and reports stopped on terminal:stop, ignoring its late exit', async () => {
    const { host, sent, receive, messages } = setup();
    host.postMessage({ type: 'webview:ready', payload: {} });
    await flush();
    host.postMessage({ type: 'terminal:start', payload: { cellId: 'a' } });
    await flush();
    const { sessionId } = ops(sent, 'pty-spawn')[0];

    host.postMessage({ type: 'terminal:stop', payload: { cellId: 'a' } });
    await flush();
    receive({ op: 'pty-exit', sessionId, exitCode: 137 });

    expect(ops(sent, 'pty-kill')[0]).toMatchObject({ sessionId });
    expect(messages.filter((m) => m.type === 'terminal:exited')).toHaveLength(0);
    expect(messages.at(-1)).toEqual({ type: 'terminal:status', payload: { cellId: 'a', status: 'stopped' } });
  });

  it('starts cells by order with their delays on restartAll', async () => {
    const { host, sent } = setup();
    host.postMessage({ type: 'webview:ready', payload: {} });
    await flush();

    host.postMessage({ type: 'terminal:restartAll', payload: {} });
    await flush();
    expect(ops(sent, 'pty-spawn').map((m) => String(m.sessionId).split('.')[0])).toEqual(['a', 'b']);
  });

  it('applies the size reported before spawn completed on the first output', async () => {
    const { host, sent, receive } = setup();
    host.postMessage({ type: 'webview:ready', payload: {} });
    await flush();
    host.postMessage({ type: 'terminal:start', payload: { cellId: 'a' } });
    await flush();
    const { sessionId } = ops(sent, 'pty-spawn')[0];

    host.postMessage({ type: 'terminal:resize', payload: { cellId: 'a', cols: 60, rows: 20 } });
    await flush();
    expect(ops(sent, 'pty-resize')).toHaveLength(0);

    receive({ op: 'pty-data', sessionId, data: 'x', sequence: 1 });
    expect(ops(sent, 'pty-resize')[0]).toMatchObject({ sessionId, cols: 60, rows: 20 });
  });
});
