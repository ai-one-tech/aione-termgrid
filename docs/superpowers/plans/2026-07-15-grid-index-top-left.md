# 设置网格序号左上角固定实施计划

> **执行要求：** 必须使用 `superpowers:subagent-driven-development`（推荐）或 `superpowers:executing-plans` 按任务逐项实施。所有步骤使用复选框跟踪。

**目标：** 将设置弹窗中每个实际渲染 Grid 的序号固定到左上角，并删除目前居中及左下角的序号显示。

**架构：** 仅调整 `SettingsPanel` 中网格单元格的 JSX 渲染结构。复用现有 `cellIndex` 和 `getMergedCellIndices` 计算显示内容，通过单元格已有的 `relative` 定位上下文增加一个左上角绝对定位层，不改变任何数据或交互逻辑。

**技术栈：** TypeScript、React 18、Tailwind CSS。

## 全局约束

- 所有新增文档和说明使用中文。
- 普通单元格左上角显示单个序号。
- 合并单元格左上角显示完整覆盖范围，例如 `1, 2, 3, 4`。
- 删除目前位于内容区中间和左下角的序号显示。
- 标题继续居中，不修改配置图标、边框颜色、点击、拖动和合并交互。
- 不新增自动化测试脚本。
- 不执行完整编译检查，也不处理格式化问题。

---

### 任务一：调整设置网格的序号渲染位置

**文件：**

- 修改：`src/webview/components/SettingsPanel.tsx:650-692`

**接口：**

- 消费：`cellIndex: number`、`mergedStart: MergedCell | undefined`、`getMergedCellIndices(merged: MergedCell): string`
- 产出：左上角唯一序号文本；普通单元格为单个序号，合并单元格为完整覆盖范围

- [x] **步骤 1：确认修改前的旧序号基线**

运行：

```bash
sed -n '645,700p' src/webview/components/SettingsPanel.tsx
```

预期：普通模式标题下方存在 `{cellIndex}`；合并模式内容区中间存在 `{cellIndex}`；合并单元格左下角存在 `getMergedCellIndices(mergedStart)`。

- [x] **步骤 2：增加左上角唯一序号层并删除旧显示**

在单元格内容之前增加：

```tsx
<span className="absolute top-1 left-1 text-[10px] text-muted-foreground">
  {mergedStart ? getMergedCellIndices(mergedStart) : cellIndex}
</span>
```

将内容容器保留为标题展示：

```tsx
{!mergeMode && (
  <div className="flex flex-col items-center gap-1 w-full px-2">
    <span
      className="text-xs font-medium text-foreground truncate w-full text-center px-1"
      title={cellData?.title || `Terminal ${cellIndex}`}
    >
      {cellData?.title || `Terminal ${cellIndex}`}
    </span>
  </div>
)}
```

同时删除原有合并单元格左下角覆盖范围节点。右上角配置图标保持原样。

- [x] **步骤 3：定点检查新旧序号结构**

运行：

```bash
rg -n "absolute top-1 left-1|mergedStart \? getMergedCellIndices\(mergedStart\) : cellIndex|absolute bottom-1 left-1" src/webview/components/SettingsPanel.tsx
```

预期：命中新左上角定位层与普通/合并内容选择表达式，不再命中 `absolute bottom-1 left-1`。

- [x] **步骤 4：回读目标 JSX 和补丁边界**

运行：

```bash
sed -n '645,700p' src/webview/components/SettingsPanel.tsx
git diff -- src/webview/components/SettingsPanel.tsx
```

预期：本任务新增差异仅涉及网格序号渲染，现有用户改动保持不变；标题仍居中，配置图标和事件处理未修改。

- [x] **步骤 5：检查补丁文本完整性**

运行：

```bash
git diff --check -- src/webview/components/SettingsPanel.tsx docs/superpowers/plans/2026-07-15-grid-index-top-left.md
```

预期：命令退出码为 `0`，没有补丁文本错误。该命令不编译项目，也不处理格式化。
