/**
 * [INPUT]: depends on the Notice type from ./host/termGridHost
 * [OUTPUT]: exports the NoticeBanner component
 * [POS]: the only UI of the OpenIDEA plugin page that the shared App does not provide. It shows document parse and save errors, which the VS Code host reports through its own notifications.
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

import React from 'react';
import type { Notice } from './host/termGridHost';

interface NoticeBannerProps {
  notice: Notice;
  onDismiss?: () => void;
}

export const NoticeBanner: React.FC<NoticeBannerProps> = ({ notice, onDismiss }) => (
  <div className={`tg-oi-notice tg-oi-notice-${notice.level}`} role="alert">
    <pre className="tg-oi-notice-text">{notice.text}</pre>
    {onDismiss && (
      <button type="button" className="tg-oi-notice-close" aria-label="关闭" onClick={onDismiss}>
        ×
      </button>
    )}
  </div>
);
