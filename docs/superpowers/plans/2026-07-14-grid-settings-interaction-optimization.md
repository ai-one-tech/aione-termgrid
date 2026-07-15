# 网格设置交互优化实施计划

> **执行要求：** 使用 `superpowers:executing-plans` 按任务顺序实施并在检查点核对。根据项目约定，不新增自动化测试脚本、不处理格式化问题、未明确要求时不执行整仓编译检查。

**目标：** 将网格设置改造成每次从 `.tg` 文件加载、保存前完全隔离的草稿编辑区，并补齐抽屉、布局确认、拖动换位和边框颜色预览交互。

**架构：** 插件端增加独立的磁盘配置快照消息，Webview 只用快照初始化设置草稿，不更新主页面配置。设置面板内部维护布局输入和拖动状态，所有更改在收到 `config:saved` 前不进入主页面。

**技术栈：** TypeScript、React 18、VS Code Custom Editor API、YAML、Zod、Tailwind CSS。

## 全局约束

- 所有新增文档和新增说明使用中文。
- 不新增自动化测试脚本。
- 不处理现有代码格式问题。
- 不修改第二层单元格配置抽屉宽度。
- 行列范围为 1–10，单元格总数上限为 100。
- 打开设置不更新主页面，只有保存成功后更新主页面。

---

### 任务一：扩展配置约束与消息类型

**文件：**

- 修改：`src/shared/types.ts`
- 修改：`src/shared/schema.ts`
- 修改：`src/shared/constants.ts`

**产出接口：**

```ts
interface ConfigRequestSavedSnapshotMessage {
  type: 'config:requestSavedSnapshot';
  payload: Record<string, never>;
}

interface ConfigSavedSnapshotMessage {
  type: 'config:savedSnapshot';
  payload: { config: TermGridConfig };
}

interface ConfigSavedSnapshotErrorMessage {
  type: 'config:savedSnapshotError';
  payload: { message: string };
}
```

- [ ] 将三个消息接口分别加入 `WebviewMessage` 与 `ExtensionMessage` 联合类型。
- [ ] 将 `GridLayoutSchema.rows/cols` 最大值改为 10。
- [ ] 将 `TermGridConfigSchema.cells` 最大长度改为 100。
- [ ] 将 `GRID_LIMITS.MAX_ROWS/MAX_COLS/MAX_CELLS` 改为 10、10、100。
- [ ] 定点搜索确认旧的 4 行、4 列和 50 单元格约束没有遗留在共享约束中。

### 任务二：插件端读取磁盘快照

**文件：**

- 修改：`src/extension/providers/termGridEditorProvider.ts`

**消费接口：** `ConfigRequestSavedSnapshotMessage`

**产出接口：** `ConfigSavedSnapshotMessage | ConfigSavedSnapshotErrorMessage`

- [ ] 在 Webview 消息分支中处理 `config:requestSavedSnapshot`。
- [ ] 使用 `vscode.workspace.fs.readFile(document.uri)` 直接读取当前 `.tg` 文件，避免使用 `ConfigManager` 缓存。
- [ ] 将字节内容解码为 UTF-8，使用 `YAML.parse` 和 `TermGridConfigSchema.parse` 校验。
- [ ] 读取成功后只向发起请求的 Webview 返回 `config:savedSnapshot`，不修改 `state.config`，不广播 `config:updated`。
- [ ] 失败时记录错误、调用 `vscode.window.showErrorMessage`，并返回包含可读错误文本的 `config:savedSnapshotError`。
- [ ] 回读分支，确认打开设置不会触发终端重启或主配置更新。

### 任务三：Webview 设置打开与保存边界

**文件：**

- 修改：`src/webview/App.tsx`

**状态：**

```ts
const [settingsConfig, setSettingsConfig] = useState<TermGridConfig | null>(null);
const [isLoadingSettings, setIsLoadingSettings] = useState(false);
```

- [ ] 新增 `handleOpenSettings`：读取中直接返回，否则发送 `config:requestSavedSnapshot`。
- [ ] 收到 `config:savedSnapshot` 后保存 `settingsConfig`、解除读取状态并打开设置抽屉。
- [ ] 收到 `config:savedSnapshotError` 后解除读取状态，不打开抽屉。
- [ ] 将工具栏打开设置回调切换为 `handleOpenSettings`。
- [ ] `SettingsPanel` 改为接收 `settingsConfig`，关闭后清空该快照。
- [ ] 删除 `handleSave` 中发送消息后立即 `setConfig(configToSave)` 的乐观更新，只保留 `config:saved` 消息驱动主页面刷新。
- [ ] 回读 `config:loaded/config:updated/config:saved` 分支，确认现有主页面加载与外部文件更新行为保持不变。

### 任务四：统一右侧抽屉关闭规则和第一层宽度

**文件：**

- 修改：`src/webview/components/ui/sheet.tsx`
- 修改：`src/webview/components/SettingsPanel.tsx`

- [ ] 移除共享 `Sheet` 遮罩层上的关闭点击事件，保留遮罩视觉效果。
- [ ] 保留右上角关闭按钮调用 `onOpenChange(false)`。
- [ ] 第一层设置抽屉使用 `w-[50vw] max-w-none` 覆盖默认宽度限制。
- [ ] 不修改 `CellConfigDrawer` 的 `sm:max-w-md`。
- [ ] 定点搜索所有 `Sheet` 使用点，确认多层右侧抽屉都会继承禁止遮罩关闭规则。

### 任务五：行列输入草稿与确认应用

**文件：**

- 修改：`src/webview/components/SettingsPanel.tsx`
- 修改：`src/shared/translations.ts`

**本地状态：**

```ts
const [draftRows, setDraftRows] = useState(String(config.layout.rows));
const [draftCols, setDraftCols] = useState(String(config.layout.cols));
```

- [ ] 快照或抽屉状态变化时，同步 `localConfig`、`draftRows` 和 `draftCols`，关闭时清理临时状态。
- [ ] 行列输入框绑定字符串草稿，允许空字符串，不再使用 `parseInt(value) || 1`。
- [ ] 新增整数及 1–10 范围校验，非法时显示中文/英文错误文案并禁用“应用布局”。
- [ ] 新增“应用布局”按钮，只有点击后才调用 `updateLayout`。
- [ ] 快速布局继续直接调用 `updateLayout`，并同步两个输入草稿。
- [ ] 布局行列变化时清除不匹配的 `colWidths`、`rowHeights`，保留有效坐标内单元格并清理越界合并区域。
- [ ] 确认输入清空或输入中间值时不会修改 `localConfig.cells`。

### 任务六：设置预览拖动换位

**文件：**

- 修改：`src/webview/components/SettingsPanel.tsx`

**状态与核心逻辑：**

```ts
const [draggedCell, setDraggedCell] = useState<[number, number] | null>(null);
const [dragOverCell, setDragOverCell] = useState<[number, number] | null>(null);

const swapCells = (sourceIndex: number, targetIndex: number) => {
  const cells = [...localConfig.cells];
  [cells[sourceIndex], cells[targetIndex]] = [cells[targetIndex], cells[sourceIndex]];
  setLocalConfig({ ...localConfig, cells });
};
```

- [ ] 仅在非合并模式且源单元格不属于合并区域时设置 `draggable`。
- [ ] `dragStart` 记录源坐标；`dragOver` 只接受未合并目标并阻止默认行为。
- [ ] `drop` 时交换两个数组位置上的完整对象，同一位置不处理。
- [ ] `dragEnd` 清理拖动状态。
- [ ] 拖动源显示半透明，有效目标显示高亮，无效目标不显示可放置反馈。
- [ ] 用拖动标记阻止 `drop` 后的点击事件打开单元格配置抽屉。
- [ ] 合并模式开启、合并源或合并目标三种情况均不能交换。

### 任务七：设置预览边框颜色

**文件：**

- 修改：`src/webview/components/SettingsPanel.tsx`

- [ ] 预览单元格存在 `borderColor` 时设置 `borderColor: cellData.borderColor + '80'`，与主网格一致。
- [ ] 未设置颜色时继续使用 `border-border` 主题类。
- [ ] 合并选择态和拖动目标态拥有更高视觉优先级，不被自定义颜色覆盖。
- [ ] 第二层保存单元格后确认 `updateCell` 更新 `localConfig.cells`，返回第一层立即显示颜色。

### 任务八：文档与逐项验收

**文件：**

- 修改：`README.md`

- [ ] 将 README 中 `layout.rows`、`layout.cols` 的范围更新为 1–10。
- [ ] 定点检查所有功能文件的 diff，确认没有覆盖工作区现有无关改动。
- [ ] 搜索旧限制、遮罩关闭事件、布局输入即时更新逻辑，确认无目标范围内遗留。
- [ ] 核对配置快照从请求、磁盘读取、返回到抽屉初始化的完整链路。
- [ ] 核对保存前主页面不更新、保存成功后主页面更新的完整链路。
- [ ] 按设计文档列出的 10 项场景整理页面级手工验证清单。
- [ ] 如果仓库存在可直接运行的既有相关测试，只运行定点测试；不创建新测试文件。
