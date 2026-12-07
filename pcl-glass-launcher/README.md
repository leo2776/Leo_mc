# Gloss Launcher · 玻璃质感 Minecraft 启动器

一款参照 **PCL2（Plain Craft Launcher 2）** 功能结构、采用苹果 **Liquid Glass（液态玻璃）** 视觉语言打造的启动器界面演示。基于 React 18 + Vite + TypeScript，UI 组件直接复用随附的 Glisse 源码二次接入，数据保存在浏览器本地（localStorage），可实地进行版本、账号、模组、服务器与设置管理。

## 功能一览

### 启动
- 账号头像与昵称展示，一键跳转账号管理
- 已安装版本下拉切换
- 内存分配滑块（512 MB – 16 GB，步进 512 MB）
- 启动按钮（带加载态）与模拟启动日志控制台
- 崩溃分析弹窗、下载任务进度面板、快捷服务器、最新动态

### 下载
- 六大分类：原版游戏 / Mod / 整合包 / 资源包 / 光影包 / 数据包
- 名称与作者搜索、下载来源过滤（Modrinth / CurseForge / 全部）
- 条目卡片：封面、作者、MC 版本、评分、下载量、描述
- 模拟下载任务：进度条推进，完成后自动标记为已安装

### 版本管理
- 已安装版本列表：默认标记、上次游玩、占用大小、版本隔离开关
- 设为默认、重命名、删除（二次确认弹窗）
- 导入本地版本（名称 + 加载器）

### 模组
- 已装模组列表：启用 / 禁用开关、移除（确认弹窗）
- 模组名、作者、MC 版本、加载器、版本号、简介、下载量
- 一键跳转下载页获取更多模组

### 账号
- 离线账号 / 微软正版账号两类
- 多账号一键切换、当前使用标识、移除账号（确认弹窗）
- 添加账号：离线昵称输入或微软授权模拟入口

### 联机
- 服务器列表：名称、地址、MOTD、人数、延迟、连接状态
- 添加 / 移除服务器，创建联机房间（生成房间码）、输入房间码加入

### 设置
- Java：自动检测开关、自定义路径、内存滑块、JVM 参数、内存建议
- 下载源选择、版本隔离、启动器新闻开关
- 全屏、窗口宽高步进器、启动后关闭启动器
- 外观：深色 / 浅色 / 跟随系统主题、背景音乐开关、恢复默认设置

## 技术栈

- React 18 · TypeScript · Vite 5
- 组件库：`lib/glisse`（附件 Glisse Liquid Glass 源码本地接入，非 CDN 引用）
- 状态：模块级 store + `useSyncExternalStore`，localStorage 持久化
- 图标：内联 SVG（`stroke="currentColor"`）

## 运行与构建

```bash
# 安装依赖
npm install

# 开发预览
npm run dev

# 生产构建（输出到 dist/）
npm run build

# 本地预览构建产物
npm run preview
```

> 构建产物为 ES Module 静态文件，请通过任意静态服务器（`npm run preview`、`vite preview`、nginx 等）访问；直接以 `file://` 双击打开会受浏览器模块策略限制。

## 桌面版（Windows .exe）

界面外层包了一个 Electron 壳：主进程 `electron/main.cjs` 在本机起一个临时回环静态服务托管 `dist/`，再打开桌面窗口加载，双击即用，无需安装 Node 或浏览器。

```bash
# 1. 构建 Web 产物
npm run build

# 2. 交叉打包 Windows x64 便携 exe（在 Linux/macOS 上均可产出，无需 Wine）
npm run dist:win
```

产物位于 `release/`：

- `GlossLauncher-1.0.0-win-x64.exe` — 单文件便携版，双击直接启动
- `win-unpacked/` — 解包目录版，`GlossLauncher.exe` 即主程序

> 便携 exe 首次运行会自解压到临时目录；未做代码签名，Windows SmartScreen 可能提示“未知发布者”，选择“仍要运行”即可。目标系统为 Windows 10 / 11 x64。

### 打包说明

- 交叉打包由 `electron-builder` 完成，下载的是官方 Windows 版 Electron 预编译包；本环境未安装 Wine，portable 目标不依赖 Wine。
- 如需 NSIS 安装包、自定义图标（`.ico`）或代码签名，可在 `package.json` 的 `build.win` / `build.nsis` 中补充对应配置。

## 目录结构

```
pcl-glass-launcher/
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig.json
├── lib/glisse/            # Glisse 组件库源码（本地二次接入）
├── src/
│   ├── main.tsx
│   ├── App.tsx            # 框架：背景、侧边导航、视图切换
│   ├── styles/app.css     # 应用层主题变量与滚动条
│   ├── icons/            # 内联 SVG 图标
│   ├── components/ui.tsx  # Avatar、卡片、评分、空状态等通用件
│   ├── data/
│   │   ├── types.ts       # 数据模型
│   │   ├── seed.ts        # 初始种子数据
│   │   └── store.ts       # 状态仓库 + 本地持久化 + 模拟下载
│   └── views/            # 六个功能视图
│       ├── LaunchView.tsx
│       ├── DownloadView.tsx
│       ├── VersionsView.tsx
│       ├── ModsView.tsx
│       ├── AccountsView.tsx
│       ├── ServersView.tsx
│       └── SettingsView.tsx
└── dist/                 # 生产构建产物
```

## 数据与边界

- 所有版本、账号、模组、服务器与设置均存于浏览器 `localStorage`（键：`gloss-launcher-v1`），清除浏览器数据即可复位。
- 下载、启动、联机均为前端模拟流程，不连接真实 Mojang / Modrinth / CurseForge 接口，也不会写入本地游戏目录；用于界面与交互演示。
