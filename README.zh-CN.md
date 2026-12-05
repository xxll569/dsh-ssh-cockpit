<div align="center">

<img src="bundle/icon.svg" width="76" height="76" alt="DSH SSH Cockpit 图标" />

# DSH SSH Cockpit（SSH 远程控制台）

**让 AI 的每一次远程 SSH 操作都全程可见 · DeepSeek Harness 右侧边栏远程驾驶舱**

<p>
  <a href="README.md">English</a> &nbsp;|&nbsp; <b>简体中文</b>
</p>

<p>
  <a href="https://www.npmjs.com/package/dsh-ssh-cockpit">
    <img src="https://img.shields.io/npm/v/dsh-ssh-cockpit?style=flat-square&color=cb3837&logo=npm" alt="npm version" />
  </a>
  <a href="https://github.com/xxll569/dsh-ssh-cockpit/releases/tag/v1.0.2">
    <img src="https://img.shields.io/badge/release-v1.0.2-10b981?style=flat-square" alt="Release v1.0.0" />
  </a>
  <img src="https://img.shields.io/badge/DeepSeek_Harness-Plugin-0f172a?style=flat-square" alt="DeepSeek Harness Plugin" />
  <img src="https://img.shields.io/badge/transport-PTY_%2B_SFTP-10b981?style=flat-square" alt="PTY + SFTP" />
  <img src="https://img.shields.io/badge/security-Local_Only_Auth-f59e0b?style=flat-square" alt="Local Only Auth" />
  <a href="https://linux.do/">
    <img src="https://img.shields.io/badge/Community-LINUX_DO-fb923c?style=flat-square" alt="LINUX DO" />
  </a>
</p>

<p>
  <a href="#-界面预览">界面预览</a> ·
  <a href="#-核心特性">核心特性</a> ·
  <a href="#-快速安装">快速安装</a> ·
  <a href="#-使用指南">使用指南</a> ·
  <a href="#-安全架构">安全架构</a> ·
  <a href="#社区">LINUX DO</a>
</p>

</div>

---

## 📸 界面预览

<table>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/01-entry.jpg">
        <img src="docs/screenshots/01-entry.jpg" width="100%" alt="右侧边栏快捷入口" />
      </a>
      <br />
      <sub><b>① 右侧边栏快捷入口</b> — 点击「SSH 远程控制台」一键打开</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/02-files.jpg">
        <img src="docs/screenshots/02-files.jpg" width="100%" alt="实时终端与文件管理" />
      </a>
      <br />
      <sub><b>② 实时终端 + SFTP 文件管理</b> — 左树右表联动、地址直达与传输进度</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/03-monitor.jpg">
        <img src="docs/screenshots/03-monitor.jpg" width="100%" alt="轻量实时系统监控" />
      </a>
      <br />
      <sub><b>③ 轻量实时系统监控</b> — 零服务端探针，4 秒刷新负载/流量/分区/进程</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/04-ai-collab.jpg">
        <img src="docs/screenshots/04-ai-collab.jpg" width="100%" alt="AI 协同排查与密码隔离" />
      </a>
      <br />
      <sub><b>④ AI 协同与安全验证</b> — 100 条命令本地持久化，密码零进入对话上下文</sub>
    </td>
  </tr>
</table>

---

## ✨ 核心特性

| 模块 | 能力说明 |
| :--- | :--- |
| **🖥️ 实时交互终端** | 基于 `xterm.js` 的完整 PTY 彩色终端，AI 执行命令时自动输出横幅与流式回显；随时点击即可键盘接管（如临时 `sudo` 输密码），支持清屏、回到底部、切换主机与底部工作区一键收起。 |
| **📁 SFTP 文件管理** | 左树右表联动浏览，支持地址栏输入路径回车直达；支持多选/拖拽上传与流式下载（带实时百分比进度条，完成后自动收起）；支持**右键菜单**（下载/重命名/移动/删除）与**拖拽文件到目录移动**；AI 读写配置文件自动弹出 **Diff 增删高亮**。 |
| **📊 轻量系统监控** | 无需在目标服务器部署任何 Agent，每 4 秒采集展示 **CPU 核数与使用率**、**内存与 Swap**、**网络实时上下行速率折线图**、**全部分区 `可用/大小`** 以及按内存 / CPU 排序的 **Top 进程排行**。 |
| **⚡ AI 命令历史** | 自动记录当前会话 AI 执行过的远程命令、用途说明、耗时与退出码，按会话持久化保存在本地磁盘（最多保留 **100 条**），重启 DSH 不丢失，支持一键清空。 |
| **🎨 排版与多主题** | 终端与代码预览默认使用 `JetBrains Mono` 15px 清晰排版，支持 **跟随宿主 / 霓虹赛博 / Tokyo Night / 极简浅色** 实时切换。 |

---

## 🚀 快速安装

### 方式一：通过 npm / DSH 插件管理安装（推荐）

npm 包名：**`dsh-ssh-cockpit`**（[npmjs.com/package/dsh-ssh-cockpit](https://www.npmjs.com/package/dsh-ssh-cockpit)）

```bash
npm install dsh-ssh-cockpit
```

> 若国内镜像尚未同步最新包，可指定官方源安装：
> ```bash
> npm install dsh-ssh-cockpit --registry=https://registry.npmjs.org
> ```

**在 DeepSeek Harness 中启用：**
1. 打开 **应用 / 插件管理 → 添加插件**，填入包名 **`dsh-ssh-cockpit`**（或直接对 DSH 里的 AI 说：“帮我从 npm 安装 `dsh-ssh-cockpit` 插件，源用 `https://registry.npmjs.org`”）。
2. **完全退出并重新打开一次 DeepSeek Harness 桌面端**（确保加载 Host 端模块），即可在右侧边栏看到 **SSH 远程控制台**。

### 方式二：下载 Release 压缩包安装

1. 前往 **[Releases · v1.0.0](https://github.com/xxll569/dsh-ssh-cockpit/releases/tag/v1.0.2)** 下载 `dsh-ssh-cockpit-v1.0.2-bundle.zip` 并解压到本地任意目录（例如 `D:\plugins\dsh-ssh-cockpit`）。
2. 在 DeepSeek Harness 中打开 **应用 / 插件管理 → 添加本地插件**，选中该解压目录（目录下应直接包含 `package.json` 和 `cordis.patch.yml`）。
3. **完全退出并重新打开一次 DeepSeek Harness 桌面端**。

### 方式三：克隆源码仓库安装

```bash
git clone https://github.com/xxll569/dsh-ssh-cockpit.git
```

在 DSH **插件管理 → 添加本地插件** 中选择克隆目录下的 **`bundle/`** 子目录，重启 DSH 即可生效。
> `bundle/` 目录已内置编译好的 `index.js` 和 `client.js`，开箱即用，无需额外安装 Node 依赖。

---

## 📖 使用指南

1. **连接服务器**：点击右侧面板的 **SSH 远程控制台**，输入 **主机/IP**、**端口**（默认 `22`）、**用户名** 与 **密码**（密码留空时会自动尝试本机 `~/.ssh/id_ed25519` 或 `id_rsa`）。最近连接记录**仅保存主机与用户名，不保存密码**。
2. **与 AI 协同**：直接让 AI 排查或修改远程服务器，它会自动通过共享会话执行命令、读写配置，右侧终端、目录树、文件内容与监控指标同步实时更新。

| 操作 | 交互方式 |
| :--- | :--- |
| **跳转目录 / 打开文件** | 顶部地址栏输入远程路径按 `Enter`，或点击 `↑` 返回上一级 |
| **上传文件** | 点击工具栏 `↑ 上传` 多选，或直接把本地文件拖进右侧文件列表（单次上限 200 MB） |
| **下载文件** | 右键文件行 → `下载到本地`，或预览代码时点击右上角 `↓ 下载` |
| **重命名 / 删除** | 在左侧目录树或右侧文件行上 **点击鼠标右键** 选择操作（删除带二次确认） |
| **移动文件/目录** | **方式 A**：直接把右侧行拖入左侧目录树或同级子文件夹<br>**方式 B**：右键 → `移动到...`，再点击左侧树或快捷目录芯片 |

---

## 🔒 安全架构

插件在设计上将**登录凭据**与**AI 对话上下文**彻底物理隔离：

```mermaid
flowchart LR
    U["用户在右侧表单输入密码"] -->|"仅走受信任宿主 RPC"| H["DSH 本地宿主进程 (ssh2)"]
    H <-->|"直连加密通道 / PTY & SFTP"| S["远程 Linux 服务器"]
    AI["左侧 AI 对话模型"] <-->|"仅调用 ssh_exec / ssh_read_file 等工具"| H
    U -. "密码永不进入提示词、日志与对话历史" .-x AI
```

---

<details>
<summary><b>🛠️ 开发者说明：AI 宿主工具清单与源码构建</b></summary>

- **注册的 AI 工具**：`ssh_status` · `ssh_connect` · `ssh_exec` · `ssh_list_dir` · `ssh_read_file` · `ssh_write_file`
- **本地构建**：

```bash
cd builder
pnpm install
npx tsc --noEmit
node build.mjs
```

构建脚本会内联打包 `ssh2`、`ws`、`xterm.js` 及样式，输出到 `bundle/index.js` 和 `bundle/client.js`。

</details>

---

## 社区

欢迎加入 [LINUX DO](https://linux.do/)，一个「新的理想型社区」。
