//! [INPUT]: 依赖 openidea-plugin 的 Views/ViewEvent、host（open_location、refresh_view、notify）
//!          与 Project（find_files、run_process、exists、write_file、root）
//! [OUTPUT]: 注册视图 grids：列出项目根 `.term-grid/*.tg`，提供新建、刷新两个工具栏动作
//! [POS]: OpenIDEA 端左侧工具窗，等价于 VS Code 的活动栏视图与 JetBrains 的 toolWindow；
//!        编辑器本身仍由 web 自定义编辑器渲染，本文件只负责入口与配置文件清单
//! [PROTOCOL]: Update this header on change, then check CLAUDE.md

use openidea_plugin::views::{Body, Button, ListItem, View, ViewEvent, Viewport, Views};
use openidea_plugin::{Error, Invocation, NotificationLevel, Plugin, Project, host, register_plugin};

/// 与 plugin.toml 的 [[contributes.views]] id 一致。
const VIEW_ID: &str = "grids";
/// 配置目录与文件名模式，与 VS Code / JetBrains 端一致。
const CONFIG_DIR: &str = ".term-grid";
const CONFIG_GLOB: &str = ".term-grid/*.tg";
/// 一次最多列出的配置数。
const FILE_LIMIT: u32 = 500;
const PERMISSION_HINT: &str = "Settings › Plugins › TermGrid › View permissions";

#[derive(Default)]
struct TermGrid;

impl Plugin for TermGrid {
    fn run_command(&mut self, id: &str, _ctx: &Invocation, _arg: Option<&str>) -> Result<Option<String>, Error> {
        Err(format!("unknown command {id}").into())
    }
}

impl Views for TermGrid {
    fn render(&mut self, view: &str, _viewport: Option<Viewport>, ctx: &Invocation) -> Result<View, Error> {
        if view != VIEW_ID {
            return Ok(View::message(""));
        }
        let Some(project) = ctx.project() else {
            return Ok(View::message("Open a project to see its TermGrid configs."));
        };
        let files = match list_configs(&project) {
            Ok(files) => files,
            Err(Error::Denied(_)) => {
                return Ok(View::message(&format!("TermGrid needs the project.read permission: {PERMISSION_HINT}.")));
            }
            Err(error) => return Err(error),
        };
        let status = format!("{} configs", files.len());
        let body = if files.is_empty() {
            Body::Message("No TermGrid configs yet. Click + to create one.".into())
        } else {
            Body::List(files.iter().map(|path| ListItem::new(path, file_stem(path))).collect())
        };
        Ok(View::new(body)
            .button(Button::new("new", "New Config").icon("plus"))
            .button(Button::new("refresh", "Refresh").icon("refresh"))
            .status(&status))
    }

    fn handle(&mut self, view: &str, event: ViewEvent, ctx: &Invocation) -> Result<(), Error> {
        if view != VIEW_ID {
            return Ok(());
        }
        match event {
            ViewEvent::Activate(key) => host::open_location(&key, 0, 0),
            ViewEvent::Button(id) => match id.as_str() {
                "new" => Self::create(ctx),
                "refresh" => {
                    host::refresh_view(VIEW_ID);
                    Ok(())
                }
                _ => Ok(()),
            },
            _ => Ok(()),
        }
    }
}

impl TermGrid {
    /// 弹原生输入框取得名称，再写 `.term-grid/<slug>.tg` 并打开它。
    fn create(ctx: &Invocation) -> Result<(), Error> {
        let default = next_name(ctx);
        let Some(input) = host::input("Config name", Some(&default))? else {
            return Ok(());
        };
        let name = slug(&input);
        if name.is_empty() {
            host::notify(NotificationLevel::Warning, "TermGrid", "Use letters, digits or hyphens in the name.");
            return Ok(());
        }
        let project = ctx.project().ok_or("open a project first")?;
        let relative = format!("{CONFIG_DIR}/{name}.tg");
        match project.exists(&relative) {
            Ok(true) => {
                host::notify(NotificationLevel::Warning, "TermGrid", &format!("{name}.tg already exists."));
                return Ok(());
            }
            Ok(false) => {}
            Err(Error::Denied(_)) => {
                host::notify(NotificationLevel::Warning, "TermGrid", &format!("TermGrid needs the project.read permission: {PERMISSION_HINT}."));
                return Ok(());
            }
            Err(error) => return Err(error),
        }
        match project.write_file(&relative, &template(&name)) {
            Ok(()) => {}
            Err(Error::Denied(_)) => {
                host::notify(NotificationLevel::Warning, "TermGrid", &format!("Creating a config needs the project.write permission: {PERMISSION_HINT}."));
                return Ok(());
            }
            Err(error) => return Err(error),
        }
        let root = project.root()?;
        host::refresh_view(VIEW_ID);
        host::open_location(&join(&root, &relative), 0, 0)
    }
}

/// 第一个还没被占用的默认名称：config、config-2、config-3……
fn next_name(ctx: &Invocation) -> String {
    let Some(project) = ctx.project() else {
        return "config".into();
    };
    for index in 1..100 {
        let name = if index == 1 { "config".to_string() } else { format!("config-{index}") };
        match project.exists(&format!("{CONFIG_DIR}/{name}.tg")) {
            Ok(true) => continue,
            _ => return name,
        }
    }
    "config".into()
}

/// 配置清单：先查项目索引；`.gitignore` 忽略的 `.term-grid` 不进索引，再用已授权的 shell 兜底。
fn list_configs(project: &Project) -> Result<Vec<String>, Error> {
    let mut files = project.find_files(CONFIG_GLOB, FILE_LIMIT)?;
    if files.is_empty() {
        files = ignored_configs(project).unwrap_or_default();
    }
    files.sort();
    files.dedup();
    Ok(files)
}

/// 直接列目录，绕开 VCS 忽略。宿主只运行已批准的 `process:<program>`，不经 shell 解析参数。
fn ignored_configs(project: &Project) -> Result<Vec<String>, Error> {
    const POSIX: &str = "ls -1 .term-grid/*.tg 2>/dev/null || true";
    const POWERSHELL: &str =
        "Get-ChildItem -LiteralPath .term-grid -Filter *.tg -File -Name -ErrorAction SilentlyContinue";
    let candidates = [
        ("bash", ["-c", POSIX, ""]),
        ("zsh", ["-c", POSIX, ""]),
        ("sh", ["-c", POSIX, ""]),
        ("pwsh", ["-NoProfile", "-NonInteractive", POWERSHELL]),
        ("powershell", ["-NoProfile", "-NonInteractive", POWERSHELL]),
    ];
    let root = project.root()?;
    for (program, args) in candidates {
        let args: Vec<String> = args.iter().filter(|arg| !arg.is_empty()).map(|arg| (*arg).to_string()).collect();
        match project.run_process(program, &args, None) {
            Ok(output) => {
                return Ok(output
                    .stdout
                    .lines()
                    .filter_map(|line| line.rsplit(['/', '\\']).next())
                    .filter(|name| name.ends_with(".tg"))
                    .map(|name| join(&root, &format!("{CONFIG_DIR}/{name}")))
                    .collect());
            }
            // 未授权的程序直接试下一个；其余失败同样跳过，清单退化为索引结果。
            Err(_) => continue,
        }
    }
    Ok(Vec::new())
}

/// 小写化并只保留 [a-z0-9-]，连续分隔折叠成一个连字符。
fn slug(text: &str) -> String {
    let mut out = String::new();
    for ch in text.trim().to_lowercase().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
        } else if !out.is_empty() && !out.ends_with('-') {
            out.push('-');
        }
    }
    out.trim_matches('-').chars().take(64).collect::<String>().trim_end_matches('-').to_string()
}

/// 配置文件名（去目录与扩展名）。
fn file_stem(path: &str) -> &str {
    let file = path.rsplit(['/', '\\']).next().unwrap_or(path);
    file.strip_suffix(".tg").unwrap_or(file)
}

/// 跨平台拼路径：根目录去掉末尾分隔符后接相对路径。
fn join(root: &str, relative: &str) -> String {
    format!("{}/{}", root.trim_end_matches(['/', '\\']), relative)
}

/// 新建配置的初始内容，与 src/shared/types.ts 的 DEFAULT_CONFIG 对齐。
fn template(name: &str) -> String {
    format!(
        r#"name: {name}
layout:
  rows: 2
  cols: 2
initialDelay: 2000
maxOutputLines: 5000
language: zh
mergedCells: []
cells:
  - id: cell-1
    title: Terminal 1
    cwd: .
    order: 1
    delay: 0
  - id: cell-2
    title: Terminal 2
    cwd: .
    order: 2
    delay: 0
  - id: cell-3
    title: Terminal 3
    cwd: .
    order: 3
    delay: 0
  - id: cell-4
    title: Terminal 4
    cwd: .
    order: 4
    delay: 0
"#
    )
}

register_plugin!(TermGrid, views);

#[cfg(test)]
mod tests {
    use super::*;
    use openidea_plugin::mock::MockHost;

    fn granted() -> MockHost {
        MockHost::install().with_capabilities(&["project.read", "project.write"])
    }

    #[test]
    fn lists_config_files() {
        let host = granted();
        host.add_file(".term-grid/demo.tg", "name: demo\n");
        let mut plugin = TermGrid::default();
        let view = plugin.render(VIEW_ID, None, &host.invocation()).unwrap();
        let Body::List(items) = view.body else { panic!("{view:?}") };
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].key, "/project/.term-grid/demo.tg");
        assert_eq!(items[0].label, "demo");
        assert_eq!(view.status.as_deref(), Some("1 configs"));
    }

    #[test]
    fn lists_gitignored_configs_through_an_approved_shell() {
        use openidea_plugin::ProcessOutput;
        let host = MockHost::install().with_capabilities(&["project.read", "process:bash"]);
        host.on_process("bash", |_args, _| {
            Ok(ProcessOutput { status: Some(0), stdout: ".term-grid/hidden.tg\n".into(), stderr: String::new() })
        });
        let view = TermGrid::default().render(VIEW_ID, None, &host.invocation()).unwrap();
        let Body::List(items) = view.body else { panic!("{view:?}") };
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].key, "/project/.term-grid/hidden.tg");
    }

    #[test]
    fn activating_a_config_opens_it() {
        let host = granted();
        host.add_file(".term-grid/demo.tg", "name: demo\n");
        TermGrid::default()
            .handle(VIEW_ID, ViewEvent::Activate("/project/.term-grid/demo.tg".into()), &host.invocation())
            .unwrap();
        assert_eq!(host.opened_locations(), [("/project/.term-grid/demo.tg".to_string(), 0, 0)]);
    }

    #[test]
    fn the_new_config_flow_asks_for_a_name_then_writes_and_opens_it() {
        let host = granted();
        host.answer_next_prompt(Some(&["My Grid!"]));
        let mut plugin = TermGrid::default();
        plugin.handle(VIEW_ID, ViewEvent::Button("new".into()), &host.invocation()).unwrap();
        let text = host.invocation().project().unwrap().read_file(".term-grid/my-grid.tg").unwrap();
        assert!(text.contains("name: my-grid"), "{text}");
        assert_eq!(text.lines().filter(|line| line.trim_start().starts_with("- id: cell-")).count(), 4);
        assert_eq!(host.opened_locations(), [("/project/.term-grid/my-grid.tg".to_string(), 0, 0)]);
    }

    #[test]
    fn a_dismissed_name_prompt_writes_nothing() {
        let host = granted();
        host.answer_next_prompt(None);
        let mut plugin = TermGrid::default();
        plugin.handle(VIEW_ID, ViewEvent::Button("new".into()), &host.invocation()).unwrap();
        let project = host.invocation().project().unwrap();
        assert!(matches!(project.exists(".term-grid/config.tg"), Ok(false)));
        assert!(host.opened_locations().is_empty());
    }

    #[test]
    fn a_denied_read_shows_the_permission_hint() {
        let host = MockHost::install().with_capabilities(&[]);
        host.add_file(".term-grid/demo.tg", "name: demo\n");
        let view = TermGrid::default().render(VIEW_ID, None, &host.invocation()).unwrap();
        assert!(matches!(view.body, Body::Message(text) if text.contains("project.read")));
    }

    #[test]
    fn a_denied_write_keeps_the_view_usable() {
        let host = MockHost::install().with_capabilities(&["project.read"]);
        host.answer_next_prompt(Some(&["blocked"]));
        let mut plugin = TermGrid::default();
        plugin.handle(VIEW_ID, ViewEvent::Button("new".into()), &host.invocation()).unwrap();
        let project = host.invocation().project().unwrap();
        assert!(matches!(project.exists(".term-grid/blocked.tg"), Ok(false)));
        assert!(host.opened_locations().is_empty());
    }
}
