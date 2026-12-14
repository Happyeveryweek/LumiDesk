# 安装与构建手册

[返回首页](../README.md) · [使用手册与常见问题](USAGE.md)

---

## 1. 运行环境要求

- **操作系统**：Windows 10（1809+）或 Windows 11（64-bit / x64）
- **运行时**：Microsoft Edge WebView2 Runtime（Windows 11 默认内置；绝大多数 Windows 10 设备已随系统更新自带）
- **硬件占用**：`v2.1.0` 安装包约 `4.37 MB`，免账号、免额外数据库或运行库

---

## 2. 安装与升级方式

### 方式一：下载官方 Windows 安装包（推荐）

1. 前往 [**GitHub Releases**](https://github.com/Happyeveryweek/LumiDesk/releases/latest) 下载最新的 **`LumiDesk 2.0_2.1.0_x64-setup.exe`**；
2. 双击运行安装向导（支持简体中文 / 英文界面），默认安装至当前用户目录 `%LOCALAPPDATA%\LumiDesk 2.0`（也支持在向导中自定义安装路径，如 `D:\Program Files (x86)\LumiDesk 2.0`）；
3. 安装完成后启动 LumiDesk，程序常驻右下角系统托盘并自动打开右侧主侧栏。

> **覆盖升级提示**：升级新版本前，请先在右下角系统托盘右键 LumiDesk 图标点击 **「退出」**，再运行新版安装包覆盖即可。所有业务数据均独立保存在 `%LOCALAPPDATA%\LumiDesk`，`2.0.x` 升级至 `2.1.0` 会完整保留所有待办、快捷启动、收藏与偏好配置。

### 方式二：校验安装包完整性（可选）

下载后可在 PowerShell 中核对安装包的 SHA-256 校验值，确保文件完整未被篡改：

```powershell
Get-FileHash -Path ".\LumiDesk 2.0_2.1.0_x64-setup.exe" -Algorithm SHA256
```

具体版本的官方 SHA-256 哈希请对照对应 [GitHub Release](https://github.com/Happyeveryweek/LumiDesk/releases) 页面说明。

---

## 3. 本地数据目录与旧版 1.0 迁移说明

LumiDesk 将所有用户数据统一保存在本地用户数据目录，绝不写入程序安装目录：

```text
%LOCALAPPDATA%\LumiDesk\
├── lumidesk.db               # SQLite WAL 主数据库（待办、快捷启动、天气缓存、风景与语句收藏、壁纸屏蔽表）
├── config.json               # 偏好设置、排序模式、图句源、轮换周期与窗口停靠坐标（原子写入）
├── icons\                    # Windows Shell 提取的 64×64 无损 WebP 快捷图标缓存
├── wallpapers\
│   ├── bing\                 # 必应纯风景精选缓存（自动保留近 15 天并清理旧文件）
│   ├── favorites\            # 用户心形收藏的必应风景原图（永久保留本地，取消收藏自动删除）
│   └── jinrishici.token      # 今日诗词客户端令牌缓存
├── backups\                  # （可选）用户手动导出的 JSON 备份文件
└── holidays.json             # （可选）用户自定义休/班日期覆盖文件
```

- 在应用内打开 **偏好设置 → 本地数据目录 → 打开目录** 可一键定位该文件夹。
- **从旧版 WPF 1.0 升级**：首次启动 LumiDesk 2.x 时，若检测到旧版 `user_version != 2` 的 1.0 数据库残留，程序会自动清理旧库残留并初始化新版数据库，同时保留已有备份文件。

---

## 4. 卸载说明

1. 在系统托盘右键 LumiDesk 图标点击 **「退出」**；
2. 打开 Windows **设置 → 应用 → 已安装的应用**，找到 **LumiDesk 2.0** 执行卸载（若此前开启过开机自启，建议卸载前先在偏好设置中关闭「开机静默启动」）；
3. 卸载程序默认保留 `%LOCALAPPDATA%\LumiDesk` 下的个人数据以防误删；如需彻底清空，手动删除该目录即可。

---

## 5. 开发者：从源码构建与测试

### 开发环境准备

- **Node.js** `24+` 与 **pnpm** `10+`（可通过 `corepack pnpm` 调用）
- **Rust**（`x86_64-pc-windows-msvc` 工具链）
- **Visual Studio Build Tools（C++ 桌面开发）** 与 **Windows 10/11 SDK**

### 常用开发命令

```powershell
# 1. 安装前端依赖
corepack pnpm install --frozen-lockfile

# 2. 启动 Tauri 桌面热重载调试
corepack pnpm tauri dev

# 仅需在浏览器里预览界面样式（不含原生系统托盘、必应/在线语句 IPC 与 Win32 窗口控制）
corepack pnpm dev
```

### 全量检查、测试与打包 Windows 安装包

```powershell
# 前端类型检查、单元测试与生产构建
corepack pnpm typecheck
corepack pnpm test
corepack pnpm build

# Rust 检查与单元测试（本机 Windows x64 无需传 --target，避免生成重复 target 目录）
Push-Location src-tauri
cargo check
cargo test
Pop-Location

# 构建 Windows x64 NSIS 安装包
corepack pnpm tauri build --bundles nsis
```

打包完成后，安装包位于 `src-tauri/target/release/bundle/nsis/`，文件名包含本次构建的版本号（如 `LumiDesk 2.0_2.1.0_x64-setup.exe`）。
