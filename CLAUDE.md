# TermGrid AiOne - 以网格批量管理多个终端的编辑器插件
TypeScript + React 18 + xterm.js 6 + node-pty + Vite 5 + Tailwind 3 + zod + yaml（VS Code / JetBrains / OpenIDEA 三端）

<directory>
src/ - VS Code 插件源码（3 个子目录：extension 宿主、shared 共享类型与 schema、webview React UI）
openidea/ - OpenIDEA 插件（1 个子目录：termgrid；wasm 左侧工具窗 + web 自定义编辑器）
jetbrains-plugin/ - JetBrains 插件，Gradle 构建，复用 `dist/` 的 webview
docs/ - 设计与实施计划（superpowers/specs、superpowers/plans）
media/ - 图标资源
scripts/ - 发布脚本 release.sh（一键打包 vsix、JetBrains zip、OpenIDEA .oiplugin；`--only-openidea` 仅打包 OpenIDEA）
.github/ - CI 工作流
</directory>

<config>
package.json - VS Code 插件清单与全部 npm 脚本（含 build:openidea、typecheck:openidea）
vite.config.mts - 构建 VS Code/JetBrains 共用的 webview 到 dist/
tsup.config.mts - 构建 extension 宿主
vitest.config.mts - 测试范围：src 与 openidea/*/web-src
tailwind.config.js - 三端共用的 Tailwind 配置
</config>

三端共用 `src/webview` 的 App，通过 `HostBridge`（`src/webview/lib/bridge.ts`）接宿主。
新增一端 = 实现 `HostBridge`，不改 UI。

[PROTOCOL]: Update this header on change, then check CLAUDE.md
