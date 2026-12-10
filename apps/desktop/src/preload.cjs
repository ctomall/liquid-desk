const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  minimize: () => ipcRenderer.send('window:action', 'minimize'),
  toggleMaximize: () => ipcRenderer.send('window:action', 'maximize'),
  close: () => ipcRenderer.send('window:action', 'close'),
  getState: () => ipcRenderer.invoke('window:get-state'),
  openModule: (module) => ipcRenderer.invoke('window:open-module', module),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  getUpdateState: () => ipcRenderer.invoke('update:get-state'),
  stageUpdate: () => ipcRenderer.invoke('update:stage'),
  restart: () => ipcRenderer.send('app:restart'),
  onState: (callback) => {
    const handler = (_event, next) => callback(next);
    ipcRenderer.on('window:state', handler);
    return () => ipcRenderer.removeListener('window:state', handler);
  },
});
