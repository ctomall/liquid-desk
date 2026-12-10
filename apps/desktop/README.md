# LiquidDesk 桌面壳（Electron）

> 真实 Electron 45.7.0 窗口，不是浏览器页套壳。主进程使用 `contracts/window-fsm.ts` 生成的转移表驱动窗口状态；renderer 仍是 `apps/identity-console` 的 pg 控制台。

## 结构

```text
apps/desktop/
├── src/main.mjs             BrowserWindow / window-fsm / IPC
├── src/preload.cjs          contextBridge：最小化/最大化/关闭/state
├── src/window-runtime.mjs   由 WINDOW_TRANSITIONS 驱动的纯 reducer
├── src/generated/           tsc 从 contracts 生成（构建产物，已入库）
└── test/window-fsm.test.mjs 4 条 FSM 单测
```

## 运行

```bash
# 1) 先启动身份内核（pg）
node services/identity/src/cli.mjs serve --port 4310 --db liquid_desk_identity
# 2) 构建窗口运行时（契约变更后）
npm run desktop:build
# 3) 启动 Electron
npm run desktop:start
```

默认加载 `http://127.0.0.1:4310/console/`；可用 `CONSOLE_URL` 覆盖。Linux 无特权环境用 `ELECTRON_NO_SANDBOX=1`；macOS 不要关闭 sandbox。

## 截图

```bash
npm run desktop:screenshots
# xvfb-run + 1600×1000 屏幕，Electron 窗口 1440×900
```

产物：`/storage/artifacts/pro/identity-electron-20261210/screens/`（overview/users/roles/org）。

## 打包 / OTA

```bash
npm run desktop:package   # Linux unpacked → dist/desktop/LiquidDesk-linux-x64
npm run desktop:screenshots
```

- Linux unpacked 包（~275MB）和 **AppImage**（~120MB）已生成。
- AppImage 在 Xvfb 实跑并截图；AppImage 是只读 squashfs，**不能**用 app.asar adapter 替换内部 resources。
- unpacked 包的 app.asar staged apply 已实测（0.2.1→0.2.2）；AppImage 目标文件替换已实测到 0.2.2；macOS 签名/公证、Windows 签名未实现。
- 详见 [desktop-release](../../docs/desktop-release.md)。

## 安装 adapter

`src/install-adapter.mjs` 已接：

1. zip：解包 `app.asar` → 暂存 → 打包应用启动前替换 `resources/app.asar`。
2. AppImage：暂存新 `.AppImage` → 启动前校验 sha256 → 替换 `process.env.APPIMAGE` 目标文件。
3. 实测：unpacked 0.2.1→0.2.2 app.asar；AppImage 目标文件 sha256 与新 0.2.2 一致，解包后 app.asar `package.json` version=**0.2.2**。

**边界**：AppImage 文件替换已实测到目标文件/内部版本；运行中的 AppImage 完整 relaunch 未做 E2E。macOS dmg/Windows NSIS、签名/公证、回滚仍未实现。

## 已验收

- Electron 45.7.0 真窗口，`frame:false`、自绘 titlebar、`window-fsm` 状态 `ready`（revision 4）。
- 1440×900 视口、0 页面错误、L1 玻璃降级（`native-bridge-missing`，Linux 无 macOS 原生桥）。
- `WINDOW_TRANSITIONS` 的 create/materialize/loading/ready、hide/show、close/closed、RETRY guard 由 4 条单测覆盖。
- `desktop:test` 7/7 进入 `npm run gate`（window FSM 4 + install adapter 3）。

## 未验收 / 边界

- **maximize**：Xvfb 没有窗口管理器，`BrowserWindow.maximize()` 不改变 `isMaximized()`；未做视觉验收。macOS 原生窗口管理器下需真机复验。
- 透明/玻璃材质在 Linux Xvfb 只渲染 CSS 回退，不代表 macOS 27 真材质。
- Linux unpacked/AppImage 已生成；macOS dmg/公证、Windows 安装器未做。
- AppImage 目标文件替换已实测；运行中 AppImage 的完整 relaunch 未做 E2E。
- 安装 adapter 只替换 app.asar；Electron 二进制/安装器替换未做。
- renderer 仍是参考控制台，不是 Stitch 图；Stitch 仍 PENDING。

## 契约

- `contracts/window-fsm.ts`：8 状态 / 14 事件 / 32 转移；`window-runtime.mjs` 不复制转移表，直接 import 生成的 `WINDOW_TRANSITIONS`。
- `contracts/window-contract.ts`：窗口角色/尺寸/拖拽/焦点/降级；生成脚本用 `tsc --noCheck`，因为契约里存在已知 token 类型漂移，不阻塞运行时生成，契约本身仍由 `npm run validate` 把关。
