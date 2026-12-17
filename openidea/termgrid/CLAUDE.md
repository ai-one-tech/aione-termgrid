# openidea/termgrid/
> L2 | Parent: /CLAUDE.md

OpenIDEA 插件，有两部分：
- 左侧工具窗 `grids`：由 wasm 代码渲染（`src/lib.rs`），列出项目根 `.term-grid/*.tg`，提供新建、刷新。
- `.tg` 编辑器：纯网页（`web-src/`），复用 `src/webview` 的 App，只替换宿主：`TermGridHost` 取代 VS Code 的 extension host。

## 数据流
`.tg`（YAML）经 `window.openidea.document` 读写；终端经 `pty-*` 消息由 IDE 起 PTY；二者都只发生在页面内。
工具窗不读写文件内容：它用 `project.find_files` 列表、`host::open_location` 打开、`project.write_file` 新建。
工具窗与编辑器页面之间没有消息通道；启动/停止只在编辑器内完成。

## 成员
plugin.toml: 插件清单，声明 `*.tg` 自定义编辑器、左侧视图 `grids`、`wasm`、`engines.openidea ^1.3` 与权限
Cargo.toml: 工具窗的 Rust crate（wasm32-wasip2），依赖 openidea-plugin SDK
src/lib.rs: `Views` 实现；`grids` 的渲染、新建/刷新事件与 `.tg` 模板
README.md: 构建、链接、授权步骤，以及与 VS Code 版的行为差异表
PUBLISHING.md: 发布说明；密钥、构建、签名打包、市场登记、CI 接入与换钥撤销流程
icon.svg: 插件图标（≤16 KiB，无脚本）；同时用于左侧工具栏。单色 `#6c707e`，IDE 转成 `currentColor` 随主题着色
vite.config.mts: 把 `web-src` 构建到 `web/`；用 `@shared/@extension/@webview` 别名指向仓库根 `src/`，内联 Tailwind 配置
tsconfig.json: 继承根配置，只覆盖本页面与它引用的 `src/shared`、`src/webview`、`executionQueue.ts`
web-src/index.html: Vite 入口页
web-src/main.tsx: 挂载点；把 `data-theme` 镜像成 body 的 `jb-light/jb-dark` 类；无 `window.openidea` 时显示提示
web-src/Root.tsx: 组合共享 App 与提示条，订阅 TermGridHost 的提示
web-src/NoticeBanner.tsx: 显示文档解析与保存错误的提示条
web-src/openidea-theme.css: 用 `--openidea-*` 填共享 UI 读取的 `--vscode-*` 输入变量，并含提示条样式；与加载顺序无关
web-src/host/openidea.d.ts: `window.openidea` 的类型边界
web-src/host/ptyClient.ts: `pty-*` 协议编解码；每块输出消费后才回 `pty-ack`
web-src/host/shellScript.ts: 纯函数；生成 shell 候选表与启动输入（cwd、env、envFiles、命令）
web-src/host/termGridHost.ts: `HostBridge` 实现；管理文档、会话、shell 回退、启动队列与尺寸同步
web-src/host/shellScript.test.ts: shellScript 的单元测试
web-src/host/termGridHost.test.ts: 用假的 `window.openidea` 驱动 TermGridHost 的测试
web/: 页面构建产物，已在 `.gitignore`，不提交
dist/plugin.wasm: 工具窗构建产物，已在 `.gitignore`，不提交；`openidea-plugin build` 生成
target/: Rust 构建目录，已在 `.gitignore`

## 约束
- 工具窗需要 `project.read`（列表与打开）；新建需要可选的 `project.write`，拒绝时只提示，不影响浏览。
- 打开 `.tg` 不自动启动任何终端；用户点击格子上的启动按钮（或工具栏「全部重启」）才开始。
- PTY 的 cwd 固定为项目根，页面不能指定；cwd 靠 shell 内的 `cd` 实现。
- 窗口没有本地项目根（如打开远程文件）时，宿主返回 `no project in this window` 并拒绝起 PTY；页面据此提示「请在本地打开项目文件夹」，不再误报 shell 授权。
- 宿主拒绝替换已有环境变量（含 `PATH`），所以 env 靠 shell 内的 `export` 实现。
- 每个插件最多 8 个 PTY 会话，超出的格子显示启动失败。
- 卸载页面会杀掉全部 PTY；输出缓冲在页面内，重载即丢失。
- 保存只改编辑器缓冲区，文件落盘由 IDE 的保存（Cmd/Ctrl+S）完成。
- 工具窗与编辑器页面互不通信：侧栏不能重启终端，也不显示运行状态。

[PROTOCOL]: Update this header on change, then check CLAUDE.md
