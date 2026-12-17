import { execFileSync, spawn } from 'node:child_process';

const PORTS = [
  Number(process.env.API_PORT || 5000),
  Number(process.env.WEB_PORT || 5173),
].filter((port) => Number.isFinite(port) && port > 0);

const repoRoot = process.cwd().toLowerCase();

function getProcessTableWindows() {
  const script =
    'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine | ConvertTo-Json -Compress';
  try {
    const output = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      encoding: 'utf8',
      windowsHide: true,
    });
    const parsed = JSON.parse(output.trim() || '[]');
    const rows = Array.isArray(parsed) ? parsed : [parsed];
    return rows.map((row) => ({
      pid: Number(row.ProcessId),
      ppid: Number(row.ParentProcessId),
      name: String(row.Name || ''),
      cmd: String(row.CommandLine || ''),
    }));
  } catch {
    return [];
  }
}

function getListeningPidsWindows() {
  const listeners = new Map();
  let output = '';
  try {
    output = execFileSync('netstat', ['-ano'], { encoding: 'utf8', windowsHide: true });
  } catch {
    return listeners;
  }
  for (const line of output.split(/\r?\n/)) {
    const match = line.trim().match(/^TCP\s+\S+:(\d+)\s+\S+\s+LISTENING\s+(\d+)$/i);
    if (!match) continue;
    const port = Number(match[1]);
    const pid = Number(match[2]);
    if (!listeners.has(port)) listeners.set(port, new Set());
    listeners.get(port).add(pid);
  }
  return listeners;
}

function killDevProcessesWindows(ports) {
  const processes = getProcessTableWindows();
  if (!processes.length) return;
  const byPid = new Map(processes.map((p) => [p.pid, p]));

  // Never kill ourselves or any of our ancestors (npm run restart, shell, etc.).
  const protectedPids = new Set([process.pid]);
  let cursor = process.pid;
  for (let i = 0; i < 40; i++) {
    const proc = byPid.get(cursor);
    if (!proc || !proc.ppid || protectedPids.has(proc.ppid)) break;
    protectedPids.add(proc.ppid);
    cursor = proc.ppid;
  }

  const targets = new Set();

  // 1. Anything listening on the app ports (IPv4 or IPv6).
  const listeners = getListeningPidsWindows();
  for (const port of ports) {
    for (const pid of listeners.get(port) || []) {
      if (!protectedPids.has(pid)) targets.add(pid);
    }
  }

  // 2. Any leftover Vite / tsx / concurrently process belonging to this repo.
  for (const proc of processes) {
    const cmd = proc.cmd.toLowerCase();
    if (
      proc.name.toLowerCase() === 'node.exe' &&
      cmd.includes(repoRoot) &&
      /(vite|tsx|concurrently)/.test(cmd) &&
      !protectedPids.has(proc.pid)
    ) {
      targets.add(proc.pid);
    }
  }

  // 3. Walk up to npm/cmd wrappers that launched those dev processes.
  const isDevWrapper = (proc) => {
    if (!proc || protectedPids.has(proc.pid)) return false;
    const name = proc.name.toLowerCase();
    if (name !== 'node.exe' && name !== 'cmd.exe') return false;
    const cmd = proc.cmd.toLowerCase();
    return (
      /npm-cli\.js.*run\s+(dev|dev:all|server:dev|restart)/.test(cmd) ||
      cmd.includes('concurrently') ||
      cmd.includes('scripts\\restart.mjs') ||
      cmd.includes('scripts/restart.mjs')
    );
  };

  for (const pid of [...targets]) {
    let proc = byPid.get(pid);
    for (let i = 0; i < 8 && proc; i++) {
      const parent = byPid.get(proc.ppid);
      if (!parent || protectedPids.has(parent.pid) || !isDevWrapper(parent)) break;
      targets.add(parent.pid);
      proc = parent;
    }
  }

  for (const pid of targets) {
    if (protectedPids.has(pid)) continue;
    try {
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
      console.log(`[restart] Stopped process ${pid}`);
    } catch {
      // Already exited or not permitted.
    }
  }
}

function killDevProcessesUnix(ports) {
  for (const port of ports) {
    let output = '';
    try {
      output = execFileSync('lsof', ['-ti', `tcp:${port}`, '-sTCP:LISTEN'], { encoding: 'utf8' });
    } catch {
      continue;
    }
    for (const pid of output.split(/\s+/).filter(Boolean)) {
      if (Number(pid) === process.pid) continue;
      try {
        process.kill(Number(pid), 'SIGKILL');
        console.log(`[restart] Stopped process ${pid} on port ${port}`);
      } catch {
        // Already exited or not permitted.
      }
    }
  }
}

if (process.platform === 'win32') killDevProcessesWindows(PORTS);
else killDevProcessesUnix(PORTS);

await new Promise((resolve) => setTimeout(resolve, 500));

console.log(`[restart] Starting API (port ${PORTS[0]}) and web app (port ${PORTS[1] ?? 5173})...`);
const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const child = spawn(npmCommand, ['run', 'dev:all'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 0);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    try {
      child.kill(signal);
    } catch {
      // ignore
    }
  });
}
