# LumiDesk

<p align="center">
  <img src="LumiDesk/icon/lumidesk1.png" alt="LumiDesk Logo" width="120">
</p>

<p align="center">
  <b>Windows 11 桌面侧边助手</b>
</p>

<p align="center">
  <a href="#功能特性">功能特性</a> •
  <a href="#安装">安装</a> •
  <a href="#构建">构建</a> •
  <a href="#技术栈">技术栈</a> •
  <a href="#贡献">贡献</a>
</p>

---

## 简介

**LumiDesk** 是一款运行于 Windows 11 的桌面侧边助手应用，以悬浮右侧面板形式呈现，集成**时钟天气**、**待办事项**、**快捷启动**等核心功能，帮助用户在不中断主要工作流的情况下快速访问信息和启动应用。

- 毛玻璃风格面板，完美融入 Windows 11 视觉体系
- 所有数据本地存储于 SQLite，无云端同步，隐私可控
- 支持贴边吸附、折叠收起、全局热键呼出等桌面助手体验

---

## 功能特性

### 时钟天气
- 实时显示当前时间、日期、星期
- 集成和风天气 API，自动定位或手动设置城市
- 30 分钟智能缓存，网络异常时自动降级显示缓存数据
- 空气质量、湿度、最高/最低温度一应俱全

### 待办事项
- 快速添加今日待办，支持优先级标记（低 / 中 / 高）
- 到期日期预设（今天 / 明天 / 后天 / 本周 / 自定义）
- 滑动删除、完成状态切换、编辑弹窗
- 按到期日期智能筛选与排序

### 快捷启动
- 拖拽添加应用程序、文件夹或文件
- 自动提取应用图标并本地缓存
- 网格布局，最多 8 个快捷项
- 支持拖拽排序，位置持久化

### 窗口交互
- **贴边吸附**：拖动至屏幕边缘自动对齐
- **折叠展开**：收起为 40px 窄条，悬停或点击自动展开
- **面板宽度**：自由拖拽调整（320px ~ 520px）
- **置顶显示**：始终保持在最上层，可随时关闭

### 系统集成
- 系统托盘：双击显示/隐藏，右键菜单快捷操作
- 全局热键：默认 `Ctrl + Alt + Space` 呼出/隐藏面板
- 开机自启：可选随 Windows 启动
- 主题跟随：自动跟随系统浅色/深色模式

### 数据管理
- 所有数据存储在本地 SQLite 数据库
- 支持数据导入/导出，便于迁移与备份
- 数据库版本自动迁移，升级无感

---

## 截图

<p align="center">
  <em>主界面截图待补充</em>
</p>

<!-- 建议上传截图到仓库后替换下方路径 -->
<!-- ![主界面](docs/screenshots/main.png) -->
<!-- ![设置页](docs/screenshots/settings.png) -->

---

## 安装

### 系统要求

| 项目 | 要求 |
|------|------|
| 操作系统 | Windows 10 v1903+ / Windows 11 |
| 运行时 | [.NET 9 桌面运行时](https://dotnet.microsoft.com/download/dotnet/9.0) |
| 架构 | x64 / x86 / ARM64 |

### 通过 Release 安装

1. 前往 [Releases](../../releases) 页面
2. 下载最新版本的 `LumiDesk_Setup_*.exe`
3. 运行安装程序，按向导完成安装

### 便携模式

直接下载 Release 中的便携版压缩包，解压到任意目录后运行 `LumiDesk.exe` 即可。

---

## 构建

### 环境准备

- [Visual Studio 2022](https://visualstudio.microsoft.com/) 或 [Rider](https://www.jetbrains.com/rider/)
- [.NET 9 SDK](https://dotnet.microsoft.com/download/dotnet/9.0)
- Windows 10 v1903+ 或 Windows 11

### 克隆与编译

```powershell
# 克隆仓库
git clone https://github.com/YOUR_USERNAME/LumiDesk.git
cd LumiDesk

# 还原依赖并构建
dotnet restore
dotnet build --configuration Release

# 运行
dotnet run --project LumiDesk
```

### 运行测试

```powershell
dotnet test
```

---

## 技术栈

| 技术 | 用途 |
|------|------|
| [.NET 9](https://dotnet.microsoft.com/) | 运行时与基础框架 |
| [WPF](https://learn.microsoft.com/dotnet/desktop/wpf/) | UI 框架 |
| [Wpf.Ui](https://github.com/lepoco/wpfui) | Windows 11 风格控件库 |
| [CommunityToolkit.Mvvm](https://github.com/CommunityToolkit/dotnet) | MVVM 框架与源生成器 |
| [Microsoft.Data.Sqlite](https://learn.microsoft.com/dotnet/standard/data/sqlite/) | SQLite 数据库访问 |
| [Hardcodet.NotifyIcon.Wpf](https://github.com/HavenDV/Hardcodet.NotifyIcon.Wpf) | 系统托盘图标 |

---

## 项目结构

```
LumiDesk/
├── LumiDesk/                 # 主程序
│   ├── Controls/             # 自定义控件
│   ├── Helpers/              # 工具类与转换器
│   ├── Models/               # 数据模型
│   ├── Services/             # 业务逻辑服务
│   ├── ViewModels/           # MVVM ViewModels
│   ├── Views/                # XAML 视图与窗口
│   ├── Resources/            # 主题、图标资源
│   └── icon/                 # 应用图标与天气图标字体
├── LumiDesk.Tests/           # 单元测试项目
├── docs/                     # 设计文档与开发计划
├── installer/                # 安装程序
└── README.md
```

---

## 配置说明

首次启动时，LumiDesk 会自动创建本地数据目录：

```
%LOCALAPPDATA%\LumiDesk\
├── LumiDesk.db          # SQLite 数据库
├── weather_cache.json   # 天气缓存
├── icons\               # 提取的图标缓存
└── logs\                # 运行日志
```

### 天气 API 配置

天气功能需要配置和风天气 API Key：

1. 前往 [和风天气开发平台](https://dev.qweather.com/) 注册并创建应用获取 API Key
2. 打开 LumiDesk 设置页面 → 填入 API Key → 保存
3. 支持个人 API Host 配置

---

## 贡献

欢迎提交 Issue 和 Pull Request！

1. Fork 本仓库
2. 创建功能分支 (`git checkout -b feature/amazing-feature`)
3. 提交更改 (`git commit -m 'Add some amazing feature'`)
4. 推送分支 (`git push origin feature/amazing-feature`)
5. 创建 Pull Request

### 开发规范

- 遵循现有代码风格，使用 `ImplicitUsings` 和文件级命名空间
- 新功能请补充对应的单元测试
- 确保 `dotnet build` 和 `dotnet test` 通过后再提交

---

## 许可证

本项目基于 [MIT](LICENSE) 许可证开源。

---

## 致谢

- 天气图标由 [QWeather Icons](https://github.com/qwd/Icons) 提供
- UI 控件由 [Wpf.Ui](https://github.com/lepoco/wpfui) 提供
- 部分系统图标来自 [Icons8](https://icons8.com/)

---

<p align="center">
  Made with ❤️ for Windows 11
</p>
