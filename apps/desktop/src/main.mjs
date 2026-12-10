// LiquidDesk Electron shell: one window per module, close/reopen via launcher menu/tray,
// macOS 27 Liquid Glass via vibrancy + layered CSS. Window FSM remains per-window.
import { app, BrowserWindow, ipcMain, Menu, Tray, nativeImage, globalShortcut } from 'electron';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWindowMachine } from './window-runtime.mjs';
import { resolveGlassTier } from './generated/window-fsm.mjs';
import { createUpdateManager } from './update-manager.mjs';
import { applyPending } from './install-adapter.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..', '..');
const CONSOLE_URL = process.env.CONSOLE_URL ?? 'http://127.0.0.1:4310/console/';
const TRAY_ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAABIklEQVR42u3XW07CQBSA4a5GoHITRMDivggICN4QEAUVuW6AVfWGgF3EYSCpISZMp3XmTGKY5Lz0od//0Gk7inJcPldxDkXaCIdD1zqEKwaEqwZEagaoNyaodRNOGyZEby3gHvIDl3XwwqN3FsTuLYg/2HxCtjc4KRHYJx5/tCHRtCH5tIDAETzwZGsBZ+0AETzxVOdrN8wRIvD0M5kuY0SQB44FP39ZegeIxDOvZHoeESz7/C/4RX91OAADz76ReT8Qsb2Igec+1pQABDw/oARg4PlPSgAGfjn8pgQg4NqIEoCBa2NKAAZemDj0d4E03A0QiRemDtv3QBruBojAr2aOv38Cafh+hDR8P0Ia/vu3PMgDJ+R8wLLPUU5I6Eezf7s2eKhSjJ/h2bIAAAAASUVORK5CYII=';

const MODULES = new Map([
  ['overview', { title: 'LiquidDesk · 概览', width: 1440, height: 900 }],
  ['users', { title: 'LiquidDesk · 用户', width: 1280, height: 860 }],
  ['roles', { title: 'LiquidDesk · 角色', width: 1320, height: 880 }],
  ['org', { title: 'LiquidDesk · 组织', width: 1280, height: 860 }],
  ['positions', { title: 'LiquidDesk · 岗位', width: 1280, height: 860 }],
  ['audit', { title: 'LiquidDesk · 审计', width: 1320, height: 880 }],
  ['ai', { title: 'LiquidDesk · AI', width: 1320, height: 880 }],
]);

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

if (!app.requestSingleInstanceLock()) app.exit(0);

const windows = new Map();
let updates = null;
let tray = null;
let quitting = false;

function recordFor(webContents) {
  for (const record of windows.values()) if (record.win.webContents === webContents) return record;
  return null;
}

function stateFor(record) {
  return {
    status: record.machine.status,
    revision: record.machine.revision,
    role: 'module',
    module: record.module,
    glassTier: glass.tier,
    glassReason: glass.reason,
    maximized: Boolean(record.win && !record.win.isDestroyed() && record.win.isMaximized()),
    version: process.env.CURRENT_VERSION ?? app.getVersion(),
  };
}

function sendState(record) {
  if (!record.win.isDestroyed() && !record.win.webContents.isLoading()) record.win.webContents.send('window:state', stateFor(record));
}

function dispatch(record, event) {
  const result = record.machine.dispatch(event);
  if (result.ok) sendState(record);
  return result;
}

function broadcast(channel, payload) {
  for (const record of windows.values()) {
    if (!record.win.isDestroyed() && !record.win.webContents.isLoading()) record.win.webContents.send(channel, payload);
  }
}

function moduleUrl(module) {
  const url = new URL(CONSOLE_URL);
  url.searchParams.set('desktop', '1');
  url.searchParams.set('module', module);
  return url.toString();
}

function openModule(module, { focus = true } = {}) {
  if (!MODULES.has(module)) return false;
  const existing = windows.get(module);
  if (existing) {
    if (existing.win.isMinimized()) existing.win.restore();
    existing.win.show();
    if (focus) existing.win.focus();
    return true;
  }

  const machine = createWindowMachine();
  const meta = MODULES.get(module);
  const record = { module, machine, win: null };
  const win = new BrowserWindow({
    width: meta.width,
    height: meta.height,
    minWidth: 960,
    minHeight: 640,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: true,
    roundedCorners: true,
    vibrancy: process.platform === 'darwin' ? 'under-window' : undefined,
    visualEffectState: 'active',
    title: meta.title,
    webPreferences: {
      preload: join(HERE, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  record.win = win;
  windows.set(module, record);
  win.setMenuBarVisibility(false);
  dispatch(record, 'CREATE');
  dispatch(record, 'MATERIALIZED');
  win.webContents.on('did-finish-load', () => {
    dispatch(record, 'RENDERER_READY');
    win.show();
    if (focus) win.focus();
    sendState(record);
  });
  win.webContents.on('render-process-gone', () => dispatch(record, 'CRASH'));
  win.on('focus', () => dispatch(record, 'FOCUS_CHANGED'));
  win.on('blur', () => dispatch(record, 'FOCUS_CHANGED'));
  win.on('restore', () => dispatch(record, 'SHOW'));
  win.on('maximize', () => sendState(record));
  win.on('unmaximize', () => sendState(record));
  win.on('closed', () => windows.delete(module));
  win.loadURL(moduleUrl(module));
  return true;
}

function focusAny() {
  const first = windows.values().next().value;
  if (first) {
    if (first.win.isMinimized()) first.win.restore();
    first.win.show();
    first.win.focus();
  } else {
    openModule('overview');
  }
}

function buildMenu() {
  const moduleItems = [...MODULES.entries()].map(([module, meta]) => ({
    label: meta.title.replace('LiquidDesk · ', ''),
    click: () => openModule(module),
  }));
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: '模块', submenu: moduleItems },
    { label: '窗口', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { label: '全部关闭', click: () => { for (const record of windows.values()) record.win.close(); } }] },
    { role: 'editMenu' },
    { role: 'viewMenu' },
  ]));
}

function buildTray() {
  try {
    tray = new Tray(nativeImage.createFromDataURL(TRAY_ICON));
    tray.setToolTip('LiquidDesk');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '打开概览', click: () => openModule('overview') },
      { type: 'separator' },
      ...[...MODULES.keys()].map((module) => ({ label: MODULES.get(module).title.replace('LiquidDesk · ', ''), click: () => openModule(module) })),
      { type: 'separator' },
      { label: '退出 LiquidDesk', click: () => { quitting = true; app.quit(); } },
    ]));
    tray.on('click', () => openModule('overview'));
  } catch (error) {
    console.warn('tray unavailable', error);
  }
}

ipcMain.handle('window:get-state', (event) => {
  const record = recordFor(event.sender);
  return record ? stateFor(record) : null;
});
ipcMain.handle('window:open-module', (_event, module) => openModule(String(module)));
ipcMain.handle('update:check', () => updates.check());
ipcMain.handle('update:download', () => updates.download());
ipcMain.handle('update:get-state', () => updates.getState());
ipcMain.handle('update:stage', () => updates.stage());
ipcMain.on('app:restart', () => { app.relaunch(); app.exit(0); });
ipcMain.on('window:action', (event, action) => {
  const record = recordFor(event.sender);
  if (!record || record.win.isDestroyed()) return;
  if (action === 'close') {
    if (dispatch(record, 'CLOSE_REQUEST').ok) record.win.close();
  } else if (action === 'minimize') {
    dispatch(record, 'HIDE');
    record.win.minimize();
  } else if (action === 'maximize') {
    if (record.win.isMaximized()) record.win.unmaximize(); else record.win.maximize();
    sendState(record);
  } else if (action === 'restore') {
    record.win.restore();
    dispatch(record, 'SHOW');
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
  updates = createUpdateManager({
    send: (next) => broadcast('update:state', next),
    currentVersion: process.env.CURRENT_VERSION ?? app.getVersion(),
    publicKeyPath: process.env.OTA_PUBLIC_KEY_PATH ?? join(ROOT, 'ota', 'keys', 'ota-public.pem'),
    feedUrl: process.env.OTA_FEED_URL ?? 'https://github.com/ctomall/liquid-desk/releases/latest/download/latest.json',
    allowInsecure: process.env.OTA_ALLOW_INSECURE === '1',
    tempDir: join(app.getPath('temp'), 'liquid-desk-updates'),
    userData: app.getPath('userData'),
  });
  buildMenu();
  buildTray();
  globalShortcut.register('CommandOrControl+Shift+L', () => focusAny());
  openModule('overview');
}).catch((error) => {
  console.error(error);
  app.exit(1);
});

app.on('second-instance', () => focusAny());
app.on('activate', () => focusAny());
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { if (quitting) app.quit(); });
