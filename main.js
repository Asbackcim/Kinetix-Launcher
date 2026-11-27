const path = require('path');
const fs = require('fs');
const { execFile, spawn } = require('child_process');
const { pathToFileURL } = require('url');
const {
  app,
  BrowserWindow,
  ipcMain,
  shell,
  dialog,
  protocol,
  net,
  globalShortcut,
  Tray,
  Menu,
  nativeImage
} = require('electron');
const LibraryStorage = require('./storage');
const { scanAllGames, scanWindowsApps, scanCustomFolder } = require('./scanner');
const systemMonitor = require('./systemMonitor');
const artworkFetcher = require('./artworkFetcher');
const optimizer = require('./optimizer');
const aiAssistant = require('./aiAssistant');

let mainWindow = null;
let storage = null;
let tray = null;
let isQuitting = false;
const activeSessions = new Map(); // itemId -> { procName, startedAt }

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true
    }
  }
]);

function createWindow() {
  const iconPath = path.join(__dirname, 'assets', 'icon.ico');
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1020,
    minHeight: 680,
    frame: false,
    title: 'Kinetix — AsbackDEV',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#09090B',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('close', (e) => {
    const data = storage?.getData();
    if (!isQuitting && data?.settings?.minimizeToTray) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createTray() {
  const iconPath = path.join(__dirname, 'assets', 'icon.ico');
  const trayIcon = fs.existsSync(iconPath)
    ? nativeImage.createFromPath(iconPath)
    : nativeImage.createEmpty();

  tray = new Tray(trayIcon);
  tray.setToolTip('Kinetix — AsbackDEV');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Kinetix'i Aç",
      click: () => {
        if (!mainWindow) createWindow();
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      }
    },
    {
      label: 'Oyun Modu (Boost)',
      click: async () => {
        await optimizer.activateGameMode();
      }
    },
    { type: 'separator' },
    {
      label: 'Çıkış',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('click', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible()) mainWindow.hide();
    else {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function startPlaytimeMonitor() {
  setInterval(() => {
    if (!activeSessions.size || !storage) return;
    execFile('tasklist', ['/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 4000 }, (err, stdout) => {
      if (err || !stdout) return;
      const running = stdout.toLowerCase();
      const data = storage.getData();
      let changed = false;

      for (const [itemId, sess] of activeSessions.entries()) {
        if (sess.procName && running.includes(`"${sess.procName.toLowerCase()}"`)) {
          const item = data.items.find((x) => x.id === itemId);
          if (item) {
            item.playtimeMinutes = (item.playtimeMinutes || 0) + 1;
            changed = true;
          }
        } else if (Date.now() - sess.startedAt > 120000) {
          activeSessions.delete(itemId);
        }
      }

      if (changed) {
        storage.save(data);
        mainWindow?.webContents.send('library:updated', data);
      }
    });
  }, 60000);
}

app.setAppUserModelId('com.asbackdev.kinetix');

app.whenReady().then(() => {
  storage = new LibraryStorage(app.getPath('userData'));

  protocol.handle('media', (request) => {
    try {
      const urlObj = new URL(request.url);
      let filePath = decodeURIComponent(urlObj.searchParams.get('path') || '');
      if (!filePath || !fs.existsSync(filePath)) {
        return new Response('Not Found', { status: 404 });
      }
      return net.fetch(pathToFileURL(filePath).toString(), {
        headers: request.headers
      });
    } catch (err) {
      console.error('media protocol error:', err);
      return new Response('Error', { status: 500 });
    }
  });

  createWindow();
  createTray();
  startPlaytimeMonitor();

  try {
    globalShortcut.register('Alt+Space', () => {
      if (!mainWindow) return;
      if (mainWindow.isVisible() && mainWindow.isFocused()) {
        mainWindow.minimize();
      } else {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      }
    });
  } catch (err) {
    console.warn('Global shortcut Alt+Space unavailable:', err.message);
  }
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.on('window:minimize', () => mainWindow?.minimize());
ipcMain.on('window:maximize', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.on('window:close', () => {
  const data = storage?.getData();
  if (data?.settings?.minimizeToTray) {
    mainWindow?.hide();
  } else {
    isQuitting = true;
    mainWindow?.close();
  }
});

ipcMain.handle('library:get', () => {
  return storage.getData();
});

ipcMain.handle('library:save', (_event, data) => {
  return storage.save(data);
});

ipcMain.handle('library:scanSteam', async () => {
  return await scanAllGames();
});

ipcMain.handle('library:scanApps', async () => {
  return await scanWindowsApps();
});

ipcMain.handle('library:scanFolder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Oyun veya Uygulama Klasörü Seç',
    properties: ['openDirectory']
  });
  if (result.canceled || !result.filePaths.length) return null;
  const folder = result.filePaths[0];
  const items = await scanCustomFolder(folder);
  return { folder, items };
});

ipcMain.handle('app:launch', async (_event, item) => {
  try {
    const target = (item.target || '').trim();
    if (!target) return { ok: false, error: 'Hedef yol belirtilmedi.' };

    if (/^shell:AppsFolder\\/i.test(target)) {
      execFile('explorer.exe', [target], { windowsHide: true });
    } else if (/^"([^"]+)"\s+(.+)$/.test(target)) {
      const m = target.match(/^"([^"]+)"\s+(.+)$/);
      const exePath = m[1];
      const args = m[2].match(/(?:[^\s"]+|"[^"]*")+/g) || [];
      const child = spawn(exePath, args.map((a) => a.replace(/^"|"$/g, '')), {
        detached: true,
        stdio: 'ignore'
      });
      child.unref();
    } else if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//i.test(target)) {
      await shell.openExternal(target);
    } else {
      const errorMsg = await shell.openPath(target);
      if (errorMsg) {
        return { ok: false, error: errorMsg };
      }
    }

    const data = storage.getData();
    const found = data.items.find((x) => x.id === item.id);
    if (found) {
      found.launchCount = (found.launchCount || 0) + 1;
      found.lastLaunched = new Date().toISOString();
      found.playtimeMinutes = (found.playtimeMinutes || 0) + 1;
      storage.save(data);

      // Track process name for ongoing playtime tracking
      let procName = '';
      if (/\.exe$/i.test(target)) procName = path.basename(target);
      else if (found.name) procName = `${found.name.split(/\s+/)[0]}.exe`;
      activeSessions.set(found.id, { procName, startedAt: Date.now() });
    }

    if (data.settings?.autoGameModeOnLaunch && item.category === 'Oyunlar') {
      optimizer.activateGameMode().catch(() => {});
    }

    if (data.settings?.minimizeOnLaunch && mainWindow) {
      mainWindow.minimize();
    }

    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('app:openLocation', async (_event, targetPath) => {
  try {
    if (targetPath && fs.existsSync(targetPath)) {
      shell.showItemInFolder(targetPath);
      return { ok: true };
    }
    return { ok: false, error: 'Dosya konumu bulunamadı.' };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('dialog:pickApp', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Uygulama veya Oyun Seç',
    properties: ['openFile'],
    filters: [
      { name: 'Uygulamalar & Kısayollar', extensions: ['exe', 'lnk', 'bat', 'cmd', 'url'] },
      { name: 'Tüm Dosyalar', extensions: ['*'] }
    ]
  });
  if (result.canceled || !result.filePaths.length) return null;

  let filePath = result.filePaths[0];
  let name = path.basename(filePath, path.extname(filePath));
  if (filePath.toLowerCase().endsWith('.lnk')) {
    try {
      const shortcut = shell.readShortcutLink(filePath);
      if (shortcut?.target && fs.existsSync(shortcut.target)) {
        filePath = shortcut.target;
      }
    } catch {
      // Keep original lnk
    }
  }

  let iconDataUrl = '';
  try {
    const icon = await app.getFileIcon(filePath, { size: 'large' });
    if (icon && !icon.isEmpty()) iconDataUrl = icon.toDataURL();
  } catch {
    // Ignore
  }

  return { filePath, name, iconDataUrl };
});

ipcMain.handle('dialog:pickMedia', async (_event, kind) => {
  const isVideo = kind === 'video';
  const result = await dialog.showOpenDialog(mainWindow, {
    title: isVideo ? 'Arka Plan / Önizleme Videosu Seç' : 'Kapak Görseli Seç',
    properties: ['openFile'],
    filters: isVideo
      ? [{ name: 'Video Dosyaları', extensions: ['mp4', 'webm', 'mov', 'm4v'] }]
      : [{ name: 'Görsel Dosyaları', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }]
  });
  if (result.canceled || !result.filePaths.length) return null;
  return result.filePaths[0];
});

ipcMain.handle('app:getIcon', async (_event, targetPath) => {
  try {
    if (!targetPath || !fs.existsSync(targetPath)) return '';
    const icon = await app.getFileIcon(targetPath, { size: 'large' });
    return icon && !icon.isEmpty() ? icon.toDataURL() : '';
  } catch {
    return '';
  }
});

ipcMain.handle('system:metrics', async () => {
  const fast = systemMonitor.getFastMetrics();
  const gpu = await systemMonitor.getGpuStats();
  return { ...fast, gpu };
});

ipcMain.handle('system:devices', async () => {
  return await systemMonitor.getDevicesAndBatteries();
});

ipcMain.handle('system:audioGet', async () => {
  return await systemMonitor.getAudioState();
});

ipcMain.handle('system:audioSet', async (_event, payload) => {
  return await systemMonitor.setAudioState(payload || {});
});

ipcMain.handle('system:setPowerPlan', async (_event, guid) => {
  return await systemMonitor.setPowerPlan(guid);
});

ipcMain.handle('system:action', async (_event, action) => {
  return await systemMonitor.runSystemAction(action);
});

ipcMain.handle('artwork:fetchOne', async (_event, item) => {
  return await artworkFetcher.fetchArtworkForItem(item);
});

ipcMain.handle('artwork:search', async (_event, { name, category }) => {
  return await artworkFetcher.searchCoverCandidates(name, category);
});

ipcMain.handle('opt:pings', async () => await optimizer.measurePings());
ipcMain.handle('opt:flushDns', async () => await optimizer.flushDns());
ipcMain.handle('opt:cleanTemp', () => optimizer.cleanTempFiles());
ipcMain.handle('opt:trimMem', async () => await optimizer.trimMemory());
ipcMain.handle('opt:gameMode', async () => await optimizer.activateGameMode());
ipcMain.handle('opt:setDns', async (_event, provider) => await optimizer.setGamingDns(provider));
ipcMain.handle('opt:heavyProcs', async () => await optimizer.getHeavyProcesses());
ipcMain.handle('opt:killProc', async (_event, name) => await optimizer.killProcessByName(name));
ipcMain.handle('storage:analyze', async () => await optimizer.analyzeStorage());
ipcMain.handle('storage:optimize', async (_event, opts) => await optimizer.optimizeStorage(opts));
ipcMain.handle('app:uninstall', async (_event, item) => {
  const res = await optimizer.uninstallApplication(item);
  if (res?.mode === 'external' && res.url) {
    await shell.openExternal(res.url);
  }
  return res;
});
ipcMain.handle('clips:scan', () => {
  const customDirs = storage?.getData()?.settings?.clipsFolders || [];
  return optimizer.scanGameClips(customDirs);
});
ipcMain.handle('clips:delete', (_event, filePath) => optimizer.deleteClipFile(filePath));
ipcMain.handle('clips:pickFolder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Oyun Klipleri Klasörü Seç',
    properties: ['openDirectory']
  });
  if (result.canceled || !result.filePaths.length) return null;
  return result.filePaths[0];
});
ipcMain.handle('artwork:trailer', async (_event, item) => await artworkFetcher.fetchSteamTrailer(item));
ipcMain.handle('ai:ask', async (_event, message) => {
  return await aiAssistant.handleAiMessage(message, storage.getData());
});
ipcMain.handle('settings:autostart', (_event, enabled) => {
  try {
    const desktopExe = path.join(require('os').homedir(), 'Desktop', 'Kinetix.exe');
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled),
      path: fs.existsSync(desktopExe) ? desktopExe : process.execPath
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});
