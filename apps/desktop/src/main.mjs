// LiquidDesk Electron shell：无边框窗口 + window-fsm 状态机 + 远程/本地身份控制台。
// 开发环境可设 ELECTRON_NO_SANDBOX=1；生产 macOS 不应关闭 sandbox。
import { app, BrowserWindow, ipcMain } from 'electron';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWindowMachine } from './window-runtime.mjs';
import { resolveGlassTier } from './generated/window-fsm.mjs';
import { createUpdateManager } from './update-manager.mjs';
import { applyPending } from './install-adapter.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..', '..');
const CONSOLE_URL = process.env.CONSOLE_URL ?? 'http://127.0.0.1:4310/console/';

if (process.env.ELECTRON_NO_SANDBOX === '1') app.commandLine.appendSwitch('no-sandbox');
if (process.env.ELECTRON_SOFTWARE_RENDERING === '1') app.disableHardwareAcceleration();

const glass = resolveGlassTier({
  osSupportsGlass: true,
  reduceTransparency: false,
  increaseContrast: false,
  lowPower: false,
  softwareRendering: false,
  gpuBlacklisted: false,
  bridge: process.platform === 'darwin' ? 'ready' : 'missing',
});

const machine = createWindowMachine();
let win = null;
let updates = null;

function state() {
  return {
    status: machine.status,
    revision: machine.revision,
    role: 'main',
    glassTier: glass.tier,
    glassReason: glass.reason,
    maximized: Boolean(win && !win.isDestroyed() && win.isMaximized()),
    version: process.env.CURRENT_VERSION ?? app.getVersion(),
  };
}

function sendState() {
  if (win && !win.isDestroyed() && !win.webContents.isLoading()) {
    win.webContents.send('window:state', state());
  }
}

function dispatch(event) {
  const result = machine.dispatch(event);
  if (result.ok) sendState();
  return result;
}

async function createWindow() {
  dispatch('CREATE');
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: true,
    roundedCorners: true,
    title: 'LiquidDesk · 身份与权限',
    webPreferences: {
      preload: join(HERE, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  win.setMenuBarVisibility(false);
  dispatch('MATERIALIZED');
  win.webContents.on('did-finish-load', () => {
    dispatch('RENDERER_READY');
    win.show();
    win.focus();
  });
  win.webContents.on('render-process-gone', () => {
    dispatch('CRASH');
  });
  win.on('focus', () => dispatch('FOCUS_CHANGED'));
  win.on('blur', () => dispatch('FOCUS_CHANGED'));
  win.on('restore', () => dispatch('SHOW'));
  win.on('closed', () => {
    if (machine.status !== 'closed') dispatch('CLOSED');
    app.quit();
  });
  await win.loadURL(CONSOLE_URL);
  updates = createUpdateManager({
    send: (next) => { if (win && !win.isDestroyed() && !win.webContents.isLoading()) win.webContents.send('update:state', next); },
    currentVersion: process.env.CURRENT_VERSION ?? app.getVersion(),
    publicKeyPath: process.env.OTA_PUBLIC_KEY_PATH ?? join(ROOT, 'ota', 'keys', 'ota-public.pem'),
    feedUrl: process.env.OTA_FEED_URL ?? 'https://github.com/ctomall/liquid-desk/releases/latest/download/latest.json',
    allowInsecure: process.env.OTA_ALLOW_INSECURE === '1',
    tempDir: join(app.getPath('temp'), 'liquid-desk-updates'),
    userData: app.getPath('userData'),
  });
}

ipcMain.handle('window:get-state', () => state());
ipcMain.handle('update:check', () => updates.check());
ipcMain.handle('update:download', () => updates.download());
ipcMain.handle('update:get-state', () => updates.getState());
ipcMain.handle('update:stage', () => updates.stage());
ipcMain.on('app:restart', () => { app.relaunch(); app.exit(0); });
ipcMain.on('window:action', (_event, action) => {
  if (!win || win.isDestroyed()) return;
  if (action === 'close') {
    if (dispatch('CLOSE_REQUEST').ok) win.close();
  } else if (action === 'minimize') {
    dispatch('HIDE');
    win.minimize();
  } else if (action === 'maximize') {
    if (win.isMaximized()) win.unmaximize(); else win.maximize();
    sendState();
  } else if (action === 'restore') {
    win.restore();
    dispatch('SHOW');
  }
});

app.whenReady().then(async () => {
  try {
    const applied = await applyPending({ userData: app.getPath('userData'), resourcesPath: process.resourcesPath, isPackaged: app.isPackaged, appImagePath: process.env.APPIMAGE });
    if (applied.status === 'applied') {
      console.log(`applied pending update ${applied.version}; relaunching`);
      app.relaunch(applied.kind === 'AppImage' && process.env.APPIMAGE ? { execPath: process.env.APPIMAGE } : undefined);
      app.exit(0);
      return;
    }
  } catch (error) {
    console.error('pending update apply failed', error);
  }
  await createWindow();
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
app.on('window-all-closed', () => app.quit());
