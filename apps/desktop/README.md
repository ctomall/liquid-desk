# LiquidDesk 桌面壳（Electron）

> 真实 Electron 45.7.0 窗口，不是浏览器页套壳。**一个模块一个窗口**：概览/用户/角色/组织/岗位/审计/AI 各自独立窗口；关闭窗口不退出应用，可从托盘、应用菜单、全局快捷键或再次启动应用重新打开。

## 结构

```text
apps/desktop/src/main.mjs       每模块 BrowserWindow + tray/menu + IPC
apps/desktop/src/preload.cjs    contextBridge: minimize/maximize/close/openModule/state
apps/desktop/src/window-runtime  window-fsm 纯 reducer（每窗口一个实例）
apps/desktop/test/              7 条 FSM + install adapter 单测
```

## 窗口模型

- 启动：打开 `overview` 窗口。
- 侧栏点击其他模块：打开**该模块自己的窗口**；已打开则聚焦，不把多个模块塞进同一窗口。
- 关闭：窗口关闭，进程保留；全部关闭后进程仍在托盘/快捷键。
- 重开：
  - 托盘菜单 / 应用菜单「模块」
  - `Cmd/Ctrl+Shift+L`
  - 再次启动应用（single-instance → `second-instance` → 打开/聚焦）
  - macOS Dock 点击（`activate`）
- 每个窗口 URL 带 `?desktop=1&module=<module>`；renderer 只渲染这一个模块，侧栏点击走 `openModule` IPC，不原地切页。

## Liquid Glass

- macOS：`vibrancy: 'under-window'`、透明无边框窗口、`visualEffectState:'active'`。
- 全平台 CSS：多层玻璃背景、`backdrop-filter`（blur/saturate/brightness）、specular 高光、noise、内描边、分层阴影；所有视觉值来自 `contracts/tokens.json` 生成的 CSS 变量。
- Linux/Xvfb：没有 macOS 原生 vibrancy，只能验证 CSS 回退，不能宣称 macOS 真材质。
- 减少透明度/高对比：`prefers-reduced-transparency` / `prefers-contrast` 回退为不透明玻璃。

## 验收

```bash
npm run desktop:test      # 7/7
npm run gate              # identity 15/15 + desktop 7/7 + contracts/modules/stitch
```

实测（Xvfb/Electron 45.7.0）：

- 概览窗口 1440×900，用户模块窗口 1280×860。
- 点击用户模块 → 新窗口；关闭 → 窗口数 2→1；重新 `openModule` → 1→2。
- 关闭全部 → 0，Electron 进程仍存活；再次启动应用 → single-instance 重开概览窗口 1。
- 页面错误 0；标题栏显示模块名与 `macOS 27 · Liquid Glass`。

截图：
- `/storage/artifacts/pro/liquid-glass-module-windows-20261210/electron-glass-overview.png`
- `.../electron-glass-users-window.png`
- `.../electron-glass-users-reopened.png`
- `.../electron-glass-reopened.png`

## 边界

- macOS 原生 vibrancy/真机材质未在本 Linux 主机验证；当前截图是 CSS 回退。
- Xvfb 无窗口管理器，maximize/zoom 视觉未验收；`window-fsm` 单测覆盖状态转移。
- 托盘在无 DBus 的 Xvfb 中不可用；已用 second-instance 验证关闭全部后的重开路径。
- AppImage/OTA 逻辑未改；renderer 仍是参考控制台，不是 Stitch 图。
