# LumiDesk

<p align="center">
  <img src="LumiDesk/icon/lumidesk1.png" alt="LumiDesk Logo" width="120">
</p>

<p align="center">
  <b>Windows 桌面侧边小工具</b><br>
  看时间、查天气、记待办、开应用 —— 都不用离开当前窗口
</p>

<p align="center">
  <a href="#功能特性">功能特性</a> •
  <a href="#截图">截图</a> •
  <a href="#安装">安装</a> •
  <a href="#构建">构建</a> •
  <a href="#技术栈">技术栈</a>
</p>

---

## 简介

**LumiDesk** 是一个跑在 Windows 侧边的小工具：贴边吸附，不用的时候可以收缩，想用就展开。把看时间、查天气、记待办、开应用这些小事收拢到侧边栏，不用切窗口就能搞定。

所有数据存本地 SQLite，不上传云端，不联网也能用核心功能。

---
<p align="center">
  <img src="images/lumidesk.png" alt="lumidesk" width="720">
</p>

## 功能特性

### 时钟天气 + 内置日历

不用切窗口就能看到时间天气，一眼就知道今天星期几、出门要不要带伞。

- 实时显示当前时间、日期、星期
- 内置日历视图，方便查看整月日期与快速定位
- 集成和风天气 API，支持自动定位城市
- 30 分钟智能缓存，网络异常时自动降级显示缓存数据
- 当前温度、天气描述、空气质量、湿度、最高/最低温度一应俱全

<p align="center">
  <img src="images/主程序.png" alt="主程序界面" width="360">
  <img src="images/内置日历.png" alt="内置日历" width="360">
</p>

### 待办事项

侧边栏随手记待办，不怕忘事，还能备份成 JSON 方便迁移数据。

- 快速添加今日待办，支持 Enter 键一键提交
- 优先级标记（低 / 中 / 高），重要事项一眼识别
- 到期日期预设（今天 / 明天 / 后天 / 本周 / 自定义）
- 完成状态切换，已办事项自动显示删除线
- 滑动删除与编辑弹窗，操作流畅自然
- 按到期日期智能筛选与排序
- **支持备份为 JSON 文件**，重装系统或迁移数据时一键导出导入，无需担心数据丢失

<p align="center">
  <img src="images/待办事项列表.png" alt="待办事项列表" width="360">
  <img src="images/添加待办事项.png" alt="添加待办事项" width="360">
</p>

### 快捷启动

把常用应用、文件夹、文件放侧边栏，一键打开，不用再翻桌面或一层层找目录。

- 添加应用程序（.exe / .lnk）、文件夹或任意文件
- 自动提取应用图标并本地缓存，视觉直观
- 网格布局，可同时显示 9 个快捷项
- 点击图标即可快速打开对应应用、文件夹或文件

<p align="center">
  <img src="images/快捷方式.png" alt="快捷启动" width="360">
</p>

### 侧边栏交互

不用的时候可以收缩面板，基本不占屏幕；想用就展开，不挡视线。

- **折叠展开**：收起为 40px 窄条，悬停或点击自动展开到最近保存的宽度
- **面板宽度**：自由拖拽调整（320px ~ 520px），适应不同屏幕与个人习惯
- **置顶显示**：默认始终保持在最上层，也可在设置中关闭

<p align="center">
  <img src="images/收缩状态.png" alt="收缩状态" width="360">
</p>

### 个性化设置

8 种主题颜色随便选，透明度和宽度也能调，怎么舒服怎么来。

- **多种主题颜色**：香芋紫、克莱因蓝、莫兰迪粉、抹茶绿、冬青绿、浅灰、深灰、黑色
- **面板透明度**：30% ~ 100% 随意调
- **面板宽度**：320px ~ 520px 随便拉
- **主题跟随系统**：自动跟着 Windows 浅色 / 深色走
- 开机自启、窗口置顶等开关

<p align="center">
  <img src="images/设置界面.png" alt="设置界面" width="360">
</p>

### 系统集成

- 系统托盘：双击显示/隐藏，右键菜单快捷操作，关闭时默认缩到托盘而不是退出
- 开机自启：可选随 Windows 启动
- 数据本地存储于 SQLite，不上云，不联网也能用

<p align="center">
  <img src="images/和风天气api.png" alt="和风天气 API 配置" width="360">
</p>

---

## 安装

### 系统要求

| 项目 | 要求 |
|------|------|
| 操作系统 | Windows 10 v1903+ / Windows 11 |
| 运行时 | [.NET 9 桌面运行时](https://dotnet.microsoft.com/download/dotnet/9.0) |
| 架构 | x64 / x86 / ARM64 |

### 通过 Release 安装

1. 前往 [Releases](https://github.com/Happyeveryweek/LumiDesk/releases) 页面
2. 下载最新版本的 `LumiDesk_Setup_*.exe`
3. 运行安装程序，按向导完成安装

---

## 构建

### 环境准备

- [Visual Studio 2022](https://visualstudio.microsoft.com/) 或 [Rider](https://www.jetbrains.com/rider/)
- [.NET 9 SDK](https://dotnet.microsoft.com/download/dotnet/9.0)
- Windows 10 v1903+ 或 Windows 11

### 克隆与编译

```powershell
# 克隆仓库
git clone https://github.com/Happyeveryweek/LumiDesk.git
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
├── images/                   # 截图资源
├── installer/                # 安装程序
├── LICENSE                   # MIT 许可证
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

天气数据来自和风天气 API，需要配置 **API Key** 和 **API Host** 两个参数才能用。

**申请步骤：**

1. 打开 [和风天气开发平台](https://dev.qweather.com/) 注册账号
2. 创建一个「Web API」项目，选择「免费订阅」即可（每天 1000 次免费调用，够日常使用）
3. 创建完成后会得到 **API Key** 和 **API Host**
4. 打开 LumiDesk 设置页面 → 把 API Key 和 API Host 都填进去 → 保存

> 两个参数都必须填，缺一个天气数据都拉不到。

---

## 常见问题

**Q：添加快捷方式时，选择桌面路径却找不到想要的快捷方式？**

A：Windows 桌面上的快捷方式实际存放在两个位置：

- `C:\Users\Public\Desktop`（所有用户共享桌面）
- `C:\Users\<你的用户名>\Desktop`（当前用户桌面）

选择文件时默认只显示当前用户桌面目录，如果没找到，可以手动切换到另一个目录查找。此外，也可以直接去应用程序的安装目录（通常在 `C:\Program Files` 或 `C:\Program Files (x86)` 下）找到对应的 `.exe` 文件进行添加。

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

## 联系方式

如果您有任何问题或建议，欢迎通过以下方式联系我：

- **Email**: w6626176@gmail.com
- **GitHub**: [Happyeveryweek](https://github.com/Happyeveryweek)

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
  为 Windows 桌面写的一个小工具
</p>
