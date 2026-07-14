# 终端日志顶部与底部快捷操作设计

## 背景

TermGrid 的终端日志由 xterm 渲染。日志较长时，用户需要通过滚动条定位到历史日志顶部或最新日志底部，操作成本较高。

本功能在 Grid 单元格标题栏和放大终端标题栏中提供“定位到顶部”和“定位到底部”两个快捷按钮。

## 功能范围

- Grid 单元格标题栏显示两个快捷按钮。
- 放大终端标题栏显示相同的两个快捷按钮。
- “定位到顶部”按钮调用当前视图 xterm 实例的 `scrollToTop()`。
- “定位到底部”按钮调用当前视图 xterm 实例的 `scrollToBottom()`。
- 操作只改变日志视口位置，不清空日志、不发送终端输入，也不改变终端运行状态。

## 交互设计

- 使用 `ArrowUpToLine` 表示定位到顶部。
- 使用 `ArrowDownToLine` 表示定位到底部。
- Grid 单元格中的两个按钮放在重启、停止、放大按钮之前。
- 放大终端中的两个按钮放在搜索按钮之前。
- 按钮沿用现有标题栏图标按钮的尺寸、`ghost` 样式和悬停反馈。
- 按钮通过 `title` 提供中英文提示，文案分别为“定位到顶部 / Scroll to Top”和“定位到底部 / Scroll to Bottom”。

## 代码边界

- `src/webview/components/Icons.tsx`：导出顶部和底部定位图标。
- `src/shared/translations.ts`：增加两个多语言文案键。
- `src/webview/components/TerminalCell.tsx`：增加 Grid 单元格日志定位方法与按钮。
- `src/webview/components/MaximizeModal.tsx`：增加放大终端日志定位方法与按钮。

两个视图分别持有独立的 xterm 实例，因此按钮直接操作所属组件中的 `terminalInstance`，不扩展跨组件引用接口。

## 边界处理

- xterm 实例尚未初始化或已经销毁时，点击操作直接返回，不抛出异常。
- 当前已经位于顶部或底部时，重复点击保持当前位置。
- 日志不足一屏时，两个操作均保持正常且不产生副作用。

## 验证方式

- 检查两个视图的按钮位置、图标与中英文悬停提示。
- 检查两个按钮分别调用当前 xterm 实例的 `scrollToTop()` 和 `scrollToBottom()`。
- 使用项目现有的最小类型检查验证 TypeScript 接口与翻译键。
- 不新增自动化测试脚本，不执行代码格式化，也不做无必要的全量编译检查。
