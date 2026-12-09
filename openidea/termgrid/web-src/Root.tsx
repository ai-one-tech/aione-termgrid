/**
 * [INPUT]: depends on App from @webview/App; NoticeBanner from ./NoticeBanner; TermGridHost and Notice from ./host/termGridHost
 * [OUTPUT]: exports the Root component
 * [POS]: composes the shared App with the plugin-only NoticeBanner. It subscribes to the host's notices so main.tsx stays a pure mount point.
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

import React, { useEffect, useState } from 'react';
import App from '@webview/App';
import type { Notice, TermGridHost } from './host/termGridHost';
import { NoticeBanner } from './NoticeBanner';

export const Root: React.FC<{ host: TermGridHost }> = ({ host }) => {
  const [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => host.onNotice(setNotice), [host]);

  return (
    <>
      <App bridge={host} />
      {notice && <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />}
    </>
  );
};
