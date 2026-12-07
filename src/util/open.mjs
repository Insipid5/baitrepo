import { spawn } from 'node:child_process';

/** Open a file with the OS default app. Best effort, never throws. */
export function openFile(file) {
  try {
    const win = process.platform === 'win32';
    const [cmd, args] = process.platform === 'darwin' ? ['open', [file]]
      : win ? ['cmd.exe', ['/d', '/c', 'start', '""', `"${file}"`]]
        : ['xdg-open', [file]];
    const child = spawn(cmd, args, { stdio: 'ignore', detached: !win, windowsVerbatimArguments: win });
    child.on('error', () => {});
    child.unref();
    return true;
  } catch { return false; }
}
