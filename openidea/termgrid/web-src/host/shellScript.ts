/**
 * [INPUT]: depends on the PlatformCommand and TerminalCell types from @shared/schema
 * [OUTPUT]: exports detectPlatform, shellCandidates, resolveCommandText, buildStartupInput and the Platform, ShellFamily, ShellCandidate types
 * [POS]: pure text builder of the OpenIDEA plugin host. OpenIDEA fixes a PTY's cwd to the project root and refuses to replace inherited variables, so cwd, env and env files are injected as shell input after the shell starts. termGridHost.ts is the only caller.
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

import type { PlatformCommand, TerminalCell } from '@shared/schema';

export type Platform = 'win32' | 'darwin' | 'linux';
export type ShellFamily = 'posix' | 'powershell';

export interface ShellCandidate {
  program: string;
  args: string[];
  family: ShellFamily;
}

const ENV_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function detectPlatform(userAgent: string): Platform {
  if (/windows|win32|win64/i.test(userAgent)) return 'win32';
  if (/macintosh|mac os|iphone|ipad/i.test(userAgent)) return 'darwin';
  return 'linux';
}

// 顺序即回退顺序：第一个未被授权或找不到的 shell 会让页面尝试下一个。
export function shellCandidates(platform: Platform): ShellCandidate[] {
  const posix = (program: string, args: string[]): ShellCandidate => ({ program, args, family: 'posix' });
  const powershell = (program: string): ShellCandidate => ({ program, args: ['-NoLogo'], family: 'powershell' });

  switch (platform) {
    case 'win32':
      return [powershell('pwsh'), powershell('powershell')];
    case 'darwin':
      return [posix('zsh', ['-l']), posix('bash', ['-l']), posix('sh', [])];
    default:
      return [posix('bash', ['-l']), posix('zsh', ['-l']), posix('sh', [])];
  }
}

export function resolveCommandText(
  command: PlatformCommand | null | undefined,
  platform: Platform
): string | undefined {
  if (!command) return undefined;
  const text = (command[platform] || command.default)?.trim();
  return text || undefined;
}

const posixQuote = (value: string): string => `'${value.replace(/'/g, `'\\''`)}'`;
const powershellQuote = (value: string): string => `'${value.replace(/'/g, `''`)}'`;

function posixSetup(cell: TerminalCell): string[] {
  const parts: string[] = [];

  // k=v 逐行读取，与 VS Code 版的 envFiles 语义一致（不按 shell 语法解析值）。
  for (const file of (cell.envFiles ?? []).map((f) => f.trim()).filter(Boolean)) {
    parts.push(
      `while IFS= read -r __tg_l || [ -n "$__tg_l" ]; do case "$__tg_l" in ''|'#'*) ;; *=*) export "$__tg_l";; esac; done < ${posixQuote(file)}`
    );
  }

  for (const [key, value] of Object.entries(cell.env ?? {})) {
    if (ENV_KEY.test(key)) parts.push(`export ${key}=${posixQuote(value)}`);
  }

  const cwd = cell.cwd.trim();
  if (cwd && cwd !== '.') {
    if (cwd === '~') parts.push('cd ~');
    else if (cwd.startsWith('~/')) parts.push(`cd ~/${posixQuote(cwd.slice(2))}`);
    else parts.push(`cd -- ${posixQuote(cwd)}`);
  }

  return parts.length > 0 ? [` ${parts.join('; ')}; clear`] : [];
}

function powershellSetup(cell: TerminalCell): string[] {
  const parts: string[] = [];

  for (const file of (cell.envFiles ?? []).map((f) => f.trim()).filter(Boolean)) {
    const quoted = powershellQuote(file);
    parts.push(
      `if (Test-Path -LiteralPath ${quoted}) { Get-Content -LiteralPath ${quoted} | ForEach-Object { if ($_ -match '^\\s*([^#=\\s][^=]*?)\\s*=(.*)$') { [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2].Trim()) } } }`
    );
  }

  for (const [key, value] of Object.entries(cell.env ?? {})) {
    if (ENV_KEY.test(key)) parts.push(`$env:${key} = ${powershellQuote(value)}`);
  }

  const cwd = cell.cwd.trim();
  if (cwd && cwd !== '.') {
    parts.push(
      cwd.startsWith('~') ? `Set-Location -Path ${powershellQuote(cwd)}` : `Set-Location -LiteralPath ${powershellQuote(cwd)}`
    );
  }

  return parts.length > 0 ? [`${parts.join('; ')}; Clear-Host`] : [];
}

// 返回要写入 PTY 的文本；既没有环境/目录设置也没有命令时返回 undefined。
export function buildStartupInput(
  cell: TerminalCell,
  family: ShellFamily,
  platform: Platform
): string | undefined {
  const lines = family === 'powershell' ? powershellSetup(cell) : posixSetup(cell);

  const command = resolveCommandText(cell.command, platform);
  if (command) lines.push(command.replace(/\r?\n/g, '\r'));

  return lines.length > 0 ? `${lines.join('\r')}\r` : undefined;
}
