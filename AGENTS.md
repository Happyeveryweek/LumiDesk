# LumiDesk 2.0 工程协作约定（AGENTS.md）

本项目是面向 Windows 10/11 的高氛围感、零打扰、纯本地桌面助手，采用 **Tauri v2（Rust + React 19 + TypeScript + Tailwind CSS v4 + SQLite WAL）** 从零重写。

---

## 1. 文档真相源与目录约定

- **架构与交互准据**：`DESIGN.md`（功能边界、贴边侧栏与精简小窗引擎、视觉与氛围系统、SQLite Schema 与 IPC 契约）。
- **进度与里程碑**：`ROADMAP.md`（当前阶段、已完成、待办、最近验证；严控 200 行以内）。
- **临时文件归置**：调试日志、临时脚本、实验产物放入上层 `E:\Project\.tmp\LumiDesk\`；跨会话复用样本放入 `E:\Project\temp\LumiDesk\`，禁止散落到本仓库根目录。

---

## 2. 技术边界与编码纪律

- **前端（`src/`）**：
  - 仅负责视图呈现、动效编排、表单校验与状态管理（Zustand），严禁在前端直写系统路径拼接、文件读写或明文 API 密钥。
  - 所有主题颜色、毛玻璃透明度、光晕色值、圆角与间距统一收口至 `src/theme/` Token 入口，禁止散落硬编码色值。
  - 监听 Rust 下发的 `lumi://visibility` 事件，窗口隐藏后必须立即暂停 CSS 呼吸动效与定时器，保证后台 0% CPU。
  - 所有调用后端的 IPC 必须通过 `src/services/` 的强类型封装，不得在组件内散落裸 `invoke()`。
- **后端（`src-tauri/`）**：
  - 所有持久化状态统一写入 `%LOCALAPPDATA%\LumiDesk\lumidesk.db`（SQLite WAL，保持 `user_version = 2` 无损增量建表）、`config.json` 与 `wallpapers/`，不得写入程序安装目录；外部网络请求（天气、IP 定位、必应壁纸、在线治愈语句）统一由 Rust 后端按域名白名单发起。
  - Win32 API 调用（DWM 描边控制、贴边热区与精简小窗几何、`AttachThreadInput` 置顶前置、全局热键、全屏检测、OLE 拖放目标补注、Shell 图标提取）集中封装在 `src-tauri/src/window/` 与 `src-tauri/src/shortcut/`。
  - 所有文件启动、路径解析与图标提取需校验路径合法性，禁止未校验执行任意命令参数。
  - **单一构建目录约束**：本机 Windows x64 执行 `cargo check`、`cargo test` 与 `corepack pnpm tauri build --bundles nsis` 时，禁止显式传 `--target x86_64-pc-windows-msvc`（也不在 `.cargo/config.toml` 固定该 target），统一使用 Cargo 默认输出目录 `src-tauri/target/{debug,release}`，避免重复生成 `target/x86_64-pc-windows-msvc/` 浪费磁盘空间。
- **最小改动原则**：不提前引入第一版范围之外的功能（如云同步、账号系统、插件市场、AI 对话）。

---

## 3. 安全红线

- 严禁将任何 API Key（如可选的和风天气 Key）、token 或用户本地数据提交到 Git 仓库或打印到日志。
- 删除已有文件、执行高风险 Git 操作（`reset`、`clean`、`push --force`、`rebase`）、修改外部系统注册表之外的全局配置前，必须停下来向东东确认。
- 修改开机自启仅操作当前用户 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` 下的 `LumiDesk` 键值，且须受设置开关显式控制。

---

## 4. 验证要求

- 前端改动后执行类型检查、单元测试与构建：`pnpm typecheck && pnpm test && pnpm build`。
- Rust 改动后在 `src-tauri/` 目录执行检查与测试：`cargo check` 与 `cargo test`；打 Windows NSIS 安装包统一执行 `corepack pnpm tauri build --bundles nsis`（不加 `--target`），产物位于 `src-tauri/target/release/bundle/nsis/`。
- 窗口引擎与系统集成改动必须做真实桌面回归验证：贴边热区唤出/离开自动收回与锁定常驻、精简小窗双悬浮预览与拖动记忆、全屏避让、断网离线启动。
- 每次完成阶段性开发或修复后，同步更新 `ROADMAP.md`。
