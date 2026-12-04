<div align="center">

<img src="bundle/icon.svg" width="76" height="76" alt="DSH SSH Cockpit Icon" />

# DSH SSH Cockpit

**A Transparent Right-Sidebar SSH Cockpit for DeepSeek Harness**

<p>
  <b>English</b> &nbsp;|&nbsp; <a href="README.zh-CN.md">简体中文</a>
</p>

<p>
  <a href="https://www.npmjs.com/package/dsh-ssh-cockpit">
    <img src="https://img.shields.io/npm/v/dsh-ssh-cockpit?style=flat-square&color=cb3837&logo=npm" alt="npm version" />
  </a>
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
  <a href="#-screenshots">Screenshots</a> ·
  <a href="#-features">Features</a> ·
  <a href="#-installation">Installation</a> ·
  <a href="#-usage">Usage</a> ·
  <a href="#-security-architecture">Security</a> ·
  <a href="#community">LINUX DO</a>
</p>

</div>

---

## 📸 Screenshots

<table>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/01-entry.jpg">
        <img src="docs/screenshots/01-entry.jpg" width="100%" alt="Right-Sidebar Entry" />
      </a>
      <br />
      <sub><b>1. Right-Sidebar Entry</b> — Launch directly from the DSH right sidebar</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/02-files.jpg">
        <img src="docs/screenshots/02-files.jpg" width="100%" alt="Live Terminal and SFTP File Explorer" />
      </a>
      <br />
      <sub><b>2. Live Terminal + SFTP Files</b> — Synced directory tree, path jump & transfers</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/03-monitor.jpg">
        <img src="docs/screenshots/03-monitor.jpg" width="100%" alt="Lightweight System Monitor" />
      </a>
      <br />
      <sub><b>3. Lightweight System Monitor</b> — Agentless 4s CPU, memory, network, disk & processes</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/04-ai-collab.jpg">
        <img src="docs/screenshots/04-ai-collab.jpg" width="100%" alt="AI Collaboration and Local Auth Isolation" />
      </a>
      <br />
      <sub><b>4. AI Collaboration & Auth Isolation</b> — 100-command local history; passwords never enter chat</sub>
    </td>
  </tr>
</table>

---

## ✨ Features

| Module | Capabilities |
| :--- | :--- |
| **🖥️ Live PTY Terminal** | Full-color `xterm.js` PTY terminal with real-time streaming output for every AI command. Click anytime to take over via keyboard (e.g. `sudo` prompts), with clear, scroll-to-bottom, host switching, and collapsible workspace controls. |
| **📁 SFTP File Manager** | Synced left folder tree & right detail table with instant path jump; multi-file & drag-and-drop upload plus streaming download with live progress bars (auto-dismiss on finish); right-click menu (download / rename / move / delete), drag-to-move onto folders, and automatic AI diff highlights. |
| **📊 System Monitor** | Zero server-side agent required. Polls every 4s for CPU usage & cores, memory & swap, network RX/TX sparklines, all mounted partitions (`Avail/Size`), and top processes sorted by memory or CPU. |
| **⚡ AI Command History** | Persists up to **100 recent AI commands** per session on disk (with descriptions, durations, and exit codes) across DSH restarts, with one-click clear. |
| **🎨 Typography & Themes** | Crisp `JetBrains Mono` 15px font for terminal & code preview, with 4 switchable themes: **Follow Host / Neon Cyber / Tokyo Night / Minimal Light**. |

---

## 🚀 Installation

### Option 1: Install via npm / DSH Plugin Manager (Recommended)

Package name: **`dsh-ssh-cockpit`** ([npmjs.com/package/dsh-ssh-cockpit](https://www.npmjs.com/package/dsh-ssh-cockpit))

```bash
npm install dsh-ssh-cockpit
```

> If your mirror has not synced yet, specify the official npm registry:
> ```bash
> npm install dsh-ssh-cockpit --registry=https://registry.npmjs.org
> ```

**In DeepSeek Harness:**
1. Open **Plugins → Add Plugin** and enter **`dsh-ssh-cockpit`** (or ask the DSH assistant: *"Install the DSH plugin `dsh-ssh-cockpit` from npm"*).
2. **Fully quit and relaunch DeepSeek Harness Desktop** so the Host service loads cleanly.

### Option 2: Download Release Archive

1. Download `dsh-ssh-cockpit-v1.0.0-bundle.zip` from **[Releases · v1.0.0](https://github.com/xxll569/dsh-ssh-cockpit/releases/tag/v1.0.0)** and extract it to a local folder (e.g. `D:\plugins\dsh-ssh-cockpit`).
2. In DeepSeek Harness, open **Plugins → Add Local Plugin** and select the extracted folder (containing `package.json` and `cordis.patch.yml`).
3. **Fully quit and relaunch DeepSeek Harness Desktop**.

### Option 3: Clone Repository

```bash
git clone https://github.com/xxll569/dsh-ssh-cockpit.git
```

Select the **`bundle/`** directory in DSH **Plugins → Add Local Plugin**, then restart DSH. (`bundle/` already includes the prebuilt `index.js` and `client.js` with no extra dependencies required.)

---

## 📖 Usage

1. **Connect to a server**: Click **SSH remote cockpit** in the right sidebar, then enter Host/IP, Port (`22`), Username, and Password (leave password blank to try local `~/.ssh/id_ed25519` or `id_rsa`). Recent hosts store only the host and username — **never passwords**.
2. **Collaborate with AI**: Ask the agent to inspect or configure your remote server; it runs commands and edits files through the shared session while everything streams live on the right.

| Action | How to Use |
| :--- | :--- |
| **Jump / Open** | Type a remote path in the address bar and press `Enter`, or click `↑` for the parent directory |
| **Upload** | Click `↑ 上传` for multi-select, or drag local files directly onto the right file list (up to 200 MB) |
| **Download** | Right-click a file → `下载到本地`, or click `↓ 下载` in the top-right corner of file preview |
| **Rename / Delete** | Right-click any item in the folder tree or file table (delete requires inline confirmation) |
| **Move** | Drag a row onto the left folder tree / subfolder row, or right-click → `移动到...` |

---

## 🔒 Security Architecture

Credentials are strictly isolated from AI context by design:

```mermaid
flowchart LR
    U["User enters password in right sidebar"] -->|"Trusted Host RPC only"| H["DSH Host Process (ssh2)"]
    H <-->|"Encrypted PTY & SFTP"| S["Remote Server"]
    AI["AI Assistant"] <-->|"ssh_exec / ssh_read_file etc."| H
    U -. "Passwords never enter prompts, logs, or chat" .-x AI
```

---

<details>
<summary><b>🛠️ Developer Reference: Host Tools & Build from Source</b></summary>

- **Registered AI Tools**: `ssh_status` · `ssh_connect` · `ssh_exec` · `ssh_list_dir` · `ssh_read_file` · `ssh_write_file`
- **Build from source**:

```bash
cd builder
pnpm install
npx tsc --noEmit
node build.mjs
```

Outputs are bundled into `bundle/index.js` and `bundle/client.js`.

</details>

---

## Community

Welcome to [LINUX DO](https://linux.do/), a "new ideal community".
