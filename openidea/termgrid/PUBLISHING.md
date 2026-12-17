# TermGrid for OpenIDEA 发布说明

OpenIDEA 插件以**插件包** `.oiplugin` 分发。`.oiplugin` 是 zip；用发布者密钥签名后，IDE 能确认发布者，并检测发布后是否被改动。
本仓库的 OpenIDEA 插件位于 `openidea/termgrid/`。它由左侧工具窗的 WASM 组件（`dist/plugin.wasm`）和 web 自定义编辑器组成。

| 项 | 值 |
| --- | --- |
| 插件 id | `aione.termgrid` |
| 发布者 id | `aione`（必须等于插件 id 前缀） |
| 清单 | `openidea/termgrid/plugin.toml` |
| 页面产物 | `openidea/termgrid/web/`，由 `npm run build:openidea` 生成 |
| WASM 产物 | `openidea/termgrid/dist/plugin.wasm`，由 `npm run build:openidea-wasm` 生成 |
| 发布者密钥 | 仓库根 `acme.key`；`.gitignore` 已忽略，禁止提交 |

> 密钥文件名不是发布者 id。发布者 id 只由 `pack --publisher` 传入，并必须与插件 id 前缀一致。

## 前置条件

安装命令行工具：

```bash
cargo install --locked --git https://github.com/l0ng-ai/openidea ide-host --bin openidea-plugin
openidea-plugin --version   # 本仓库验证于 0.1.59（插件 API 1.22.0）
```

每个发布者只创建一次密钥：

```bash
openidea-plugin keygen acme.key
```

`keygen` 打印公钥，且不覆盖已有文件。保管好 `acme.key`：持有它就能以 `aione` 身份发布。
公钥登记到插件市场索引。新克隆的仓库没有这把密钥；向维护者索取，或重新生成并登记新公钥。

## 常用命令

以下命令除标注外都在仓库根执行。

| 用途 | 命令 |
| --- | --- |
| **一键打包**（构建、自检、签名、校验、SHA-256） | `npm run package:openidea` |
| 构建页面 | `npm run build:openidea` |
| 构建 WASM | `npm run build:openidea-wasm` |
| 类型检查 | `npm run typecheck:openidea` |
| 单元测试 | `npm test` |
| 校验插件目录 | `npm run check:openidea` |
| 链接到 IDE 调试 | `npm run link:openidea` |
| 取消链接 | `openidea-plugin unlink` |
| 列出已链接目录 | `openidea-plugin links` |
| 打包并签名 | `npm run package:openidea`（等价于 `cd openidea/termgrid && openidea-plugin pack . --key ../../acme.key --publisher aione --out ../../aione.termgrid-<version>.oiplugin`） |
| 校验插件包 | `openidea-plugin check aione.termgrid-0.1.0.oiplugin` |
| 计算 SHA-256 | `shasum -a 256 aione.termgrid-0.1.0.oiplugin` |
| 生成自建市场索引 | `openidea-plugin index market/ --publisher aione --name "AiOne" --key acme.key` |

打包前必须先构建页面和 WASM。`pack` 只收集磁盘上已存在的文件，它不会替你构建。`npm run package:openidea` 已按顺序完成这些步骤。
`pack --out` 必须是文件路径，不能是目录。脚本把产物写到仓库根，该位置已被 `.gitignore` 忽略。
密钥路径默认 `acme.key`，可用环境变量 `OPENIDEA_KEY_FILE` 覆盖。

`check` 会列出插件将请求的权限。本插件请求 `process:<shell>` 与 `clipboard`，全部为可选。

链接调试时，从源码运行的 IDE 需要先设置 `OPENIDEA_PLUGINS_DIR`。在 **设置 › 插件** 的「为开发而链接」中选中 TermGrid，再点「从磁盘重新加载」。改动后先重新运行 `npm run build:openidea`。

## 发布流程

1. **改版本与说明**：编辑 `openidea/termgrid/plugin.toml` 的 `version` 与 `change-notes`。两者会进入市场索引与安装界面。
2. **一键打包**：运行 `npm run package:openidea`。脚本依次执行 `build:openidea`、`build:openidea-wasm`、`typecheck:openidea`、`npm test`、目录 `check`、签名 `pack`、包 `check`，并打印 SHA-256。下面第 3–5 步是它的手动展开。
3. **目录校验**：运行 `cd openidea/termgrid && openidea-plugin check`，必须输出 `ok`。
4. **签名打包**：运行 `openidea-plugin pack . --key ../../acme.key --publisher aione`，产出 `aione.termgrid-<version>.oiplugin`。
5. **包校验**：运行 `openidea-plugin check aione.termgrid-<version>.oiplugin`，必须输出 `ok`。
6. **上传 Release**：把 `.oiplugin` 附到 GitHub Release，记录 SHA-256。
7. **登记市场**：向登记仓库 `l0ng-ai/openidea-plugins` 开 pull request，见下节。
8. **等待合并**：登记仓库 CI 下载包、校验 SHA-256、用最新 OpenIDEA release 运行 `check`、用发布者公钥验证签名。OpenIDEA 的 `plugins-index.yml` 在一小时内把结果合并进 release 的 `plugins-index.json`。
9. **回验安装**：IDE 每天读取一次索引。也可在 **设置 › 插件** 齿轮菜单点「重新扫描插件」立即读取。安装 TermGrid，并打开一个 `.tg` 文件。

签名覆盖插件 id、版本和包摘要。摘要对清单与包内文件（路径和内容，排序后）计算 BLAKE3。
签名后改动包内任何文件都会使签名失效。此时只能重新打包。
IDE 安装时最多解包 10,000 个条目、512 MiB。本包约 342 KiB。

## 市场登记

首次发布，在登记仓库添加 `publishers/aione.toml`：

```toml
name = "AiOne"
owners = ["<GitHub 账号>"]
keys = ["<keygen 打印的公钥>"]
revoked-keys = []
```

每次发版，在 `plugins/aione.termgrid.toml` 增加一个版本表：

```toml
repository = "https://github.com/<owner>/<repo>"

[[versions]]
version = "0.1.0"
package = "https://github.com/<owner>/<repo>/releases/download/v0.1.0/aione.termgrid-0.1.0.oiplugin"
sha256 = "<包文件的 SHA-256>"
```

- 旧 IDE 需要的旧版本要保留。索引对每种插件 API 要求只保留最新的一个版本；IDE 安装它能加载的最新版本。
- 删除插件包文件即下架。已安装的副本继续可用。
- 图标由 `plugin.toml` 的 `icon` 指向，上限 16 KiB，必须是 SVG。索引生成时与 IDE 显示前都会净化图标。
- 登记文件格式以登记仓库 README 为准。

## CI

`.github/workflows/release.yml` 已包含 OpenIDEA 步骤，与三端发布在同一个 release job 中。

- 触发：`v*` tag 推送，或手动触发时勾选 `package_openidea`。
- 步骤：安装 `wasm32-wasip2` 目标，安装并缓存 `openidea-plugin` 0.1.59，然后执行 `scripts/release.sh --only-openidea`。
- 密钥：把 `acme.key` 的全部内容存入仓库 Secret `OPENIDEA_KEY`。缺少该 Secret 时步骤直接失败。密钥只写入临时目录，步骤结束即删除。
- 产物：`aione.termgrid-<version>.oiplugin` 自动附到 GitHub Release。
- SHA-256：写入 Release 说明（「OpenIDEA plugin」小节，位于自动生成的更新日志之前），同时写入该次运行的 Summary。
- 升级 CLI：同步修改工作流中的 `v0.1.59`（`--tag` 与缓存 key 两处）。

CI 不上传市场。向登记仓库 `l0ng-ai/openidea-plugins` 提 pull request 仍按版本手动完成，SHA-256 取自 Release 说明。

## 更换与撤销密钥

```bash
openidea-plugin keygen acme-2026.key
openidea-plugin endorse "<新公钥>" --key acme.key --publisher aione
```

`endorse` 以 JSON 打印背书。旧密钥为新密钥背书后，已安装插件更新时不会要求用户确认签名者变更。
自建索引时改用 `openidea-plugin index market/ --publisher aione --name "AiOne" --key acme-2026.key --previous-key acme.key`。
撤销旧密钥：把旧公钥写进 `publishers/aione.toml` 的 `revoked-keys`。用该密钥签名的包将不能再安装。

## 排错

| 现象 | 原因与处理 |
| --- | --- |
| `unknown field 'publisher'` | 清单没有 `publisher` 字段。删除它；发布者由 `pack --publisher` 传入。 |
| `plugin id must start with '<publisher>.'` | `--publisher` 与插件 id 前缀不一致。本项目固定 `--publisher aione`。 |
| 安装后页面空白 | 未构建页面，或打包时 `web/` 已过期。重新运行 `npm run build:openidea`，再打包。 |
| 签名无效 | 打包后又改动了包内文件。重新打包。 |
| 终端无法启动 | 未授权本机 shell。在插件详情点「查看权限…」，至少授权一个 `process:<shell>`。 |

## 已验证

2026-12-09 在本仓库执行并通过：

- `openidea-plugin check` → `ok`
- `openidea-plugin pack . --key ../../acme.key --publisher aione` → `signed by aione`，产物 342.4 KiB
- `openidea-plugin check /tmp/aione.termgrid-0.1.0.oiplugin` → `ok`

[PROTOCOL]: Update this header on change, then check CLAUDE.md
