import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('lander', {
  version: '0.1.0',
  getBackendStatus: () => ipcRenderer.invoke('lander:get-backend-status'),
  restartBackend: () => ipcRenderer.invoke('lander:restart-backend'),
  saveProject: (payload: unknown) => ipcRenderer.invoke('lander:save-project', payload),
  loadProject: () => ipcRenderer.invoke('lander:load-project')
});
