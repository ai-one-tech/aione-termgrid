import { describe, expect, it } from 'vitest';
import type { TerminalCell } from '@shared/schema';
import { buildStartupInput, detectPlatform, resolveCommandText, shellCandidates } from './shellScript';

const cell = (overrides: Partial<TerminalCell> = {}): TerminalCell => ({
  id: 'cell-1',
  title: 'T',
  cwd: '.',
  order: 1,
  delay: 0,
  ...overrides,
});

describe('detectPlatform', () => {
  it('reads the platform from a user agent', () => {
    expect(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('darwin');
    expect(detectPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('win32');
    expect(detectPlatform('Mozilla/5.0 (X11; Linux x86_64)')).toBe('linux');
  });
});

describe('shellCandidates', () => {
  it('prefers the platform default shell and never passes -l to sh', () => {
    expect(shellCandidates('darwin').map((s) => s.program)).toEqual(['zsh', 'bash', 'sh']);
    expect(shellCandidates('linux')[0].program).toBe('bash');
    expect(shellCandidates('linux').find((s) => s.program === 'sh')?.args).toEqual([]);
    expect(shellCandidates('win32').every((s) => s.family === 'powershell')).toBe(true);
  });
});

describe('resolveCommandText', () => {
  it('picks the platform command, then the default, and trims', () => {
    const command = { darwin: ' echo mac ', default: 'echo any' };
    expect(resolveCommandText(command, 'darwin')).toBe('echo mac');
    expect(resolveCommandText(command, 'linux')).toBe('echo any');
    expect(resolveCommandText({ default: '   ' }, 'linux')).toBeUndefined();
    expect(resolveCommandText(null, 'linux')).toBeUndefined();
  });
});

describe('buildStartupInput (posix)', () => {
  it('returns undefined when there is nothing to run', () => {
    expect(buildStartupInput(cell(), 'posix', 'linux')).toBeUndefined();
  });

  it('sends only the command when cwd and env are default', () => {
    expect(buildStartupInput(cell({ command: { default: 'npm run dev' } }), 'posix', 'linux')).toBe('npm run dev\r');
  });

  it('exports env, changes directory and clears before the command', () => {
    const input = buildStartupInput(
      cell({ cwd: 'packages/app', env: { NODE_ENV: 'dev', MSG: "it's" }, command: { default: 'make' } }),
      'posix',
      'linux'
    );
    expect(input).toBe(` export NODE_ENV='dev'; export MSG='it'\\''s'; cd -- 'packages/app'; clear\rmake\r`);
  });

  it('keeps ~ unquoted so the shell expands it', () => {
    expect(buildStartupInput(cell({ cwd: '~' }), 'posix', 'linux')).toBe(' cd ~; clear\r');
    expect(buildStartupInput(cell({ cwd: '~/my dir' }), 'posix', 'linux')).toBe(` cd ~/'my dir'; clear\r`);
  });

  it('skips env names that are not valid identifiers', () => {
    const input = buildStartupInput(cell({ env: { 'BAD NAME': 'x', GOOD: '1' } }), 'posix', 'linux');
    expect(input).toBe(` export GOOD='1'; clear\r`);
  });

  it('loads env files before env so explicit env wins', () => {
    const input = buildStartupInput(cell({ envFiles: ['.env'], env: { A: '1' } }), 'posix', 'linux')!;
    expect(input.indexOf("< '.env'")).toBeGreaterThan(-1);
    expect(input.indexOf("< '.env'")).toBeLessThan(input.indexOf("export A='1'"));
  });

  it('turns newlines in a command into carriage returns', () => {
    expect(buildStartupInput(cell({ command: { default: 'a\nb' } }), 'posix', 'linux')).toBe('a\rb\r');
  });
});

describe('buildStartupInput (powershell)', () => {
  it('uses Set-Location, $env: and Clear-Host with doubled quotes', () => {
    const input = buildStartupInput(
      cell({ cwd: 'C:\\work', env: { MSG: "it's" }, command: { default: 'npm start' } }),
      'powershell',
      'win32'
    );
    expect(input).toBe(`$env:MSG = 'it''s'; Set-Location -LiteralPath 'C:\\work'; Clear-Host\rnpm start\r`);
  });
});
