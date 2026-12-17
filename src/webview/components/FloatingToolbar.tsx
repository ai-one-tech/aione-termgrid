import React, { useState } from 'react';
import { TermGridConfig } from '../../shared/schema';
import { TranslationKey } from '../../shared/translations';
import { RefreshIcon, SaveIcon, SettingsIcon, StopIcon, CopyIcon, ClearIcon } from './Icons';
import { Button } from './ui/button';
import { Tooltip } from './ui/tooltip';

const REMOTE_EDITION_URL = 'https://github.com/ai-one-tech/aione-cli';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  }
}

interface ModifiedField {
  path: string;
  oldValue: unknown;
  newValue: unknown;
}

interface VSCodeDevWindow extends Window {
  __VSCODE_IS_DEV__?: boolean;
}

interface FloatingToolbarProps {
  isDirty: boolean;
  modifiedFields?: ModifiedField[];
  onSave: (config?: TermGridConfig) => void;
  onSaveAs: () => void;
  onStopAll: () => void;
  onRestartAll: () => void;
  onClearAll: () => void;
  onOpenSettings: () => void;
  onReloadWebview?: () => void;
  onOpenExternal: (url: string) => void;
  t: (key: TranslationKey) => string;
}

const FloatingToolbar: React.FC<FloatingToolbarProps> = ({
  isDirty,
  modifiedFields = [],
  onSave,
  onSaveAs,
  onStopAll,
  onRestartAll,
  onClearAll,
  onOpenSettings,
  onReloadWebview,
  onOpenExternal,
  t,
}) => {
  const [showDebugInfo, setShowDebugInfo] = useState(false);
  const [urlCopied, setUrlCopied] = useState(false);

  const handleRemoteEditionClick = async (event: React.MouseEvent) => {
    event.preventDefault();
    onOpenExternal(REMOTE_EDITION_URL);
    if (await copyText(REMOTE_EDITION_URL)) {
      setUrlCopied(true);
      window.setTimeout(() => setUrlCopied(false), 2000);
    }
  };
  return (
    <div data-testid="FloatingToolbar" className="flex items-center justify-between gap-4 px-3 h-[32px] bg-background">
      <div className="flex items-center gap-3 relative">
        <h1 className="text-lg font-semibold">{t('appName')}</h1>
        <a
          href={REMOTE_EDITION_URL}
          onClick={handleRemoteEditionClick}
          title={t('remoteEditionTitle')}
          data-testid="RemoteEditionLink"
          className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-xs font-medium text-white no-underline bg-gradient-to-r from-indigo-500 to-fuchsia-500 shadow-sm ring-1 ring-white/20 transition hover:brightness-110 hover:shadow-md"
        >
          <span className="px-1.5 rounded-full bg-white/25 text-[10px] font-semibold leading-4">
            {t('remoteEditionBadge')}
          </span>
          <span>{urlCopied ? t('remoteEditionCopied') : t('remoteEditionText')}</span>
          <span aria-hidden="true">{urlCopied ? '✓' : '↗'}</span>
        </a>
        {isDirty && (
          <>
            <span
              className="flex items-center gap-2 text-sm text-amber-500 cursor-help"
              onClick={() => setShowDebugInfo(!showDebugInfo)}
              title={modifiedFields.length > 0 ? `点击${showDebugInfo ? '隐藏' : '查看'}修改详情` : '未保存更改'}
            >
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
              {t('unsaved')}
              {modifiedFields.length > 0 && (
                <span className="text-xs text-amber-600/70">
                  ({modifiedFields.length}个字段)
                </span>
              )}
            </span>
            {showDebugInfo && modifiedFields.length > 0 && (
              <div className="absolute top-full left-0 mt-1 p-2 bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 rounded-md shadow-lg z-50 max-w-md max-h-48 overflow-auto">
                <div className="text-xs font-medium text-amber-700 dark:text-amber-300 mb-1">
                  修改的字段 ({modifiedFields.length}):
                </div>
                <ul className="text-xs space-y-1">
                  {modifiedFields.map((field, idx) => {
                    const oldVal = typeof field.oldValue === 'object'
                      ? JSON.stringify(field.oldValue)
                      : String(field.oldValue ?? 'null');
                    const newVal = typeof field.newValue === 'object'
                      ? JSON.stringify(field.newValue)
                      : String(field.newValue ?? 'null');
                    return (
                      <li key={idx} className="text-amber-600 dark:text-amber-400">
                        <span className="font-mono bg-amber-100 dark:bg-amber-900 px-1 rounded">
                          {field.path}
                        </span>
                        <div className="mt-0.5 ml-2 text-[10px] opacity-80">
                          <span className="line-through text-red-500">{oldVal}</span>
                          <span className="mx-1">→</span>
                          <span className="text-green-500">{newVal}</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            <Button variant="outline" size="sm" onClick={() => onSave()} className="flex items-center gap-1.5 rounded-full h-6 px-2.5 text-xs">
              <SaveIcon size={12} />
              <span>{t('save')}</span>
            </Button>
          </>
        )}
      </div>

      <div className="flex items-center gap-1">

        {(window as VSCodeDevWindow).__VSCODE_IS_DEV__ && (
          <Tooltip content={t('reloadWebview')} side="bottom">
            <Button 
              aria-label={t('reloadWebview')}
              variant="ghost" 
              size="icon" 
              onClick={onReloadWebview} 
              className="text-amber-500 hover:text-amber-600"
            >
              <RefreshIcon size={14} />
            </Button>
          </Tooltip>
        )}
        
        <Tooltip content={t('restart')} side="bottom">
          <Button aria-label={t('restart')} variant="ghost" size="icon" onClick={onRestartAll}>
            <RefreshIcon size={14} className="text-green-500" />
          </Button>
        </Tooltip>
        <Tooltip content={t('clearAllOutputs')} side="bottom">
          <Button aria-label={t('clearAllOutputs')} variant="ghost" size="icon" onClick={onClearAll}>
            <ClearIcon size={14} />
          </Button>
        </Tooltip>
        <Tooltip content={t('stop')} side="bottom">
          <Button aria-label={t('stop')} variant="ghost" size="icon" onClick={onStopAll}>
            <StopIcon size={14} className="text-red-500" />
          </Button>
        </Tooltip>

        <div className="w-px h-5 bg-border mx-1" />

        <Tooltip content={t('saveAs')} side="bottom">
          <Button aria-label={t('saveAs')} variant="ghost" size="icon" onClick={onSaveAs}>
            <CopyIcon size={14} />
          </Button>
        </Tooltip>
        <Tooltip content={t('settings')} side="bottom">
          <Button aria-label={t('settings')} variant="ghost" size="icon" onClick={onOpenSettings}>
            <SettingsIcon size={14} />
          </Button>
        </Tooltip>

      </div>
    </div>
  );
};

export default FloatingToolbar;
