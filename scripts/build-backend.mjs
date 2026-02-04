import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const rootDir = path.resolve(path.dirname(__filename), '..');
const backendDir = path.join(rootDir, 'backend');
const isWin = process.platform === 'win32';

const venvDefault = path.join(backendDir, '.venv');
const venvBuild = path.join(backendDir, '.venv-build');
const venvDir = fs.existsSync(venvDefault) ? venvDefault : venvBuild;

const venvPython = isWin
  ? path.join(venvDir, 'Scripts', 'python.exe')
  : path.join(venvDir, 'bin', 'python');

const run = (cmd, args, options = {}) => {
  const result = spawnSync(cmd, args, { stdio: 'inherit', ...options });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
};

const findSystemPython = () => {
  const candidates = isWin ? ['py', 'python'] : ['python3', 'python'];
  for (const candidate of candidates) {
    const probe = spawnSync(candidate, ['--version'], { stdio: 'ignore' });
    if (probe.status === 0) {
      return candidate;
    }
  }
  return null;
};

const systemPython = findSystemPython();
if (!systemPython && !fs.existsSync(venvPython)) {
  console.error('Python not found. Install Python 3.10+ and retry.');
  process.exit(1);
}

if (!fs.existsSync(venvPython)) {
  run(systemPython, ['-m', 'venv', venvDir]);
}

const python = fs.existsSync(venvPython) ? venvPython : systemPython;

run(python, ['-m', 'pip', 'install', '-e', '.'], { cwd: backendDir });
run(python, ['-m', 'pip', 'install', 'pyinstaller'], { cwd: backendDir });

const pyinstallerArgs = [
  '-m',
  'PyInstaller',
  '--clean',
  '--noconfirm',
  '--onefile',
  '--name',
  'lander-backend',
  'app/launcher.py'
];

run(python, pyinstallerArgs, { cwd: backendDir });

const distDir = path.join(backendDir, 'dist');
console.log(`Backend binary built in ${distDir}`);
