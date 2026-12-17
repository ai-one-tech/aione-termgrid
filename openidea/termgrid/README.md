# TermGrid for OpenIDEA

把 `.tg` 文件作为终端网格打开。每个终端可设置工作目录、环境变量、环境变量文件和启动命令，
支持合并行列、拖动分隔条调整大小。界面与 VS Code 版相同，`.tg` 文件格式互通。
远程开发场景请使用专用版 [aione-cli](https://github.com/ai-one-tech/aione-cli)：本地优先的 CLI 会话与任务管理服务，通过 Web 控制台管理 Shell 动作、PM2 进程与 TermGrid 运行日志。
左侧工具栏另有 **TermGrid** 工具窗，列出项目根 `.term-grid/*.tg`，可新建、打开和刷新配置。

## 构建与加载

```bash
# 仓库根目录
npm install
npm run build:openidea                         # 构建页面到 openidea/termgrid/web/
npm run build:openidea-wasm                    # 构建工具窗到 openidea/termgrid/dist/plugin.wasm
cargo install --locked --git https://github.com/l0ng-ai/openidea ide-host --bin openidea-plugin

cd openidea/termgrid
openidea-plugin check                          # 按安装规则校验并列出将请求的权限
openidea-plugin link                           # 链接到 IDE（从源码运行的 IDE 需先设置 OPENIDEA_PLUGINS_DIR）
```

`build:openidea-wasm` 需要 Rust 工具链；缺少 `wasm32-wasip2` 时 `openidea-plugin build` 会通过 rustup 自动安装。

然后在 **设置 › 插件** 的「为开发而链接」中选中 TermGrid，点 **查看权限…**：
`project.read` 是固定的（列表与打开配置），至少再授权一个本机 shell
（macOS 默认 `process:zsh`，Linux 默认 `process:bash`，Windows 默认 `process:pwsh`）。
新建配置还需要可选的 `project.write`；拒绝时只提示，不影响浏览和打开。
改动后重新执行上面两条构建命令，再点 **从磁盘重新加载**。

开发：`npm test`、`npm run typecheck:openidea`、`cd openidea/termgrid && cargo test`。

## 发布

打包签名、插件市场登记与 CI 接入见 [PUBLISHING.md](./PUBLISHING.md)。

## 行为差异（相对 VS Code 版）

| 项目 | OpenIDEA 版 |
| --- | --- |
| 入口 | 左侧工具栏的 TermGrid 工具窗列出 `.term-grid/*.tg`；点击条目打开编辑器。VS Code 的「重启/停止」按钮在侧栏不存在，启动与停止都在编辑器工具栏 |
| 启动 | 打开文件后不自动启动终端；点击格子上的启动按钮逐个启动，或用工具栏「全部重启」按 `order` 与 `delay` 排队启动全部 |
| 工作目录 | 相对项目根；终端内用 `cd` 进入，启动后会 `clear` |
| 环境变量 | 终端内用 `export` 注入，可覆盖 `PATH`；`envFiles` 按 `k=v` 逐行读取 |
| 保存 | 写入编辑器缓冲区（可撤销），再用 Cmd/Ctrl+S 落盘 |
| 另存为 | 使用 IDE 的保存对话框 |
| 终端数量 | 每个插件同时最多 8 个 PTY，超出的格子显示启动失败 |
| Windows | 仅支持 PowerShell（`pwsh`、`powershell`），不支持 `cmd.exe` |
