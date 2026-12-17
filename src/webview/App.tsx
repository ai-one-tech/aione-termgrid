/**
 * [INPUT]: depends on a HostBridge injected through props; the config schema and message types from ../shared; the webview components
 * [OUTPUT]: exports the default App component
 * [POS]: root of the shared TermGrid UI for every host (VS Code, JetBrains, OpenIDEA). It owns UI state and terminal output buffers, and talks to the host only through the bridge prop; no child component may reach for a global bridge.
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { TermGridConfig, TerminalCell } from '../shared/schema';
import { WebviewMessage, TerminalStatus, Theme, Language } from '../shared/types';
import { TRANSLATIONS, TranslationKey } from '../shared/translations';
import FloatingToolbar from './components/FloatingToolbar';
import TerminalGrid from './components/TerminalGrid';
import SettingsPanel from './components/SettingsPanel';
import MaximizeModal from './components/MaximizeModal';
import NewConfigModal from './components/NewConfigModal';
import SaveAsModal from './components/SaveAsModal';
import { getEditorThemeKind } from './theme';
import './styles/index.css';

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from './components/ui/dialog';
import { Button } from './components/ui/button';

import { HostBridge } from './lib/bridge';
import {
  DEFAULT_MAX_OUTPUT_LINES,
  OutputLineBuffer,
} from '../shared/outputLineBuffer';

interface AppProps {
  bridge: HostBridge;
}

const TEST_MAX_OUTPUT_LINES = 10000;

type TerminalRef = {
  write: (data: string) => void;
  clear: () => void;
  focus?: () => void;
};

// Type for tracking modified fields
type ModifiedField = {
  path: string;
  oldValue: unknown;
  newValue: unknown;
};

// Compare two objects and return modified fields
function getModifiedFields(
  oldObj: Record<string, unknown>,
  newObj: Record<string, unknown>,
  prefix = ''
): ModifiedField[] {
  const modified: ModifiedField[] = [];
  const allKeys = new Set([...Object.keys(oldObj || {}), ...Object.keys(newObj || {})]);

  for (const key of allKeys) {
    const path = prefix ? `${prefix}.${key}` : key;
    const oldVal = oldObj?.[key];
    const newVal = newObj?.[key];

    if (typeof oldVal === 'object' && oldVal !== null &&
        typeof newVal === 'object' && newVal !== null &&
        !Array.isArray(oldVal) && !Array.isArray(newVal)) {
      // Recurse into nested objects
      modified.push(...getModifiedFields(
        oldVal as Record<string, unknown>,
        newVal as Record<string, unknown>,
        path
      ));
    } else if (JSON.stringify(oldVal) !== JSON.stringify(newVal)) {
      modified.push({
        path,
        oldValue: oldVal,
        newValue: newVal,
      });
    }
  }

  return modified;
}

const App: React.FC<AppProps> = ({ bridge }) => {
  const [config, setConfig] = useState<TermGridConfig | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [modifiedFields, setModifiedFields] = useState<ModifiedField[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [settingsConfig, setSettingsConfig] = useState<TermGridConfig | null>(null);
  const [isLoadingSettings, setIsLoadingSettings] = useState(false);
  const [maximizedCell, setMaximizedCell] = useState<TerminalCell | null>(null);
  const [showNewConfig, setShowNewConfig] = useState(false);
  const [showSaveAs, setShowSaveAs] = useState(false);
  const [showCloseWarning, setShowCloseWarning] = useState(false);
  const [theme, setTheme] = useState<Theme>(() => getEditorThemeKind());
  const [language, setLanguage] = useState<Language>('zh');
  const [terminalStatuses, setTerminalStatuses] = useState<Record<string, TerminalStatus>>({});
  const [testOutput, setTestOutput] = useState('');
  const [testExitCode, setTestExitCode] = useState<number | null>(null);
  const terminalData = useRef<Record<string, OutputLineBuffer>>({});
  const maxOutputLinesRef = useRef(DEFAULT_MAX_OUTPUT_LINES);
  const testOutputBuffer = useRef(new OutputLineBuffer(TEST_MAX_OUTPUT_LINES));
  const terminalRefs = useRef<Record<string, Set<TerminalRef>>>({});
  const lastFocusedTerminalId = useRef<string | null>(null);

  useEffect(() => {
    const syncEditorTheme = () => {
      setTheme(getEditorThemeKind());
    };

    syncEditorTheme();

    const observer = new MutationObserver(syncEditorTheme);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['class', 'style'],
    });

    return () => observer.disconnect();
  }, []);

  // Listen for messages from extension host
  useEffect(() => {
    const unsubscribe = bridge.onMessage((message) => {
      // Direct extension message processing
      switch (message.type) {
        case 'config:loaded':
        case 'config:updated':
        case 'config:saved':
          maxOutputLinesRef.current = message.payload.config.maxOutputLines ?? DEFAULT_MAX_OUTPUT_LINES;
          Object.values(terminalData.current).forEach((buffer) => {
            buffer.setMaxLines(maxOutputLinesRef.current);
          });
          setConfig(message.payload.config);
          setLanguage((message.payload.config.language as Language) || 'zh');
          setIsDirty(false);
          setModifiedFields([]);
          
          if (message.type === 'config:loaded' && message.payload.showCloseWarning) {
            setShowCloseWarning(true);
          }
          break;
        case 'config:savedSnapshot':
          setSettingsConfig(message.payload.config);
          setIsLoadingSettings(false);
          setShowSettings(true);
          break;
        case 'config:savedSnapshotError':
          setIsLoadingSettings(false);
          break;
        case 'terminal:data': {
          let buffer = terminalData.current[message.payload.cellId];
          if (!buffer) {
            buffer = new OutputLineBuffer(maxOutputLinesRef.current);
            terminalData.current[message.payload.cellId] = buffer;
          }
          buffer.append(message.payload.data);
          const refs = terminalRefs.current[message.payload.cellId];
          if (refs) {
            refs.forEach(ref => ref.write(message.payload.data));
          }
          break;
        }
        case 'terminal:status':
          if (message.payload.status === 'pending') {
            terminalData.current[message.payload.cellId]?.clear();
            const refs = terminalRefs.current[message.payload.cellId];
            if (refs) {
              refs.forEach(ref => ref.clear());
            }
          }
          setTerminalStatuses((prev) => ({
            ...prev,
            [message.payload.cellId]: message.payload.status,
          }));
          break;
        case 'terminal:exited':
          setTerminalStatuses((prev) => ({
            ...prev,
            [message.payload.cellId]: 'stopped',
          }));
          break;
        case 'terminal:cleared': {
          terminalData.current[message.payload.cellId]?.clear();
          const refs = terminalRefs.current[message.payload.cellId];
          refs?.forEach((ref) => ref.clear());
          break;
        }
        case 'terminal:allCleared':
          Object.values(terminalData.current).forEach((buffer) => buffer.clear());
          Object.entries(terminalRefs.current).forEach(([cellId, refs]) => {
            if (cellId !== 'test') {
              refs.forEach((ref) => ref.clear());
            }
          });
          break;
        case 'terminal:testData': {
          const refs = terminalRefs.current['test'];
          if (refs) {
            refs.forEach(ref => ref.write(message.payload.data));
          }
          testOutputBuffer.current.append(message.payload.data);
          setTestOutput(testOutputBuffer.current.toString());
          break;
        }
        case 'terminal:testExit':
          setTestExitCode(message.payload.code);
          break;
        case 'webview:activated': {
          const cellId = lastFocusedTerminalId.current;
          const refs = cellId ? terminalRefs.current[cellId] : undefined;
          const terminalRef = refs
            ? Array.from(refs).reverse().find((ref) => ref.focus)
            : undefined;

          requestAnimationFrame(() => {
            window.dispatchEvent(new Event('tg-webview-activated'));
            terminalRef?.focus?.();
          });
          break;
        }
      }
    });

    return () => unsubscribe();
  }, [bridge]);

  // Send message to extension host
  const sendMessage = useCallback((message: WebviewMessage) => {
    bridge.postMessage(message);
  }, [bridge]);

  // Notify extension host that webview is ready
  useEffect(() => {
    sendMessage({
      type: 'webview:ready',
      payload: {},
    });
  }, [sendMessage]);

  const handleOpenSettings = useCallback(() => {
    if (isLoadingSettings) return;

    setIsLoadingSettings(true);
    sendMessage({
      type: 'config:requestSavedSnapshot',
      payload: {},
    });
  }, [isLoadingSettings, sendMessage]);

  const handleSettingsOpenChange = useCallback((open: boolean) => {
    setShowSettings(open);
    if (!open) {
      setSettingsConfig(null);
    }
  }, []);

  // Save configuration
  const handleSave = useCallback((configToSave?: TermGridConfig) => {
    const targetConfig = configToSave || config;
    if (targetConfig) {
      sendMessage({
        type: 'config:save',
        payload: { config: targetConfig },
      });
      // Note: isDirty will be reset when we receive 'config:saved' message from extension
    }
  }, [config, sendMessage]);

  // Save as configuration
  const handleSaveAs = useCallback((name: string) => {
    if (config) {
      sendMessage({
        type: 'config:saveAs',
        payload: { name, config },
      });
      setIsDirty(false);
      setModifiedFields([]);
    }
  }, [config, sendMessage]);

  // Update configuration
  const handleConfigUpdate = useCallback((newConfig: TermGridConfig) => {
    setConfig((prevConfig) => {
      // Only mark as dirty if the config has actually changed
      if (prevConfig && JSON.stringify(prevConfig) !== JSON.stringify(newConfig)) {
        setIsDirty(true);
        // Calculate and store modified fields for debugging
        const changes = getModifiedFields(
          prevConfig as Record<string, unknown>,
          newConfig as Record<string, unknown>
        );
        setModifiedFields(changes);
      }
      return newConfig;
    });
  }, []);

  // Stop all terminals
  const handleStopAll = useCallback(() => {
    if (config) {
      config.cells.forEach((cell) => {
        sendMessage({
          type: 'terminal:stop',
          payload: { cellId: cell.id },
        });
      });
    }
  }, [config, sendMessage]);

  // Restart all terminals
  const handleRestartAll = useCallback(() => {
    sendMessage({
      type: 'terminal:restartAll',
      payload: {},
    });
  }, [sendMessage]);

  const handleClearTerminal = useCallback((cellId: string) => {
    sendMessage({
      type: 'terminal:clear',
      payload: { cellId },
    });
  }, [sendMessage]);

  const handleClearAllTerminals = useCallback(() => {
    sendMessage({
      type: 'terminal:clearAll',
      payload: {},
    });
  }, [sendMessage]);

  // Reload webview
  const handleReloadWebview = useCallback(() => {
    sendMessage({
      type: 'webview:reload',
      payload: {},
    });
  }, [sendMessage]);

  // Translation helper
  const t = useCallback(
    (key: TranslationKey) => {
      return TRANSLATIONS[language]?.[key] || TRANSLATIONS.en[key];
    },
    [language]
  );

  const handleCellStart = useCallback((cellId: string) => {
    sendMessage({ type: 'terminal:start', payload: { cellId } });
  }, [sendMessage]);

  const handleCellStop = useCallback((cellId: string) => {
    sendMessage({ type: 'terminal:stop', payload: { cellId } });
  }, [sendMessage]);

  const handleCellRestart = useCallback((cellId: string) => {
    sendMessage({ type: 'terminal:restart', payload: { cellId } });
  }, [sendMessage]);

  // Handle terminal input
  const handleTerminalInput = useCallback((cellId: string, data: string) => {
    sendMessage({
      type: 'terminal:input',
      payload: { cellId, data },
    });
  }, [sendMessage]);

  // Handle terminal resize
  const handleTerminalResize = useCallback((cellId: string, cols: number, rows: number) => {
    sendMessage({
      type: 'terminal:resize',
      payload: { cellId, cols, rows },
    });
  }, [sendMessage]);

  // Handle terminal test
  const handleTerminalTest = useCallback((cell: TerminalCell) => {
    testOutputBuffer.current.clear();
    setTestOutput('');
    setTestExitCode(null);
    sendMessage({
      type: 'terminal:testStart',
      payload: { cell },
    });
  }, [sendMessage]);

  const handleTerminalTestStop = useCallback(() => {
    sendMessage({
      type: 'terminal:testStop',
      payload: {},
    });
  }, [sendMessage]);

  const handleTerminalFocus = useCallback((cellId: string) => {
    lastFocusedTerminalId.current = cellId;
  }, []);

  // Register terminal ref
  const registerTerminalRef = useCallback((cellId: string, ref: TerminalRef, action: 'register' | 'unregister') => {
    if (action === 'register') {
      if (!terminalRefs.current[cellId]) {
        terminalRefs.current[cellId] = new Set();
      }
      terminalRefs.current[cellId].add(ref);
      const existingData = terminalData.current[cellId]?.toString();
      if (existingData) {
        ref.write(existingData);
      }
    } else {
      const refs = terminalRefs.current[cellId];
      if (refs) {
        refs.delete(ref);
        if (refs.size === 0) {
          delete terminalRefs.current[cellId];
        }
      }
    }
  }, []);

  if (!config) {
    return (
      <div className={`app-container ${theme}`}>
        <div className="loading">{t('loading')}</div>
      </div>
    );
  }

  return (
    <div className={`app-container flex flex-col h-screen w-screen overflow-hidden ${theme}`}>
      <FloatingToolbar
        isDirty={isDirty}
        modifiedFields={modifiedFields}
        onSave={handleSave}
        onSaveAs={() => setShowSaveAs(true)}
        onStopAll={handleStopAll}
        onRestartAll={handleRestartAll}
        onClearAll={handleClearAllTerminals}
        onOpenSettings={handleOpenSettings}
        onReloadWebview={handleReloadWebview}
        onOpenExternal={(url) => sendMessage({ type: 'app:openExternal', payload: { url } })}
        t={t}
      />

      <div className="flex-1 overflow-hidden">
        <TerminalGrid
          config={config}
          theme={theme}
          terminalStatuses={terminalStatuses}
          onConfigUpdate={handleConfigUpdate}
          onMaximize={setMaximizedCell}
          onStart={handleCellStart}
          onStop={handleCellStop}
          onRestart={handleCellRestart}
          onInput={handleTerminalInput}
          onResize={handleTerminalResize}
          onClear={handleClearTerminal}
          onTerminalFocus={handleTerminalFocus}
          registerTerminalRef={registerTerminalRef}
          t={t}
        />
      </div>

      {settingsConfig && (
        <SettingsPanel
          key={settingsConfig.name}
          config={settingsConfig}
          language={language}
          open={showSettings}
          onOpenChange={handleSettingsOpenChange}
          onSave={handleSave}
          onTest={handleTerminalTest}
          onStopTest={handleTerminalTestStop}
          testOutput={testOutput}
          testExitCode={testExitCode}
          registerTerminalRef={registerTerminalRef}
          t={t}
        />
      )}

      <MaximizeModal
        cell={maximizedCell}
        theme={theme}
        status={maximizedCell ? terminalStatuses[maximizedCell.id] || 'stopped' : 'stopped'}
        open={!!maximizedCell}
        onOpenChange={(open) => !open && setMaximizedCell(null)}
        onInput={(data) => maximizedCell && handleTerminalInput(maximizedCell.id, data)}
        onResize={(cols, rows) => maximizedCell && handleTerminalResize(maximizedCell.id, cols, rows)}
        onClear={() => maximizedCell && handleClearTerminal(maximizedCell.id)}
        maxOutputLines={config.maxOutputLines ?? DEFAULT_MAX_OUTPUT_LINES}
        onFocus={() => maximizedCell && handleTerminalFocus(maximizedCell.id)}
        registerTerminalRef={registerTerminalRef}
        t={t}
      />

      <NewConfigModal
        open={showNewConfig}
        onOpenChange={setShowNewConfig}
        onCreate={() => {
          // Handle new config creation
          setShowNewConfig(false);
        }}
        t={t}
      />

      <SaveAsModal
        open={showSaveAs}
        onOpenChange={setShowSaveAs}
        onSaveAs={handleSaveAs}
        t={t}
      />

      <Dialog open={showCloseWarning} onOpenChange={setShowCloseWarning}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-500">
              <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>
              {t('appName')}
            </DialogTitle>
            <DialogDescription className="py-4 text-base leading-relaxed">
              {t('closeWarningRunning')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCloseWarning(false)}>
              {t('cancel')}
            </Button>
            <Button 
              variant="destructive" 
              onClick={() => {
                handleStopAll();
                setShowCloseWarning(false);
              }}
            >
              {t('stop')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default App;
