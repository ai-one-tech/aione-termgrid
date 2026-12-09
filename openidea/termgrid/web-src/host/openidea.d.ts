/**
 * [INPUT]: depends on nothing; mirrors the window.openidea object that OpenIDEA injects into plugin web pages
 * [OUTPUT]: exports the OpenIdeaApi and OpenIdeaDocument types, and the global Window.openidea declaration
 * [POS]: the type boundary of the OpenIDEA plugin host; termGridHost.ts depends on it, never on the global directly
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

export interface OpenIdeaDocument {
  version: number;
  text: string;
  readOnly: boolean;
  name: string;
}

export interface OpenIdeaApi {
  postMessage(text: string): void;
  onMessage(callback: (text: string) => void): void;
  document: {
    get(): Promise<OpenIdeaDocument>;
    replace(version: number, text: string): Promise<{ version: number }>;
    onChange(callback: (change: { version: number; text: string }) => void): void;
  };
  saveFile(options: { name: string; data: string | Uint8Array | Blob }): Promise<string | null>;
}

declare global {
  interface Window {
    openidea?: OpenIdeaApi;
  }
}
