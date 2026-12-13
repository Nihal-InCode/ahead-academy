const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const children = [];
let shuttingDown = false;

function isPortAvailable(port) {
  return new Promise((resolve, reject) => {
    const probe = require('node:net').createServer();
    probe.once('error', (error) => {
      if (error.code === 'EADDRINUSE') resolve(false);
      else reject(error);
    });
    probe.once('listening', () => probe.close(() => resolve(true)));
    probe.listen(port, '0.0.0.0');
  });
}

function stop(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  for (const child of children) {
    if (!child.pid) continue;
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
    }
  }

  process.exitCode = code;
}

async function start() {
  const apiPort = Number(process.env.PORT || 8080);
  if (await isPortAvailable(apiPort)) {
    children.push(spawn(process.execPath, ['--watch', 'backend/server.js'], {
      cwd: root,
      stdio: 'inherit',
    }));
  } else {
    console.log(`[Local Development] API port ${apiPort} is already in use; keeping the existing server.`);
  }

  if (await isPortAvailable(3000)) {
    const command = process.platform === 'win32'
      ? spawn('cmd.exe', ['/d', '/s', '/c', 'npm run dev'], {
          cwd: path.join(root, 'frontend'),
          stdio: 'inherit',
        })
      : spawn('npm', ['run', 'dev'], {
          cwd: path.join(root, 'frontend'),
          stdio: 'inherit',
        });
    children.push(command);
  } else {
    console.log('[Local Development] Frontend port 3000 is already in use; keeping the existing server.');
  }

  if (!children.length) {
    console.log('Ahead Academy API and frontend are already running.');
    return;
  }

  for (const child of children) {
    child.on('error', (error) => {
      console.error('[Local Development] Failed to start a server:', error.message);
      stop(1);
    });
    child.on('exit', (code) => {
      if (!shuttingDown) {
        console.error('[Local Development] A server stopped. Shutting down launched servers.');
        stop(code || 0);
      }
    });
  }

  process.on('SIGINT', () => stop(0));
  process.on('SIGTERM', () => stop(0));
}

start().catch((error) => {
  console.error('[Local Development] Could not inspect local server ports:', error.message);
  process.exitCode = 1;
});
