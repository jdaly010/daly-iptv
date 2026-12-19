// Daly IPTV for Windows/Mac/Linux: wraps the web build in a desktop window.
// Runs a tiny local web server for the app files and turns off browser
// cross-site blocking so IPTV links, guides and streams load like on Android.
const { app, BrowserWindow, session, shell } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, 'app');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let file = path.normalize(path.join(ROOT, urlPath));
      if (!file.startsWith(ROOT)) {
        res.writeHead(403);
        return res.end();
      }
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(ROOT, 'index.html');
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

async function createWindow() {
  const port = await startServer();
  // Many IPTV providers only answer media-player user agents.
  session.defaultSession.webRequest.onBeforeSendHeaders((details, cb) => {
    if (!details.url.startsWith(`http://127.0.0.1:${port}`)) {
      details.requestHeaders['User-Agent'] = 'VLC/3.0.20 LibVLC/3.0.20';
    }
    cb({ requestHeaders: details.requestHeaders });
  });
  const win = new BrowserWindow({
    width: 1400,
    height: 860,
    backgroundColor: '#0d1117',
    title: 'Daly IPTV',
    autoHideMenuBar: true,
    webPreferences: {
      webSecurity: false, // allows loading streams/guides from any provider
      allowRunningInsecureContent: true,
      backgroundThrottling: false,
    },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('before-input-event', (_e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') win.setFullScreen(!win.isFullScreen());
  });
  await win.loadURL(`http://127.0.0.1:${port}/`);
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
