import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type BackendStatus = {
  ready: boolean;
  url: string | null;
  error?: string | null;
};

let backendProcess: ChildProcess | null = null;
let backendStatus: BackendStatus = { ready: false, url: null, error: null };

const BACKEND_PORT_START = 8000;
const BACKEND_PORT_ATTEMPTS = 20;

const resolveRepoRoot = () => path.resolve(__dirname, '..', '..', '..');
const resolveBackendDir = () =>
  app.isPackaged
    ? path.join(process.resourcesPath, 'backend')
    : path.join(resolveRepoRoot(), 'backend');

const resolveBackendExecutable = () => {
  if (!app.isPackaged) return null;
  const backendDir = resolveBackendDir();
  const exeName = process.platform === 'win32' ? 'lander-backend.exe' : 'lander-backend';
  const directPath = path.join(backendDir, exeName);
  if (fsSync.existsSync(directPath)) {
    return directPath;
  }
  const nestedPath = path.join(backendDir, 'lander-backend', exeName);
  if (fsSync.existsSync(nestedPath)) {
    return nestedPath;
  }
  return null;
};

const resolvePythonPath = (backendDir: string) => {
  const venvUnix = path.join(backendDir, '.venv', 'bin', 'python');
  const venvWindows = path.join(backendDir, '.venv', 'Scripts', 'python.exe');
  if (fsSync.existsSync(venvUnix)) return venvUnix;
  if (fsSync.existsSync(venvWindows)) return venvWindows;
  return process.env.PYTHON ?? 'python3';
};

const isPortAvailable = (port: number) =>
  new Promise<boolean>((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(port, '127.0.0.1');
  });

const findAvailablePort = async (start: number, attempts: number) => {
  for (let offset = 0; offset < attempts; offset += 1) {
    const port = start + offset;
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  return start;
};

const waitForHealth = async (url: string, timeoutMs = 15000) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(`${url}/health`);
      if (response.ok) {
        return true;
      }
    } catch {
      // ignore
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
};

const stopBackend = () => {
  if (backendProcess && !backendProcess.killed) {
    backendProcess.kill();
  }
  backendProcess = null;
  backendStatus = { ready: false, url: backendStatus.url, error: backendStatus.error };
};

const startBackend = async () => {
  if (backendStatus.ready) {
    return backendStatus;
  }

  const envUrl = process.env.LANDER_BACKEND_URL;
  if (envUrl) {
    backendStatus = {
      ready: await waitForHealth(envUrl, 5000),
      url: envUrl,
      error: null
    };
    return backendStatus;
  }

  const port = await findAvailablePort(BACKEND_PORT_START, BACKEND_PORT_ATTEMPTS);
  const url = `http://127.0.0.1:${port}`;
  backendStatus = { ready: false, url, error: null };

  if (await waitForHealth(url, 500)) {
    backendStatus = { ready: true, url, error: null };
    return backendStatus;
  }

  const backendDir = resolveBackendDir();
  const pythonPath = resolvePythonPath(backendDir);
  const dataDir = path.join(app.getPath('userData'), 'tables');
  const env = {
    ...process.env,
    LANDER_DESKTOP: '1',
    LANDER_DATA_DIR: dataDir,
    LANDER_BACKEND_PORT: String(port)
  };

  const customCmd = process.env.LANDER_BACKEND_CMD;
  const packagedExecutable = resolveBackendExecutable();
  if (customCmd) {
    backendProcess = spawn(customCmd, {
      cwd: backendDir,
      env,
      shell: true,
      stdio: 'ignore'
    });
  } else if (packagedExecutable) {
    backendProcess = spawn(packagedExecutable, {
      cwd: backendDir,
      env,
      stdio: 'ignore'
    });
  } else {
    const args = [
      '-m',
      'uvicorn',
      'app.main:create_app',
      '--factory',
      '--port',
      String(port)
    ];
    if (!app.isPackaged) {
      args.push('--reload');
    }
    backendProcess = spawn(pythonPath, args, {
      cwd: backendDir,
      env,
      stdio: 'ignore'
    });
  }

  backendProcess?.on('exit', (code) => {
    backendStatus = {
      ready: false,
      url,
      error: `Backend exited (code ${code ?? 'unknown'})`
    };
  });

  const ready = await waitForHealth(url);
  backendStatus = {
    ready,
    url,
    error: ready ? null : 'Backend failed to start'
  };
  return backendStatus;
};

const createWindow = () => {
  const win = new BrowserWindow({
    width: 1320,
    height: 820,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#0f1012',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  const isDev = !app.isPackaged;
  const devUrl = process.env.VITE_DEV_SERVER_URL ?? 'http://localhost:5173';

  if (isDev) {
    win.loadURL(devUrl).catch(() => {
      // Ignore dev server load errors during startup.
    });
  } else {
    const rendererPath = path.join(__dirname, '../renderer/index.html');
    win.loadFile(rendererPath);
  }
};

ipcMain.handle('lander:get-backend-status', async () => backendStatus);
ipcMain.handle('lander:restart-backend', async () => {
  stopBackend();
  return startBackend();
});
ipcMain.handle('lander:save-project', async (_event, payload) => {
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: 'Save Lander Project',
    defaultPath: path.join(app.getPath('documents'), 'lander-project.json'),
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (canceled || !filePath) {
    return { canceled: true };
  }
  await fs.writeFile(filePath, JSON.stringify(payload, null, 2), 'utf-8');
  return { canceled: false, path: filePath };
});
ipcMain.handle('lander:load-project', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: 'Open Lander Project',
    defaultPath: app.getPath('documents'),
    filters: [{ name: 'JSON', extensions: ['json'] }],
    properties: ['openFile']
  });
  if (canceled || filePaths.length === 0) {
    return { canceled: true };
  }
  const content = await fs.readFile(filePaths[0], 'utf-8');
  return { canceled: false, payload: JSON.parse(content) };
});

app.whenReady().then(async () => {
  await startBackend();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  stopBackend();
});

app.on('window-all-closed', () => {
  stopBackend();
  app.quit();
});
