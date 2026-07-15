# 设置弹窗网格预览 16:10 自适应实施计划

> **执行要求：** 必须使用 `superpowers:subagent-driven-development`（推荐）或 `superpowers:executing-plans` 按任务逐项实施。所有步骤使用复选框跟踪。

**目标：** 将设置弹窗中的网格预览改为整体固定 `16:10`，并让内部单元格按当前行列数自动等分可用空间。

**架构：** 仅修改 `SettingsPanel` 的预览网格样式。容器使用浏览器原生 `aspect-ratio` 确定高度，行列轨道使用 CSS Grid 的 `minmax(0, 1fr)` 自动分配，不增加 JavaScript 尺寸状态，也不修改配置和交互数据流。

**技术栈：** TypeScript、React 18、CSS Grid、Tailwind CSS。

## 全局约束

- 所有新增文档和说明使用中文。
- 不修改 tg 主页面、`.tg` 配置结构和设置弹窗宽度。
- 不修改合并、拖动、边框颜色、点击配置和保存逻辑。
- 不修改单元格标题字号和内容截断规则。
- 不新增自动化测试脚本。
- 不处理格式化问题。
- 不执行无明确要求的完整编译检查。

---

### 任务一：设置预览网格改为 16:10 自适应布局

**文件：**

- 修改：`src/webview/components/SettingsPanel.tsx:577-584`

**接口：**

- 消费：`localConfig.layout.cols: number`、`localConfig.layout.rows: number`
- 产出：整体宽高比为 `16 / 10`、内部轨道按行列数等分的 CSS Grid 预览

- [ ] **步骤 1：确认修改前固定尺寸基线**

运行：

```bash
rg -n 'min-w-max|repeat\(\$\{localConfig\.layout\.(cols|rows)\}, 100px\)' src/webview/components/SettingsPanel.tsx
```

预期：命中预览容器的 `min-w-max`、固定 `100px` 列和固定 `100px` 行，证明当前实现尚未满足设计。

- [ ] **步骤 2：实现最小布局修改**

将预览网格改为：

```tsx
<div
  className="grid w-full"
  style={{
    aspectRatio: '16 / 10',
    gridTemplateColumns: `repeat(${localConfig.layout.cols}, minmax(0, 1fr))`,
    gridTemplateRows: `repeat(${localConfig.layout.rows}, minmax(0, 1fr))`,
    gap: '8px',
  }}
>
```

该修改只替换容器尺寸和轨道定义，保留下方单元格渲染、合并跨度、拖动事件、点击事件和颜色样式代码原样不动。

- [ ] **步骤 3：定点验证自适应规则**

运行：

```bash
rg -n "aspectRatio: '16 / 10'|minmax\(0, 1fr\)|min-w-max|100px" src/webview/components/SettingsPanel.tsx
```

预期：命中一个 `aspectRatio: '16 / 10'` 和两个 `minmax(0, 1fr)`；预览区域不再命中 `min-w-max` 或固定 `100px` 轨道。

- [ ] **步骤 4：回读交互代码边界**

运行：

```bash
git diff -- src/webview/components/SettingsPanel.tsx
```

预期：本任务新增 diff 只包含预览容器的 class、宽高比、列轨道和行轨道；现有其他未提交改动保持不变。

- [ ] **步骤 5：检查补丁文本完整性**

运行：

```bash
git diff --check -- src/webview/components/SettingsPanel.tsx
```

预期：命令退出码为 `0`，没有补丁文本错误。该命令不编译项目，也不处理格式化。

- [ ] **步骤 6：提交功能修改**

```bash
git add src/webview/components/SettingsPanel.tsx
git commit -m "feat: 设置网格预览使用 16:10 自适应布局"
```

提交前检查暂存内容，确保提交只包含本任务对预览布局的修改；如果该文件中已有用户未提交改动，禁止直接整文件暂存，改为保留工作区并向用户说明无法安全独立提交。
