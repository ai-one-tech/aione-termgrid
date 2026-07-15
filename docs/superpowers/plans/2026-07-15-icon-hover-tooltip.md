# 图标按钮悬停提示实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**目标：** 为 TermGrid 页面顶部工具栏、终端卡片标题栏和放大弹窗标题栏的图标按钮增加统一的可视 Tooltip。

**架构：** 新增无第三方依赖的轻量 `Tooltip` 包装组件，通过 CSS `group-hover` 与 `group-focus-within` 控制显示。三个现有工具栏只负责传入翻译后的文案和显示方向，按钮事件逻辑保持不变。

**技术栈：** React、TypeScript、Tailwind CSS、现有 `Button` 与翻译系统。

## 全局约束

- 不新增第三方依赖。
- 不改变按钮位置、图标、尺寸、颜色和点击行为。
- Tooltip 支持鼠标悬停与键盘聚焦。
- 图标按钮使用与 Tooltip 文案一致的 `aria-label`，并移除重复的原生 `title`。
- 不新增自动化测试脚本，不执行格式化，不进行无明确必要的全量编译。
- 保留共享工作区中的其他未提交改动。

---

### 任务 1：实现通用 Tooltip 组件

**文件：**

- 新建：`src/webview/components/ui/tooltip.tsx`

**接口：**

- 输入：`content: string`、`children: React.ReactNode`、`side?: 'top' | 'bottom' | 'left' | 'right'`
- 输出：可包裹任意图标按钮的 `Tooltip` React 组件。

- [x] **步骤 1：新增 Tooltip 组件**

组件使用相对定位容器包装触发元素；提示层使用绝对定位、`pointer-events-none`、`opacity` 与 `visibility` 控制显示，并为四个方向提供固定的定位类。

```tsx
interface TooltipProps {
  content: string;
  children: React.ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
}

export const Tooltip: React.FC<TooltipProps> = ({ content, children, side = 'bottom' }) => {
  if (!content) return <>{children}</>;

  return (
    <span className="group/tooltip relative inline-flex">
      {children}
      <span role="tooltip" className={tooltipClassName(side)}>
        {content}
      </span>
    </span>
  );
};
```

- [x] **步骤 2：定点检查组件约束**

运行：

```bash
rg -n "group-hover/tooltip|group-focus-within/tooltip|pointer-events-none|role=\"tooltip\"" src/webview/components/ui/tooltip.tsx
```

预期：四项关键实现均可检索到。

### 任务 2：补齐 Tooltip 多语言文案

**文件：**

- 修改：`src/shared/translations.ts`

**接口：**

- 输出：`reloadWebview` 与 `searchTerminal` 两个 `TranslationKey`。

- [x] **步骤 1：增加英文和中文文案**

```ts
reloadWebview: 'Reload Webview (Dev)',
searchTerminal: 'Search Terminal (Ctrl+F)',
```

```ts
reloadWebview: '重新加载 Webview（开发模式）',
searchTerminal: '搜索终端（Ctrl+F）',
```

- [x] **步骤 2：检查双语键一致**

运行：

```bash
rg -n "reloadWebview|searchTerminal" src/shared/translations.ts
```

预期：两个键在英文和中文区域各出现一次。

### 任务 3：接入三处图标工具栏

**文件：**

- 修改：`src/webview/components/FloatingToolbar.tsx`
- 修改：`src/webview/components/TerminalCell.tsx`
- 修改：`src/webview/components/MaximizeModal.tsx`

**接口：**

- 消费：`Tooltip`、现有翻译函数 `t` 以及任务 2 新增的翻译键。
- 输出：三处工具栏中带可视 Tooltip 和 `aria-label` 的图标按钮。

- [x] **步骤 1：接入页面顶部工具栏**

用 `Tooltip` 分别包装开发模式重载、全部重启、全部清除输出、全部停止、另存为和设置按钮。顶部工具栏使用 `side="bottom"`，按钮的 `aria-label` 与传入 Tooltip 的文案相同。

```tsx
<Tooltip content={t('restart')} side="bottom">
  <Button aria-label={t('restart')} variant="ghost" size="icon" onClick={onRestartAll}>
    <RefreshIcon size={14} className="text-green-500" />
  </Button>
</Tooltip>
```

- [x] **步骤 2：接入终端卡片标题栏**

用 `Tooltip` 包装定位顶部、定位底部、重启、清除输出、条件显示的停止和放大按钮。卡片右侧按钮使用 `side="bottom"`，不改动现有 handler。

```tsx
<Tooltip content={t('scrollToTop')} side="bottom">
  <Button aria-label={t('scrollToTop')} variant="ghost" size="icon" className="h-7 w-7" onClick={handleScrollToTop}>
    <ScrollToTopIcon size={14} />
  </Button>
</Tooltip>
```

- [x] **步骤 3：接入放大弹窗标题栏**

用 `Tooltip` 包装清除输出、定位顶部、定位底部和搜索按钮。弹窗按钮使用 `side="bottom"`，搜索按钮继续保留选中状态变体。

```tsx
<Tooltip content={t('searchTerminal')} side="bottom">
  <Button
    aria-label={t('searchTerminal')}
    variant={showSearch ? 'secondary' : 'ghost'}
    size="icon"
    className="h-8 w-8"
    onClick={() => setShowSearch(!showSearch)}
  >
    <Search className="w-4 h-4" />
  </Button>
</Tooltip>
```

- [x] **步骤 4：确认原生提示已移除且事件未改变**

运行：

```bash
rg -n "title=|aria-label=|<Tooltip" src/webview/components/FloatingToolbar.tsx src/webview/components/TerminalCell.tsx src/webview/components/MaximizeModal.tsx
```

预期：目标图标按钮均有 `Tooltip` 和 `aria-label`，不再使用 `title`；状态圆点和终端标题等非图标元素可保留原生 `title`。

### 任务 4：最终定点验证

**文件：**

- 检查：`src/webview/components/ui/tooltip.tsx`
- 检查：`src/shared/translations.ts`
- 检查：`src/webview/components/FloatingToolbar.tsx`
- 检查：`src/webview/components/TerminalCell.tsx`
- 检查：`src/webview/components/MaximizeModal.tsx`

- [x] **步骤 1：检查补丁健康度**

运行：

```bash
git diff --check -- src/webview/components/ui/tooltip.tsx src/shared/translations.ts src/webview/components/FloatingToolbar.tsx src/webview/components/TerminalCell.tsx src/webview/components/MaximizeModal.tsx
```

预期：退出码为 0，无输出。

- [x] **步骤 2：回读需求覆盖范围**

逐项确认顶部工具栏、终端卡片、放大弹窗均接入 Tooltip；Tooltip 支持 hover 与 focus；文案支持中英文；按钮点击回调没有变化。

- [ ] **步骤 3：提交实现**

仅在用户明确需要提交时执行：

```bash
git add src/webview/components/ui/tooltip.tsx src/shared/translations.ts src/webview/components/FloatingToolbar.tsx src/webview/components/TerminalCell.tsx src/webview/components/MaximizeModal.tsx
git commit -m "feat: 为图标按钮增加悬停提示"
```
