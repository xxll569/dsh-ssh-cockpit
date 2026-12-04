# DSH SSH Cockpit（SSH 远程控制台）

> A transparent right-sidebar SSH cockpit for **DeepSeek Harness (DSH)** with live AI terminal streaming, synced remote file explorer & AI diff preview, SFTP upload/download with progress, real-time system monitor, persistent 100-command AI history, and local-only credential auth.

让 AI 的每一次远程 SSH 操作都全程可见的 DeepSeek Harness 右侧边栏控制台。你只需要在右侧填写 IP、用户名与密码（或用本机私钥）直连服务器，AI 在左侧对话排查或修改服务器时，右侧会自动弹出上下分屏工作台——**像把 FinalShell 嵌进了 DeepSeek Harness，而且密码全程不进对话、不给模型**。

---

## 核心功能

- **AI 联动自动拉起**：内置 `ssh_status` / `ssh_connect` / `ssh_exec` / `ssh_list_dir` / `ssh_read_file` / `ssh_write_file` 六个宿主工具；当 AI 连接或排查远程主机时，右侧边栏自动展开并同步切换目录。
- **凭据安全隔离**：IP、用户名、密码仅在右侧面板由本机 DSH 宿主进程直连 `ssh2` 使用，**绝不写入对话历史、提示词或工具返回值**。
- **实时彩色终端（xterm.js）**：上方 PTY 终端实时流式输出 AI 执行的命令与结果，随时点击即可键盘接管手动输入；支持「清屏」「到底部」「切换主机」「断开」以及底部面板一键收起。
- **SFTP 文件管理**：
  - 左树右表联动浏览，支持顶部路径输入框回车直达任意目录/文件；
  - 支持多选上传、**拖拽本地文件上传**、单文件下载，均带**实时分片/流式传输进度条**（完成后自动收起）；
  - **鼠标右键菜单**：支持预览、下载、重命名、移动到目标目录、二次确认删除；
  - **拖拽移动**：直接把右侧文件/文件夹拖到左侧目录树或同级子文件夹上即可移动；
  - **AI 改写 Diff 高亮**：AI 读取或修改远程文件时自动弹出预览并高亮增删行对比。
- **轻量实时系统监控**：无需安装任何服务端 Agent，每 4 秒采样展示 CPU 使用率与核数、内存与 Swap、网络上下行速率折线图、全部分区 `可用/大小` 用量表、以及按内存 / CPU 排序的进程资源排行。
- **AI 命令历史本地持久化**：独立记录当前会话最近执行的 **100 条** AI 远程命令、描述、耗时与退出码，按会话持久化保存在本地磁盘，重启 DSH 不丢失。
- **字体与多主题切换**：终端与代码默认采用 `JetBrains Mono` 15px 排版，支持 **跟随宿主 / 霓虹赛博 / Tokyo Night / 极简浅色** 一键切换。

---

## 界面预览

### 1. 右侧边栏入口
在新建会话右侧快捷工具栏中直接点击 **SSH 远程控制台** 即可打开面板：

![右侧边栏入口](docs/screenshots/01-entry.jpg)

### 2. 实时终端 + 远程文件管理
上方终端实时显示连接状态与交互输出，下方左侧目录树与右侧文件列表同步联动，支持上传、跳转与右键管理：

![实时终端与文件管理](docs/screenshots/02-files.jpg)

### 3. 轻量实时系统监控
无需额外部署监控探针，直接呈现 CPU、内存与 Swap、网络流量波形、各分区 `可用/大小` 及 Top 进程排行：

![系统监控面板](docs/screenshots/03-monitor.jpg)

### 4. AI 协同排查 + 命令历史留存 + 密码隔离验证
AI 在左侧对话排查服务器配置，右侧终端实时输出、AI 命令 Tab 持久化留存每条指令详情，且模型侧完全看不到登录密码：

![AI 协同排查与命令记录](docs/screenshots/04-ai-collab.jpg)

---

## 安装方法

### 方式一：下载 Release 安装包（推荐）

1. 前往本仓库 [Releases](https://github.com/xxll569/dsh-ssh-cockpit/releases) 下载最新打包好的 `dsh-ssh-cockpit-*.tgz`（或直接下载解压后的 `bundle` 目录）。
2. 在 DeepSeek Harness 中打开 **应用 / 插件管理 -> 添加本地插件**，选择解压后的插件目录（包含 `package.json` 和 `cordis.patch.yml` 的目录）。
   - 或者直接在 DSH 对话框把解压后的路径发给 AI，让它调用 `plugin_manager` 帮你安装。
3. 安装完成后，**彻底退出并重新打开一次 DeepSeek Harness 桌面端**（确保加载 Host 端模块）。

### 方式二：从 Git 仓库克隆安装

```bash
git clone https://github.com/xxll569/dsh-ssh-cockpit.git
```

在 DSH **插件管理 -> 添加本地插件** 中选择克隆目录里的 **`bundle/`** 子目录，重启 DSH 即可使用（`bundle/` 内已包含打包好的运行产物 `index.js` 和 `client.js`，开箱即用，无需再装依赖）。

---

## 使用指南

1. **连接服务器**：
   - 点击右侧 **SSH 远程控制台** 打开登录表单，输入 **主机/IP**、**端口**（默认 `22`）、**用户名** 和 **密码**（留空则尝试本机 `~/.ssh/id_ed25519` 或 `id_rsa`）。
   - 最近连接过的主机会自动缓存在本地列表（只记地址与用户名，不保存密码），下次可一键回填。
2. **让 AI 帮你操作远程服务器**：
   - 连上之后（或直接对 AI 说“帮我连上 `192.168.1.100` 用户名 `root` 检查端口占用”），AI 会通过 `ssh_exec` / `ssh_read_file` / `ssh_write_file` / `ssh_list_dir` 在这台机器上工作。
   - 右侧终端、目录树、文件内容和系统状态都会同步刷新；需要 `sudo` 输密码或人工介入时，直接点击上方黑色终端区域输入即可。
3. **文件上传、下载与整理**：
   - **上传**：点击工具栏 **`↑ 上传`** 或直接把本地文件拖入右侧文件列表。
   - **下载**：在文件行上点击**鼠标右键 -> 下载到本地**，或在文件预览右上角点击 **`↓ 下载`**。
   - **重命名 / 移动 / 删除**：在文件或文件夹上点**鼠标右键**选择对应操作；移动也可以直接把右侧文件拖到左侧目录树或同级子文件夹里。

---

## 源码二次开发与打包

插件源码位于 [`builder/`](builder) 目录，已内置 Rollup + TypeScript 编译脚本（自动嵌入 `xterm.css` 与 `ssh2` / `ws` 运行时依赖）：

```bash
cd builder
pnpm install
npx tsc --noEmit
node build.mjs
```

构建产物会输出到 [`bundle/index.js`](bundle/index.js) 和 [`bundle/client.js`](bundle/client.js)。

---

## 社区与反馈

- GitHub 仓库：<https://github.com/xxll569/dsh-ssh-cockpit>
- 社区交流：**[LINUX DO](https://linux.do/)**

欢迎在 GitHub Issue 或 **LINUX DO** 社区交流使用体验与改进建议！
