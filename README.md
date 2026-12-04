<div align="center">

<img src="bundle/icon.svg" width="76" height="76" alt="DSH SSH Cockpit Icon" />

# DSH SSH Cockpit

**A Transparent Right-Sidebar SSH Cockpit for DeepSeek Harness**  
**让 AI 的每一次远程 SSH 操作都全程可见 · DeepSeek Harness 右侧边栏远程驾驶舱**

<p>
  <a href="https://github.com/xxll569/dsh-ssh-cockpit/releases/tag/v1.0.0">
    <img src="https://img.shields.io/badge/release-v1.0.0-2563eb?style=flat-square" alt="Release v1.0.0" />
  </a>
  <img src="https://img.shields.io/badge/DeepSeek_Harness-Plugin-0f172a?style=flat-square" alt="DeepSeek Harness Plugin" />
  <img src="https://img.shields.io/badge/transport-PTY_%2B_SFTP-10b981?style=flat-square" alt="PTY + SFTP" />
  <img src="https://img.shields.io/badge/security-Local_Only_Auth-f59e0b?style=flat-square" alt="Local Only Auth" />
  <a href="https://linux.do/">
    <img src="https://img.shields.io/badge/Community-LINUX_DO-fb923c?style=flat-square" alt="LINUX DO" />
  </a>
</p>

<p>
  <a href="#-screenshots--界面预览">Screenshots · 预览</a> ·
  <a href="#-features--核心特性">Features · 特性</a> ·
  <a href="#-installation--快速安装">Install · 安装</a> ·
  <a href="#-usage--使用指南">Usage · 使用</a> ·
  <a href="#-security-architecture--安全架构">Security · 安全</a> ·
  <a href="#-community--社区交流">LINUX DO</a>
</p>

</div>

---

## 📸 Screenshots · 界面预览

<table>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/01-entry.jpg">
        <img src="docs/screenshots/01-entry.jpg" width="100%" alt="Right-Sidebar Entry" />
      </a>
      <br />
      <sub><b>① Right-Sidebar Entry · 右侧边栏入口</b><br />Open directly from the right sidebar · 点击「SSH 远程控制台」一键打开</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/02-files.jpg">
        <img src="docs/screenshots/02-files.jpg" width="100%" alt="Live Terminal and File Explorer" />
      </a>
      <br />
      <sub><b>② Live Terminal + SFTP Files · 实时终端与文件管理</b><br />Synced tree & table, path jump, transfer progress · 树表联动、直达与传输进度</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/03-monitor.jpg">
        <img src="docs/screenshots/03-monitor.jpg" width="100%" alt="System Monitor" />
      </a>
      <br />
      <sub><b>③ Lightweight System Monitor · 轻量系统监控</b><br />Agentless 4s telemetry: CPU, RAM, Net, Disks, Procs · 零探针采集各项指标</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/04-ai-collab.jpg">
        <img src="docs/screenshots/04-ai-collab.jpg" width="100%" alt="AI Collaboration and Local Auth Isolation" />
      </a>
      <br />
      <sub><b>④ AI Collaboration & Auth Isolation · 协同与密码隔离</b><br />100-command local history; passwords never enter chat · 密码零进入对话记录</sub>
    </td>
  </tr>
</table>

---

## ✨ Features · 核心特性

| Module · 模块 | Capabilities · 功能说明 |
| :--- | :--- |
| **🖥️ Live PTY Terminal**<br />实时交互终端 | Full-color `xterm.js` PTY terminal with live streaming output for every AI command. Click anytime to take over via keyboard (e.g. `sudo` prompts), with clear, scroll-to-bottom, host switching, and collapsible workspace controls.<br />基于 `xterm.js` 的彩色 PTY 终端，AI 执行命令实时流式输出，支持随时点击键盘接管、清屏、回到底部、切换主机及一键收起底栏。 |
| **📁 SFTP File Manager**<br />SFTP 文件管理 | Synced left folder tree & right detail table with instant path jump; multi-file & drag-and-drop upload plus streaming download with live progress bars (auto-dismiss on finish); right-click menu (download / rename / move / delete), drag-to-move onto folders, and automatic AI diff highlights.<br />左树右表联动浏览与路径直达；支持多选/拖拽上传与流式下载（带实时进度条且完成后自动收起）；支持**右键菜单**、**拖拽移动**以及 AI 改写文件 **Diff 高亮对比**。 |
| **📊 System Monitor**<br />轻量系统监控 | Zero server-side agent required. Polls every 4s for CPU %, memory & swap, network RX/TX sparklines, all mounted partitions (`Avail/Size`), and top processes sorted by memory or CPU.<br />无需部署服务端探针，每 4 秒采样展示 CPU、内存与 Swap、网络上下行折线图、全部分区 `可用/大小` 及按内存 / CPU 排序的 Top 进程。 |
| **⚡ AI Command History**<br />AI 命令历史 | Persists up to **100 recent AI commands** per session on disk (with descriptions, durations, and exit codes) across DSH restarts, with one-click clear.<br />按会话本地持久化保留最近 **100 条** AI 远程命令、说明、耗时与退出码，重启 DSH 不丢失，支持一键清空。 |
| **🎨 Typography & Themes**<br />排版与多主题 | Crisp `JetBrains Mono` 15px font for terminal & code preview, with 4 switchable themes: **Follow Host / Neon Cyber / Tokyo Night / Minimal Light**.<br />终端与代码默认采用 `JetBrains Mono` 15px，支持 **跟随宿主 / 霓虹赛博 / Tokyo Night / 极简浅色** 一键切换。 |

---

## 🚀 Installation · 快速安装

### Option 1: Download Release Archive · 下载 Release 压缩包（推荐）

1. Download `dsh-ssh-cockpit-v1.0.0-bundle.zip` from **[Releases · v1.0.0](https://github.com/xxll569/dsh-ssh-cockpit/releases/tag/v1.0.0)** and extract it to a local folder (e.g. `D:\plugins\dsh-ssh-cockpit`).  
   前往 Releases 下载 `dsh-ssh-cockpit-v1.0.0-bundle.zip` 并解压到本地任意目录。
2. Open **Plugins → Add Local Plugin** in DeepSeek Harness and select the extracted folder (containing `package.json` and `cordis.patch.yml`).  
   在 DeepSeek Harness 中打开 **应用 / 插件管理 → 添加本地插件**，选中该解压目录（或将路径发给 DSH 对话框里的 AI 自动安装）。
3. **Fully quit and relaunch DeepSeek Harness Desktop** so the Host service loads cleanly.  
   **彻底退出并重启一次 DSH 桌面端**，即可在右侧边栏看到 **SSH 远程控制台**。

### Option 2: Clone Repository · 克隆源码仓库

```bash
git clone https://github.com/xxll569/dsh-ssh-cockpit.git
```

Select the **`bundle/`** directory in DSH **Plugins → Add Local Plugin**, then restart DSH. (`bundle/` already contains the prebuilt `index.js` and `client.js`.)  
在插件管理中选择克隆目录里的 **`bundle/`** 子目录并重启 DSH 即可开箱即用。

---

## 📖 Usage · 使用指南

1. **Connect · 连接主机**：Open **SSH 远程控制台** in the right sidebar and enter Host/IP, Port (`22`), Username, and Password (leave password blank to try `~/.ssh/id_ed25519` or `id_rsa`). Recent hosts save address & username only — **never passwords**.
2. **Collaborate with AI · 与 AI 协同**：Ask the AI to inspect or configure your remote server; it runs commands and edits files through the shared session while everything streams live on the right.

| Action · 操作 | How · 交互方式 |
| :--- | :--- |
| **Jump / Open · 路径跳转** | Type path in address bar & press `Enter`, or click `↑` · 地址栏输入路径回车，或点 `↑` 返回上级 |
| **Upload · 上传文件** | Click `↑ 上传` or drag local files onto the right file list (up to 200 MB) · 点击 `↑ 上传` 或拖入文件 |
| **Download · 下载文件** | Right-click file → `下载到本地`, or click `↓ 下载` in preview · 右键文件下载或在预览页右上角下载 |
| **Rename / Delete · 改名与删除** | Right-click any item in tree or table · 在目录树或文件行上**右键**选择（删除带二次确认） |
| **Move · 移动文件或目录** | Drag row onto left tree / subfolder, or right-click → `移动到...` · 拖拽到文件夹或右键选择目标目录 |

---

## 🔒 Security Architecture · 安全架构

Credentials are strictly isolated from AI context by design / 插件将**登录凭据**与**AI 对话上下文**物理隔离：

```mermaid
flowchart LR
    U["User enters password in right sidebar · 右侧表单输入密码"] -->|"Trusted Host RPC only · 仅走宿主接口"| H["DSH Host Process (ssh2) · 本地宿主进程"]
    H <-->|"Encrypted PTY & SFTP · 加密直连通道"| S["Remote Server · 远程服务器"]
    AI["AI Assistant · 左侧 AI 模型"] <-->|"ssh_exec / ssh_read_file etc. · 仅调用工具"| H
    U -. "Passwords never enter prompts, logs, or chat · 密码永不入聊" .-x AI
```

---

<details>
<summary><b>🛠️ Developer Reference · 宿主工具清单与源码构建</b></summary>

- **Registered AI Tools**：`ssh_status` · `ssh_connect` · `ssh_exec` · `ssh_list_dir` · `ssh_read_file` · `ssh_write_file`
- **Build from source**：

```bash
cd builder
pnpm install
npx tsc --noEmit
node build.mjs
```

Outputs are bundled into `bundle/index.js` and `bundle/client.js`.

</details>

---

## 🌐 Community · 社区交流

<div align="center">

[![LINUX DO](https://img.shields.io/badge/LINUX_DO-社区交流-fb923c?style=for-the-badge)](https://linux.do/)

If this plugin helps your remote workflow, feel free to leave a **Star ⭐** and share feedback on **[LINUX DO](https://linux.do/)**!  
如果这个插件让你的远程开发与运维更顺手，欢迎点个 **Star ⭐** 或到 **[LINUX DO](https://linux.do/)** 社区交流分享！

</div>
