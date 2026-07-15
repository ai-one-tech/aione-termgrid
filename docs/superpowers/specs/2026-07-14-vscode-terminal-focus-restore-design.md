# VS Code 切回 TermGrid 页面时恢复终端焦点设计

## 背景

用户从 `.tg` 页面切换到其他 VS Code 标签页后，再切回 `.tg` 页面时，当前 Webview 不会把键盘焦点交还给此前使用的 xterm，导致继续输入前必须再次点击终端。

## 目标

- 仅处理 VS Code，暂不修改 JetBrains 插件。
- 每次 `.tg` WebviewPanel 重新成为活动标签页时，把焦点恢复到最后一次获得焦点的 xterm。
- 页面打开后如果没有任何 xterm 获得过焦点，则切回页面时保持不聚焦。
- 不持久化焦点状态，不修改 `.tg` 配置文件。

## 方案

### VS Code 激活通知

在 `TermGridEditorProvider` 中监听 `webviewPanel.onDidChangeViewState`。当面板的 `active` 变为 `true` 时，向对应 Webview 发送 `webview:activated` 消息。

监听器随 WebviewPanel 一起释放，避免面板关闭后继续保留订阅。

### Webview 焦点记录

普通网格终端和最大化终端在 xterm 的 `onFocus` 事件中，把自身的 `cellId` 通知给 `App`。`App` 使用 ref 保存最后聚焦的 `cellId`，避免焦点变化触发 React 渲染。

终端注册引用增加 `focus()` 能力，继续沿用现有以 `cellId` 为键、以 `Set` 保存实例的结构。

### 焦点恢复

`App` 收到 `webview:activated` 后：

1. 读取最后聚焦的 `cellId`。
2. 查找该 cell 当前仍注册的 xterm 引用。
3. 在下一帧调用最后注册实例的 `focus()`。

同一 cell 在最大化弹窗打开时会同时存在网格实例和最大化实例。最大化实例注册得更晚，因此弹窗打开时优先恢复到弹窗内终端；弹窗关闭并注销该实例后，后续恢复会回退到网格实例。

## 边界处理

- 从未有 xterm 获得焦点：不执行任何操作。
- 最后聚焦的 cell 已删除或没有已注册实例：不执行任何操作，也不自动选择其他终端。
- 设置抽屉、搜索框或其他控件获得焦点不会覆盖最后聚焦的 xterm 记录；只有重新切回 `.tg` 页面时才触发恢复。
- 本次不使用 `document.visibilitychange` 作为触发源，避免依赖 Webview 页面可见性事件在不同 VS Code 场景下的表现。

## 验证方式

不新增自动化测试脚本，不执行完整编译。使用现有 TypeScript 检查能力或定点静态核对，确认：

- 新消息类型同时存在于共享类型与 Webview 消费端。
- VS Code 面板激活监听器能够发送消息并在面板释放时注销。
- 普通网格与最大化 xterm 都会上报焦点。
- 没有最后聚焦记录时不会自动聚焦第一个终端。
