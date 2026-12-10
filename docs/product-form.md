# 产品形态：桌面应用，不是浏览器网页系统

> 结论：**当前设计的是桌面应用（Electron 外壳 + Web 技术 renderer），不是浏览器里的网页系统/SaaS。**
> Web 技术只覆盖渲染层；窗口 chrome、traffic lights、vibrancy、安装包与 OTA 都是桌面能力。
> 如果真正目标是网页系统，必须按 §4 改契约，不能只改几行文案。

## 1. 证据（文档里已经写死）

| 位置 | 原文/事实 | 说明 |
| --- | --- | --- |
| [brief §0](brief/engineering-brief.md) | 交付形态：Electron 桌面应用；主窗口 + 可拆出面板 + 模态对话框 + utility | 不是浏览器页面 |
| [brief §3.5](brief/engineering-brief.md) | hiddenInset 标题栏、红黄绿、drag region、窗口缩放 | 典型桌面窗口契约 |
| [brief §3.6](brief/engineering-brief.md) | `BrowserWindow.vibrancy`、L0/L1/L2、native bridge | 桌面材质，不是 CSS 网页背景 |
| [stitch prompt](stitch/prompt-pack.md) | “desktop application window, not a website, not mobile”；不画浏览器 chrome | 视觉交付的硬约束 |
| [OTA README](../ota/README.md) | dmg/zip/exe/msi/AppImage；Electron main 进程安装 adapter | 桌面安装/升级，不是网页部署 |
| [窗口契约](../contracts/window-contract.ts) | main/panel/dialog/utility、titlebar、traffic lights、FSM | 浏览器没有这些对象 |

## 2. 哪部分是 Web，哪部分是桌面

| 层 | 技术 | 形态 |
| --- | --- | --- |
| 渲染层 | React + CSS Modules + CSS 变量 + HTML | **Web 技术**，但运行在 Electron Chromium |
| 设计 token | CSS variables / `tokens.css` | Web 技术，可复用到 Web |
| 组件契约 | props/states/tokenSlots/a11y | Web 组件语义，可复用到 Web |
| 窗口外壳 | BrowserWindow、vibrancy、traffic lights、drag region | **桌面** |
| 多窗口/面板 | main/panel/dialog/utility、dock/detach | **桌面** |
| 状态/持久化 | main 单写者、userData、原子写 | **桌面**（Web 需改为服务端/浏览器存储） |
| 发布/OTA | GitHub Releases、dmg/zip、签名/公证、安装 adapter | **桌面**（Web 是部署/版本发布） |

**一句话：** “用 Web 技术画 UI” ≠ “网页系统”。当前是 **桌面应用**，只是 renderer 用了 Web 栈。

## 3. 为什么容易误读

- `/home/pro/cto-crm` 里大部分可执行资产是 HTML/CSS/TS 和 Node 脚本，看起来像 Web 项目。
- `contracts/tokens.json` 输出的 `tokens.css` 是 Web 资产；但它是 renderer 的样式源，不是“浏览器网页”的证明。
- stitch prompt 要求“桌面应用窗口”，但读者可能只看到“1440×900 / CSS / React”。

## 4. 如果真正目标是网页系统

这不是小改，需要按 **H-27** 重新拍板，并重写以下契约：

| 现有桌面契约 | Web 系统替代 |
| --- | --- |
| main/panel/dialog/utility 窗口 | 路由/布局/抽屉/弹层；没有 BrowserWindow |
| hiddenInset titlebar / 红黄绿 / drag region | 浏览器标签栏/页面 header；不能画假 traffic lights |
| `BrowserWindow.vibrancy` / L0/L1/L2 | CSS `backdrop-filter` + 降级；无 native bridge |
| main 单写者 + IPC | 服务端 API/BFF + 前端 store；鉴权/会话/Cookie |
| userData 原子写 + 迁移 | 服务端数据库/对象存储；浏览器存储只做缓存 |
| GitHub Releases + dmg/exe + OTA | 静态部署/容器发布/版本灰度；PWA 可选 |
| 桌面快捷键/菜单 | 浏览器快捷键 + 页面内命令面板；不劫持系统键 |
| WCAG 2.2 AA + 窗口焦点 | 同一标准 + 浏览器焦点/路由焦点管理 |

**可复用：** tokens、组件契约、对比度门禁、部分状态机（改成路由/面板状态）、stitch 视觉语言。
**不可直接复用：** 窗口契约、vibrancy/L2、桌面 OTA、main/preload/IPC、桌面持久化。

## 5. 待拍板

| 项 | 结论 | Owner | 截止 |
| --- | --- | --- | --- |
| H-27 产品形态：桌面 Electron vs 网页系统 | **默认桌面**；若改 Web，另起 `contracts/web-*` 与 brief v0.3.0，不静默改 | 产品 + 架构 | 2026-12-11 |

在 H-27 关闭前：
- 不把现有文档改写成“网页系统”；
- 不删除桌面窗口/OTA 契约；
- 不用 Web 部署替代 OTA 验收；
- 新增页面/路由需求先标 `[待确认 H-27]`。

## 6. 验证

```bash
# 文档链接
node -e "..."   # 见 docs/README 的链接检查约定
# 窗口/OTA 契约仍在
ls contracts/window-contract.ts contracts/window-fsm.ts ota/README.md
```

相关入口：[docs/README](README.md) · [engineering-brief](brief/engineering-brief.md) · [stitch prompt](stitch/prompt-pack.md) · [OTA](../ota/README.md)
