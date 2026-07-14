# VS Code 终端焦点恢复实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用户切回 `.tg` 标签页时，自动聚焦最后一次获得焦点且仍存在的 xterm。

**Architecture:** VS Code 扩展宿主通过 WebviewPanel 激活事件发送 `webview:activated`。Webview 记录最后聚焦的 `cellId`，并从该 cell 当前注册的 xterm 引用中选择最后注册的实例恢复焦点。

**Tech Stack:** TypeScript、React 18、VS Code Custom Editor API、xterm.js。

## 全局约束

- 仅处理 VS Code，暂不修改 JetBrains 插件。
- 从未有 xterm 获得焦点时，不自动聚焦任何终端。
- 不持久化焦点状态，不修改 `.tg` 配置文件。
- 不新增自动化测试脚本。
- 不处理代码格式化问题，不执行完整编译检查。

---

### Task 1：扩展激活消息协议与 VS Code 触发源

**Files:**
- Modify: `src/shared/types.ts`
- Modify: `src/extension/providers/termGridEditorProvider.ts`

**Interfaces:**
- Produces: `WebviewActivatedMessage`，结构为 `{ type: 'webview:activated'; payload: Record<string, never> }`。
- Produces: WebviewPanel 每次重新变为 active 时发送一次 `webview:activated`。

- [ ] **Step 1：扩展宿主到 Webview 的共享消息类型**

在 `src/shared/types.ts` 中新增并合并消息类型：

```ts
export interface WebviewActivatedMessage {
  type: 'webview:activated';
  payload: Record<string, never>;
}

export type ExtensionMessage =
  | ConfigLoadedMessage
  // 保留现有成员
  | WebviewActivatedMessage;
```

- [ ] **Step 2：监听 VS Code 面板激活状态**

在 `resolveCustomTextEditor` 中注册监听器，仅在 `webviewPanel.active` 为真时发送消息：

```ts
const viewStateSubscription = webviewPanel.onDidChangeViewState(({ webviewPanel: panel }) => {
  if (panel.active) {
    postMessage({
      type: 'webview:activated',
      payload: {},
    });
  }
});
```

- [ ] **Step 3：随面板释放监听器**

在现有 `webviewPanel.onDidDispose` 回调中增加：

```ts
viewStateSubscription.dispose();
```

- [ ] **Step 4：定点核对宿主触发链**

Run:

```bash
rg -n "WebviewActivatedMessage|webview:activated|viewStateSubscription|onDidChangeViewState" src/shared/types.ts src/extension/providers/termGridEditorProvider.ts
```

Expected: 共享类型、发送逻辑和释放逻辑均存在，JetBrains 目录无改动。

### Task 2：让 xterm 上报焦点并暴露 focus 能力

**Files:**
- Modify: `src/webview/App.tsx`
- Modify: `src/webview/components/TerminalGrid.tsx`
- Modify: `src/webview/components/TerminalCell.tsx`
- Modify: `src/webview/components/MaximizeModal.tsx`

**Interfaces:**
- Consumes: `webview:activated`。
- Produces: `TerminalRef`，结构为 `{ write(data: string): void; clear(): void; focus(): void }`。
- Produces: `onFocus(cellId: string): void`，由普通网格与最大化 xterm 调用。

- [ ] **Step 1：扩展终端引用并记录最后聚焦 cell**

在 `App.tsx` 定义终端引用类型，并增加不会触发渲染的记录：

```ts
type TerminalRef = {
  write: (data: string) => void;
  clear: () => void;
  focus: () => void;
};

const terminalRefs = useRef<Record<string, Set<TerminalRef>>>({});
const lastFocusedTerminalId = useRef<string | null>(null);

const handleTerminalFocus = useCallback((cellId: string) => {
  lastFocusedTerminalId.current = cellId;
}, []);
```

- [ ] **Step 2：在普通网格终端上报焦点**

把 `onFocus: () => void` 从 `App` 经 `TerminalGrid` 传到 `TerminalCell`。终端初始化时注册焦点事件，并在引用中暴露 `focus()`：

```ts
const focusDisposable = terminal.onFocus(onFocus);

const ref = {
  write: (data: string) => terminal.write(data),
  clear: () => terminal.clear(),
  focus: () => terminal.focus(),
};

return () => {
  focusDisposable.dispose();
  registerTerminalRef(cell.id, ref, 'unregister');
  terminal.dispose();
};
```

`TerminalGrid` 传递 cell 标识：

```tsx
onFocus={() => onTerminalFocus(cell.id)}
```

- [ ] **Step 3：在最大化终端上报焦点**

为 `MaximizeModal` 增加 `onFocus: () => void`，并采用与普通终端相同的 `terminal.onFocus`、`focusDisposable.dispose()` 和引用 `focus()` 实现。`App` 传入：

```tsx
onFocus={() => maximizedCell && handleTerminalFocus(maximizedCell.id)}
```

- [ ] **Step 4：消费激活消息并恢复焦点**

在 `App` 的消息分支中处理 `webview:activated`。若没有历史记录或实例已注销则不执行；否则在下一帧聚焦 Set 中最后注册的实例：

```ts
case 'webview:activated': {
  const cellId = lastFocusedTerminalId.current;
  const refs = cellId ? terminalRefs.current[cellId] : undefined;
  const terminalRef = refs ? Array.from(refs).at(-1) : undefined;
  if (terminalRef) {
    requestAnimationFrame(() => terminalRef.focus());
  }
  break;
}
```

- [ ] **Step 5：定点检查类型与数据流**

Run:

```bash
npx tsc --noEmit --project tsconfig.webview.json
npx tsc --noEmit --project tsconfig.extension.json
```

Expected: 两个命令退出码均为 0；不执行构建、不生成测试脚本。

- [ ] **Step 6：核对最终差异范围**

Run:

```bash
git diff -- src/shared/types.ts src/extension/providers/termGridEditorProvider.ts src/webview/App.tsx src/webview/components/TerminalGrid.tsx src/webview/components/TerminalCell.tsx src/webview/components/MaximizeModal.tsx
```

Expected: 只有激活消息、焦点记录、焦点上报与恢复相关改动，没有 JetBrains、格式化或无关重构。
