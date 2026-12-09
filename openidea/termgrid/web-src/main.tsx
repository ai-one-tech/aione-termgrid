/**
 * [INPUT]: depends on Root from ./Root; TermGridHost from ./host/termGridHost; detectPlatform from ./host/shellScript; NoticeBanner from ./NoticeBanner; window.openidea injected by OpenIDEA
 * [OUTPUT]: exports nothing; mounts Root with a TermGridHost as the shared App's bridge
 * [POS]: entry of the OpenIDEA plugin page. It also mirrors the frame's data-theme attribute onto body classes, because the shared theme detection reads body classes, not data-theme.
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

import React from 'react';
import ReactDOM from 'react-dom/client';
import { Root } from './Root';
import { NoticeBanner } from './NoticeBanner';
import { TermGridHost } from './host/termGridHost';
import { detectPlatform } from './host/shellScript';
import './openidea-theme.css';

function mirrorThemeToBody(): void {
  const apply = () => {
    const light = document.documentElement.dataset.theme === 'light';
    document.body.classList.toggle('jb-light', light);
    document.body.classList.toggle('jb-dark', !light);
  };

  apply();
  new MutationObserver(apply).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
}

mirrorThemeToBody();

const root = ReactDOM.createRoot(document.getElementById('root')!);

if (window.openidea) {
  const host = new TermGridHost({
    api: window.openidea,
    platform: detectPlatform(navigator.userAgent),
  });
  root.render(
    <React.StrictMode>
      <Root host={host} />
    </React.StrictMode>
  );
} else {
  root.render(
    <NoticeBanner
      notice={{ level: 'error', text: 'window.openidea 不存在：该页面只能在 OpenIDEA 中作为插件编辑器运行。' }}
    />
  );
}
