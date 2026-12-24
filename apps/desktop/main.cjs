// The CareerOps window. It starts the local API, which also serves the screens, and stops it on the way out.
const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const { spawn } = require('node:child_process');
const { existsSync, mkdirSync, writeFileSync } = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const API = path.join(__dirname, '..', 'api');
const ENV = path.join(API, '.env');
const DATA = process.env.DATA_DIR ?? path.join(API, '.data');
if (process.env.CAREEROPS_PROFILE) app.setPath('userData', process.env.CAREEROPS_PROFILE); // tests keep to their own folder
let win = null;
let service = null;
let quitting = false;

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(start).catch(fail);
}

function fail(error) {
  if (quitting) return;
  dialog.showErrorBox('CareerOps could not start', String(error?.message ?? error));
  quitting = true;
  app.exit(1);
}

const freePort = (port) => new Promise((resolve, reject) => {
  const probe = net.createServer().once('error', reject);
  probe.listen(port, '127.0.0.1', () => { const got = probe.address().port; probe.close(() => resolve(got)); });
});

async function start() {
  if (!existsSync(path.join(API, 'dist', 'dev.js')) || !existsSync(path.join(API, '..', 'web', 'dist', 'index.html'))) {
    throw new Error('CareerOps needs building first. Run npm start in apps/desktop once.');
  }
  // The same port each time, so the window remembers its settings. Any other will do if that is taken.
  const port = await freePort(4777).catch(() => freePort(0));
  let problem = '';
  // Electron doubles as the Node that runs the API, so nothing else has to be installed.
  service = spawn(process.execPath, [`--env-file-if-exists=${ENV}`, path.join('dist', 'dev.js'), '--app'], {
    cwd: API, windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PORT: String(port), DATA_DIR: DATA },
  });
  service.stderr.on('data', (d) => { problem = (problem + d).slice(-1500); });
  service.on('exit', () => (quitting ? app.exit(0) : fail(problem || 'Its background service stopped.')));

  const url = `http://localhost:${port}`;
  for (let i = 0; !quitting; i++) {
    if (await fetch(`http://127.0.0.1:${port}/health`).then((r) => r.ok, () => false)) break;
    if (i > 240) throw new Error(problem || 'It took more than a minute to start.');
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!quitting) open(url);
}

function open(url) {
  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 380, minHeight: 560, show: false, title: 'CareerOps', backgroundColor: '#0d1613',
    icon: path.join(__dirname, 'icon.ico'), webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  Menu.setApplicationMenu(menu());
  // Job ads open in your normal browser, where you are signed in.
  const outside = (to) => { if (/^https?:\/\//.test(to)) void shell.openExternal(to); };
  win.webContents.setWindowOpenHandler(({ url: to }) => { outside(to); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, to) => { if (new URL(to).origin !== url) { e.preventDefault(); outside(to); } });
  win.webContents.session.setPermissionRequestHandler((_w, what, answer) => answer(what === 'clipboard-sanitized-write'));
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; });
  win.loadURL(url).catch(fail);
}

function menu() {
  const backups = `${DATA}-backups`;
  return Menu.buildFromTemplate([
    { label: 'CareerOps', submenu: [
      { label: 'Job search key…', click: () => {
        if (!existsSync(ENV)) writeFileSync(ENV, '# Free key: https://developer.adzuna.com/signup\n# Save this file, then close and reopen CareerOps.\nADZUNA_APP_ID=\nADZUNA_APP_KEY=\n');
        if (process.platform === 'win32') spawn('notepad.exe', [ENV], { detached: true, stdio: 'ignore' }).unref();
        else void shell.openPath(ENV);
      } },
      { label: 'Open backups folder', click: () => { mkdirSync(backups, { recursive: true }); void shell.openPath(backups); } },
      { type: 'separator' },
      { role: 'quit', label: 'Close CareerOps' },
    ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { role: 'togglefullscreen' }] },
  ]);
}

app.on('window-all-closed', () => app.quit());
app.on('before-quit', (e) => {
  if (quitting || !service || service.exitCode !== null) return;
  e.preventDefault();
  quitting = true;
  service.stdin.end(); // the API saves and closes, then its exit ends the app
  setTimeout(() => { service.kill(); app.exit(0); }, 8_000);
});
