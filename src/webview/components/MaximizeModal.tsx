import React, { useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { SearchAddon } from '@xterm/addon-search';
import { TerminalCell } from '../../shared/schema';
import { Theme, TerminalStatus } from '../../shared/types';
import { TranslationKey } from '../../shared/translations';
import { getXtermTheme } from '../theme';
import { loadXtermAddons } from '../lib/xtermAddons';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle 
} from './ui/dialog';
import TerminalSearch from './TerminalSearch';
import { Search } from 'lucide-react';
import { ClearIcon, ScrollToBottomIcon, ScrollToTopIcon } from './Icons';
import { Button } from './ui/button';
import { Tooltip } from './ui/tooltip';
import '@xterm/xterm/css/xterm.css';

interface MaximizeModalProps {
  cell: TerminalCell | null;
  theme: Theme;
  status: TerminalStatus;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onInput: (data: string) => void;
  onResize: (cols: number, rows: number) => void;
  onClear: () => void;
  maxOutputLines: number;
  onFocus: () => void;
  registerTerminalRef: (cellId: string, ref: { write: (data: string) => void; clear: () => void }, action: 'register' | 'unregister') => void;
  t: (key: TranslationKey) => string;
}

const MaximizeModal: React.FC<MaximizeModalProps> = ({
  cell,
  theme,
  status,
  open,
  onOpenChange,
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
  const onFocusRef = useRef(onFocus);
  const [searchAddon, setSearchAddon] = useState<SearchAddon | null>(null);
  const [showSearch, setShowSearch] = useState(false);

  useEffect(() => {
    onFocusRef.current = onFocus;
  }, [onFocus]);

  // Initialize terminal
  useEffect(() => {
    if (!open || !cell || !terminalRef.current) return;

    const terminal = new Terminal({
      fontSize: 16,
      fontFamily: 'Consolas, "Courier New", monospace',
      theme: getXtermTheme(),
      cursorBlink: true,
      scrollback: maxOutputLines,
      allowTransparency: true,
      cursorStyle: 'block',
    });

    const { fit, search } = loadXtermAddons(terminal, { enableSearch: true });
    terminal.open(terminalRef.current);
    const terminalElement = terminalRef.current;
    const handleFocus = () => onFocusRef.current();
    terminalElement.addEventListener('focusin', handleFocus);

    // Delay fit to ensure container has dimensions
    requestAnimationFrame(() => {
      fit.fit();
      onResize(terminal.cols, terminal.rows);
    });

    // Handle input
    terminal.onData((data) => {
      onInput(data);
    });

    terminalInstance.current = terminal;
    fitAddon.current = fit;
    setSearchAddon(search ?? null);

    // Register terminal ref to receive data
    const ref = {
      write: (data: string) => terminal.write(data),
      clear: () => terminal.clear(),
      focus: () => terminal.focus(),
    };
    registerTerminalRef(cell.id, ref, 'register');

    return () => {
      terminalElement.removeEventListener('focusin', handleFocus);
      registerTerminalRef(cell.id, ref, 'unregister');
      setSearchAddon(null);
      terminal.dispose();
    };
  }, [cell, open, theme, onInput, onResize, registerTerminalRef]);

  useEffect(() => {
    if (terminalInstance.current) {
      terminalInstance.current.options.scrollback = maxOutputLines;
    }
  }, [maxOutputLines]);

  // Handle resize
  useEffect(() => {
    if (!open || !terminalRef.current) return;

    const resizeObserver = new ResizeObserver(() => {
      if (fitAddon.current && terminalInstance.current) {
        requestAnimationFrame(() => {
          if (fitAddon.current && terminalInstance.current) {
            fitAddon.current.fit();
            onResize(terminalInstance.current.cols, terminalInstance.current.rows);
          }
        });
      }
    });

    resizeObserver.observe(terminalRef.current);
    return () => resizeObserver.disconnect();
  }, [open, onResize]);

  // Handle search keyboard shortcut
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
        e.preventDefault();
        setShowSearch(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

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

  const handleScrollToTop = () => {
    terminalInstance.current?.scrollToTop();
  };

  const handleScrollToBottom = () => {
    terminalInstance.current?.scrollToBottom();
  };

  if (!cell) {
    return null;
  }

  return (
    <div data-testid="MaximizeModal">
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-[96vw] w-[96vw] h-[96vh] p-0 overflow-hidden flex flex-col">
          <DialogHeader className="px-4 py-2 border-b flex flex-row items-center justify-between space-y-0">
          <DialogTitle className="flex items-center gap-2">
            <span
              className={`w-3 h-3 rounded-full flex-shrink-0 transition-all duration-300 ${
                status === 'running' ? 'animate-pulse' : ''
              }`}
              style={{ backgroundColor: getStatusColor() }}
              title={getStatusText()}
            />
            {cell.title}
            <span className="text-xs text-muted-foreground ml-1">
              {getStatusText()}
            </span>
          </DialogTitle>
          
          <div className="flex items-center gap-2 pr-8">
            <Tooltip content={t('clearOutput')} side="bottom">
              <Button
                aria-label={t('clearOutput')}
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={onClear}
              >
                <ClearIcon size={16} />
              </Button>
            </Tooltip>
            <Tooltip content={t('scrollToTop')} side="bottom">
              <Button
                aria-label={t('scrollToTop')}
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={handleScrollToTop}
              >
                <ScrollToTopIcon size={16} />
              </Button>
            </Tooltip>
            <Tooltip content={t('scrollToBottom')} side="bottom">
              <Button
                aria-label={t('scrollToBottom')}
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={handleScrollToBottom}
              >
                <ScrollToBottomIcon size={16} />
              </Button>
            </Tooltip>
            <Tooltip content={t('searchTerminal')} side="left">
              <Button
                aria-label={t('searchTerminal')}
                variant={showSearch ? 'secondary' : 'ghost'}
                size="icon"
                className="h-8 w-8"
                onClick={() => setShowSearch(!showSearch)}
              >
                <Search className="w-4 h-4" />
              </Button>
            </Tooltip>
          </div>
        </DialogHeader>
        
        {showSearch && searchAddon && (
          <TerminalSearch
            searchAddon={searchAddon}
            t={t}
            onClose={() => setShowSearch(false)}
          />
        )}
        
        <div className="flex-1 w-full h-full bg-background overflow-hidden relative">
          <div 
            ref={terminalRef} 
            className="absolute inset-0" 
            style={{ backgroundColor: 'var(--tg-terminal-bg)' }}
          />
        </div>
      </DialogContent>
      </Dialog>
    </div>
  );
};

export default MaximizeModal;
