# 终端输出清除与统一行缓冲实施计划

> **供执行型 agent 使用：** 必须使用 `superpowers:executing-plans` 按任务顺序执行。步骤使用复选框跟踪。

**目标：** 为整个 grid 增加可配置的统一输出行数限制，并支持清除单个或全部终端输出。

**架构：** TypeScript WebView 与 VS Code 宿主共用 `OutputLineBuffer`，JetBrains 使用同语义 Kotlin 实现；`maxOutputLines` 从配置根节点传到三层缓存和 xterm。清除请求由宿主处理并广播确认，以同步全部面板。

**技术栈：** TypeScript、React 18、xterm.js、VS Code Webview、Kotlin、pty4j、Zod。

## 全局约束

- 全 grid 共用 `maxOutputLines`，默认 5000，范围 100～100000。
- 单条逻辑行最多保留 65536 个 UTF-16 代码单元。
- 不新增自动化测试脚本，不格式化代码，不默认执行完整编译。
- 保留工作区已有的终端尺寸与焦点恢复改动。

---

### 任务 1：统一行缓冲与配置

**文件：**
- 新建：`src/shared/outputLineBuffer.ts`
- 新建：`jetbrains-plugin/src/main/kotlin/org/aione/termgrid/terminal/OutputLineBuffer.kt`
- 修改：`src/shared/schema.ts`
- 修改：`src/shared/types.ts`
- 修改：`src/shared/translations.ts`

**接口：**
- 产出：`new OutputLineBuffer(maxLines)`、`append(data)`、`clear()`、`setMaxLines(maxLines)`、`toString()`。
- 产出：`TermGridConfig.maxOutputLines: number`。

- [ ] **步骤 1：实现固定容量 TypeScript 环形行缓冲**

按 `\n` 切分逻辑行，`\r` 保留但不计行；当前行计入容量；完整行和当前行均执行 65536 长度保护。

- [ ] **步骤 2：实现同语义 Kotlin 行缓冲**

公开 `append`、`clear`、`setMaxLines` 和 `content`，动态缩容只保留尾部。

- [ ] **步骤 3：增加配置字段和中英文文案**

Zod 字段使用 `z.number().int().min(100).max(100000).default(5000)`，消息联合类型增加 `terminal:clear`、`terminal:clearAll`、`terminal:cleared`、`terminal:allCleared`。

- [ ] **步骤 4：定点核对**

使用 `rg` 确认默认值、范围和消息名在共享层唯一且一致。

### 任务 2：宿主缓存和清除链路

**文件：**
- 修改：`src/extension/terminal/ptyManager.ts`
- 修改：`src/extension/providers/termGridEditorProvider.ts`
- 修改：`jetbrains-plugin/src/main/kotlin/org/aione/termgrid/terminal/JetBrainsPtyManager.kt`
- 修改：`jetbrains-plugin/src/main/kotlin/org/aione/termgrid/TermGridFileEditor.kt`

**接口：**
- 消费：`OutputLineBuffer`、`maxOutputLines`。
- 产出：`setMaxOutputLines`、`clearBuffer`、`clearAllBuffers`。

- [ ] **步骤 1：替换 VS Code PTY 输出块数组**

每个 `PtyProcess` 持有行缓冲；PTY 输出调用 `append`；`getBuffer` 调用 `toString`。

- [ ] **步骤 2：VS Code 同步配置并处理清除消息**

配置加载、文档更新和保存后调用 `setMaxOutputLines`；处理两类清除请求并广播确认消息。

- [ ] **步骤 3：替换 JetBrains StringBuilder**

`PtyInstance` 持有 Kotlin 行缓冲，删除 20 万字符截断逻辑。

- [ ] **步骤 4：JetBrains 同步配置并处理清除消息**

从当前配置读取 `maxOutputLines`，处理相同消息并回传相同确认类型。

- [ ] **步骤 5：定点核对**

确认旧的 `MAX_BUFFER_LINES`、`200_000` 和 Kotlin 字符截断均不再用于 grid 回放缓存。

### 任务 3：WebView 缓冲、设置和清除交互

**文件：**
- 修改：`src/webview/App.tsx`
- 修改：`src/webview/components/SettingsPanel.tsx`
- 修改：`src/webview/components/FloatingToolbar.tsx`
- 修改：`src/webview/components/TerminalGrid.tsx`
- 修改：`src/webview/components/TerminalCell.tsx`
- 修改：`src/webview/components/MaximizeModal.tsx`
- 修改：`src/webview/components/Icons.tsx`

**接口：**
- 消费：`OutputLineBuffer`、`config.maxOutputLines`、四类清除消息。
- 产出：`onClear(cellId)`、`onClearAll()` 和清除按钮。

- [ ] **步骤 1：替换 WebView 字符串回放缓存**

`terminalData` 保存 `OutputLineBuffer`；收到数据增量追加；终端引用注册时使用 `toString()` 回放；配置变化时统一 `setMaxLines`。

- [ ] **步骤 2：接入宿主确认消息**

收到 `terminal:cleared` 时清目标缓存和全部对应 xterm；收到 `terminal:allCleared` 时清全部 grid 缓存与引用。

- [ ] **步骤 3：增加设置项**

在启动延迟后增加数值输入框，范围 100～100000，空值暂回退 5000，随配置保存。

- [ ] **步骤 4：增加单个与全部清除按钮**

终端标题栏按钮发送 `terminal:clear`；顶部按钮发送 `terminal:clearAll`；两者均不改变运行状态。

- [ ] **步骤 5：统一 xterm scrollback**

`TerminalCell` 与 `MaximizeModal` 初始化和运行中更新都使用 `maxOutputLines`，不破坏现有焦点注册。

### 任务 4：验证与交付

**文件：**
- 核对以上全部修改文件。

- [ ] **步骤 1：静态检查关键链路**

使用 `rg` 检查配置字段、消息名、缓冲接口和旧容量常量。

- [ ] **步骤 2：检查差异**

运行 `git diff --check`，再逐文件审阅 `git diff`，确认没有带入无关改动或覆盖已有修改。

- [ ] **步骤 3：按约束交付**

不执行格式化，不创建测试脚本；汇报未进行页面级运行验证。

