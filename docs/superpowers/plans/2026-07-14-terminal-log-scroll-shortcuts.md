# 终端日志顶部与底部快捷操作实施计划

> **供代理执行者使用：** 必须使用 superpowers:executing-plans，按任务逐项实现并在每项完成后检查差异。

**目标：** 在 Grid 单元格和放大终端标题栏中增加日志顶部、底部快捷定位按钮。

**架构：** 两个终端视图分别持有自己的 xterm `Terminal` 实例，因此各组件直接调用实例的 `scrollToTop()` 与 `scrollToBottom()`。图标和翻译继续复用项目现有的集中导出与多语言结构，不扩展跨组件接口。

**技术栈：** React 18、TypeScript、xterm、lucide-react、Tailwind CSS。

## 全局约束

- 同时支持 Grid 单元格标题栏和放大终端标题栏。
- 只改变日志视口，不清空日志、不发送输入、不改变终端状态。
- 不新增自动化测试脚本。
- 不处理代码格式化问题。
- 不执行无必要的全量编译检查。
- 保留工作区中与本功能无关的已有修改。

---

### 任务 1：增加图标与多语言文案

**文件：**

- 修改：`src/webview/components/Icons.tsx`
- 修改：`src/shared/translations.ts`

**接口：**

- 产出：`ScrollToTopIcon` 与 `ScrollToBottomIcon` 图标导出。
- 产出：`scrollToTop` 与 `scrollToBottom` 两个 `TranslationKey`。

- [ ] **步骤 1：导出定位图标**

在 lucide-react 导入中加入 `ArrowUpToLine`、`ArrowDownToLine`，并增加：

```ts
export const ScrollToTopIcon = ArrowUpToLine;
export const ScrollToBottomIcon = ArrowDownToLine;
```

- [ ] **步骤 2：增加英文文案**

在英文翻译对象中增加：

```ts
scrollToTop: 'Scroll to Top',
scrollToBottom: 'Scroll to Bottom',
```

- [ ] **步骤 3：增加中文文案**

在中文翻译对象中增加：

```ts
scrollToTop: '定位到顶部',
scrollToBottom: '定位到底部',
```

- [ ] **步骤 4：定点检查**

运行：

```bash
rg -n "ScrollToTopIcon|ScrollToBottomIcon|scrollToTop|scrollToBottom" src/webview/components/Icons.tsx src/shared/translations.ts
```

预期：两个图标导出存在，两个翻译键在中英文对象中各出现一次。

### 任务 2：Grid 单元格增加快捷定位按钮

**文件：**

- 修改：`src/webview/components/TerminalCell.tsx`

**接口：**

- 消费：`ScrollToTopIcon`、`ScrollToBottomIcon`、`t('scrollToTop')`、`t('scrollToBottom')`。
- 直接操作：`terminalInstance.current: Terminal | null`。

- [ ] **步骤 1：导入图标**

将图标导入扩展为包含 `ScrollToTopIcon` 和 `ScrollToBottomIcon`。

- [ ] **步骤 2：增加定位方法**

在渲染前定义：

```ts
const handleScrollToTop = () => {
  terminalInstance.current?.scrollToTop();
};

const handleScrollToBottom = () => {
  terminalInstance.current?.scrollToBottom();
};
```

- [ ] **步骤 3：在运行控制按钮之前渲染快捷按钮**

```tsx
<Button variant="ghost" size="icon" className="h-7 w-7" onClick={handleScrollToTop} title={t('scrollToTop')}>
  <ScrollToTopIcon size={14} />
</Button>
<Button variant="ghost" size="icon" className="h-7 w-7" onClick={handleScrollToBottom} title={t('scrollToBottom')}>
  <ScrollToBottomIcon size={14} />
</Button>
```

- [ ] **步骤 4：定点检查**

运行：

```bash
rg -n "handleScrollToTop|handleScrollToBottom|ScrollToTopIcon|ScrollToBottomIcon" src/webview/components/TerminalCell.tsx
```

预期：两个方法各调用一次对应 xterm API，两个按钮位于重启按钮之前。

### 任务 3：放大终端增加快捷定位按钮

**文件：**

- 修改：`src/webview/components/MaximizeModal.tsx`

**接口：**

- 消费：`ScrollToTopIcon`、`ScrollToBottomIcon`、`t('scrollToTop')`、`t('scrollToBottom')`。
- 直接操作：`terminalInstance.current: Terminal | null`。

- [ ] **步骤 1：导入共享图标**

从 `./Icons` 导入 `ScrollToTopIcon` 和 `ScrollToBottomIcon`。

- [ ] **步骤 2：增加定位方法**

在渲染前定义：

```ts
const handleScrollToTop = () => {
  terminalInstance.current?.scrollToTop();
};

const handleScrollToBottom = () => {
  terminalInstance.current?.scrollToBottom();
};
```

- [ ] **步骤 3：在搜索按钮之前渲染快捷按钮**

```tsx
<Button variant="ghost" size="icon" className="h-8 w-8" onClick={handleScrollToTop} title={t('scrollToTop')}>
  <ScrollToTopIcon size={16} />
</Button>
<Button variant="ghost" size="icon" className="h-8 w-8" onClick={handleScrollToBottom} title={t('scrollToBottom')}>
  <ScrollToBottomIcon size={16} />
</Button>
```

- [ ] **步骤 4：定点检查**

运行：

```bash
rg -n "handleScrollToTop|handleScrollToBottom|ScrollToTopIcon|ScrollToBottomIcon" src/webview/components/MaximizeModal.tsx
```

预期：两个方法各调用一次对应 xterm API，两个按钮位于搜索按钮之前。

### 任务 4：整体最小验证

**文件：**

- 检查：`src/webview/components/Icons.tsx`
- 检查：`src/shared/translations.ts`
- 检查：`src/webview/components/TerminalCell.tsx`
- 检查：`src/webview/components/MaximizeModal.tsx`

- [ ] **步骤 1：检查目标文件差异**

运行：

```bash
git diff -- src/webview/components/Icons.tsx src/shared/translations.ts src/webview/components/TerminalCell.tsx src/webview/components/MaximizeModal.tsx
```

预期：只有图标、翻译、两个定位方法和四个按钮相关改动，不包含无关重构。

- [ ] **步骤 2：执行现有类型检查**

运行：

```bash
npx tsc --noEmit -p tsconfig.webview.json
```

预期：命令退出码为 0；若出现仓库既有错误，记录并确认与本次改动无关，不扩大修复范围。

- [ ] **步骤 3：检查差异格式错误**

运行：

```bash
git diff --check -- src/webview/components/Icons.tsx src/shared/translations.ts src/webview/components/TerminalCell.tsx src/webview/components/MaximizeModal.tsx
```

预期：无空白错误输出。本步骤只检查改动，不执行格式化。
