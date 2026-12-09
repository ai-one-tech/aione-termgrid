/**
 * [INPUT]: depends on start, stop, restart, input and resize callbacks from App (via TerminalGrid)
 * [OUTPUT]: exports the default TerminalCell component
 * [POS]: renders one terminal card with its xterm instance and header controls. A stopped cell shows a start button; a running cell shows restart and stop.
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

import React, { useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { TerminalCell as TerminalCellType } from '../../shared/schema';
import { Theme, TerminalStatus } from '../../shared/types';
import { TranslationKey } from '../../shared/translations';
import { getXtermTheme } from '../theme';
import { loadXtermAddons } from '../lib/xtermAddons';
import { ClearIcon, MaximizeIcon, PlayIcon, RefreshIcon, ScrollToBottomIcon, ScrollToTopIcon, StopIcon } from './Icons';
import { Card, CardHeader, CardTitle, CardContent } from './ui/card';
import { Button } from './ui/button';
import { Tooltip } from './ui/tooltip';
import '@xterm/xterm/css/xterm.css';

interface TerminalCellProps {
  cell: TerminalCellType;
  theme: Theme;
  status: TerminalStatus;
  onStart: () => void;
  onStop: () => void;
  onRestart: () => void;
  onMaximize: () => void;
  onInput: (data: string) => void;
  onResize: (cols: number, rows: number) => void;
  onClear: () => void;
  maxOutputLines: number;
  onFocus: () => void;
  registerTerminalRef: (cellId: string, ref: { write: (data: string) => void; clear: () => void }, action: 'register' | 'unregister') => void;
  t: (key: TranslationKey) => string;
}

const TerminalCellComponent: React.FC<TerminalCellProps> = ({
  cell,
  theme,
  status,
  onStart,
  onStop,
  onRestart,
  onMaximize,
  onInput,
  onResize,
  onClear,
  maxOutputLines,
  onFocus,
  registerTerminalRef,
  t,
}) => {
  const terminalRef = useRef<HTMLDivElement>(null);
  const terminalInstance = useRef<Terminal | null>(null);
  const fitAddon = useRef<ReturnType<typeof loadXtermAddons>['fit'] | null>(null);
  const onInputRef = useRef(onInput);
  const onResizeRef = useRef(onResize);
  const onFocusRef = useRef(onFocus);
  // Use external status directly to avoid setState in effect

  useEffect(() => {
    onInputRef.current = onInput;
  }, [onInput]);

  useEffect(() => {
    onResizeRef.current = onResize;
  }, [onResize]);

  useEffect(() => {
    onFocusRef.current = onFocus;
  }, [onFocus]);

  // Initialize terminal
  useEffect(() => {
    if (!terminalRef.current) return;

    const terminal = new Terminal({
      fontSize: 14,
      fontFamily: 'Consolas, "Courier New", monospace',
      theme: getXtermTheme(),
      cursorBlink: true,
      scrollback: maxOutputLines,
      allowTransparency: true,
      cursorStyle: 'block',
    });

    const { fit } = loadXtermAddons(terminal);
    terminal.open(terminalRef.current);
    const terminalElement = terminalRef.current;
    const handleFocus = () => onFocusRef.current();
    terminalElement.addEventListener('focusin', handleFocus);

    // Delay fit to ensure container has dimensions
    requestAnimationFrame(() => {
      fit.fit();
      const { cols, rows } = terminal;
      onResizeRef.current(cols, rows);
    });

    // Handle input
    terminal.onData((data) => {
      onInputRef.current(data);
    });

    terminalInstance.current = terminal;
    fitAddon.current = fit;

    // Register terminal ref
    const ref = {
      write: (data: string) => terminal.write(data),
      clear: () => terminal.clear(),
      focus: () => terminal.focus(),
    };
    registerTerminalRef(cell.id, ref, 'register');

    return () => {
      terminalElement.removeEventListener('focusin', handleFocus);
      registerTerminalRef(cell.id, ref, 'unregister');
      terminal.dispose();
    };
  }, [cell.id, registerTerminalRef]);

  useEffect(() => {
    if (terminalInstance.current) {
      terminalInstance.current.options.scrollback = maxOutputLines;
    }
  }, [maxOutputLines]);

  // Handle theme updates dynamically
  useEffect(() => {
    const updateTheme = () => {
      if (terminalInstance.current) {
        requestAnimationFrame(() => {
          if (terminalInstance.current) {
            terminalInstance.current.options.theme = getXtermTheme();
          }
        });
      }
    };
    
    updateTheme();
    window.addEventListener('tg-theme-updated', updateTheme);
    return () => window.removeEventListener('tg-theme-updated', updateTheme);
  }, [theme]);

  // Handle resize
  useEffect(() => {
    if (!terminalRef.current) return;

    const fitTerminal = () => {
      if (fitAddon.current && terminalInstance.current) {
        requestAnimationFrame(() => {
          if (fitAddon.current && terminalInstance.current) {
            fitAddon.current.fit();
            const { cols, rows } = terminalInstance.current;
            onResizeRef.current(cols, rows);
          }
        });
      }
    };

    const resizeObserver = new ResizeObserver(fitTerminal);

    resizeObserver.observe(terminalRef.current);
    window.addEventListener('tg-webview-activated', fitTerminal);
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('tg-webview-activated', fitTerminal);
    };
  }, []);

  const handleScrollToTop = () => {
    terminalInstance.current?.scrollToTop();
  };

  const handleScrollToBottom = () => {
    terminalInstance.current?.scrollToBottom();
  };

  // Don't render if cell is hidden (part of a merged area)
  if ((cell as TerminalCellType & { hidden?: boolean }).hidden) {
    return null;
  }

  // Status indicator color
  const getStatusColor = () => {
    switch (status) {
      case 'running':
        return '#22c55e';
      case 'stopped':
        return '#ef4444';
      case 'pending':
        return '#f59e0b';
      case 'error':
        return '#ef4444';
      default:
        return '#6b7280';
    }
  };

  // Get status text
  const getStatusText = () => {
    switch (status) {
      case 'running':
        return t('running');
      case 'stopped':
        return t('stopped');
      case 'pending':
        return t('pending');
      case 'error':
        return t('error');
      default:
        return '';
    }
  };

  return (
    <div data-testid="TerminalCell" className="h-full">
      <Card
        className="h-full flex flex-col overflow-hidden"
        style={
          cell.borderColor
            ? {
                borderColor: cell.borderColor + '80',
                '--cell-border-color': cell.borderColor,
              } as React.CSSProperties
            : undefined
        }
      >
        <CardHeader className="px-3 py-1 flex flex-row items-center justify-between border-b">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <span
              className={`w-3 h-3 rounded-full flex-shrink-0 transition-all duration-300 ${status === 'running' ? 'animate-pulse' : ''
                }`}
              style={{ backgroundColor: getStatusColor() }}
              title={getStatusText()}
            />
            <span className="truncate" title={cell.title}>{cell.title}</span>
            <span className="text-xs text-muted-foreground ml-1">
              {getStatusText()}
            </span>
          </CardTitle>
          <div className="flex items-center gap-1">
            <Tooltip content={t('scrollToTop')} side="bottom">
              <Button
                aria-label={t('scrollToTop')}
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={handleScrollToTop}
              >
                <ScrollToTopIcon size={14} />
              </Button>
            </Tooltip>
            <Tooltip content={t('scrollToBottom')} side="bottom">
              <Button
                aria-label={t('scrollToBottom')}
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={handleScrollToBottom}
              >
                <ScrollToBottomIcon size={14} />
              </Button>
            </Tooltip>
            {status === 'stopped' || status === 'error' ? (
              <Tooltip content={t('start')} side="bottom">
                <Button
                  aria-label={t('start')}
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={onStart}
                >
                  <PlayIcon size={14} className="text-green-500" />
                </Button>
              </Tooltip>
            ) : (
              <Tooltip content={t('restart')} side="bottom">
                <Button
                  aria-label={t('restart')}
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={onRestart}
                >
                  <RefreshIcon size={14} className="text-green-500" />
                </Button>
              </Tooltip>
            )}
            <Tooltip content={t('clearOutput')} side="bottom">
              <Button
                aria-label={t('clearOutput')}
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={onClear}
              >
                <ClearIcon size={14} />
              </Button>
            </Tooltip>
            {
              status !== 'stopped' && (
                <Tooltip content={t('stop')} side="bottom">
                  <Button
                    aria-label={t('stop')}
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={onStop}
                  >
                    <StopIcon size={14} className="text-red-500" />
                  </Button>
                </Tooltip>
              )
            }
            <Tooltip content={t('zoom')} side="bottom">
              <Button
                aria-label={t('zoom')}
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={onMaximize}
              >
                <MaximizeIcon size={14} />
              </Button>
            </Tooltip>
          </div>
        </CardHeader>
        <CardContent className="flex-1 p-0 overflow-hidden relative">
          <div 
            ref={terminalRef} 
            className="absolute inset-0" 
            style={{ backgroundColor: 'var(--tg-terminal-bg)' }}
          />
        </CardContent>
      </Card>
    </div>
  );
};

export default TerminalCellComponent;
