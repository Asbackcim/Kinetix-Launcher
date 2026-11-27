const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const { shell, app } = require('electron');

function parseVdfPaths(vdfContent) {
  const paths = [];
  const regex = /"path"\s+"([^"]+)"/gi;
  let match;
  while ((match = regex.exec(vdfContent)) !== null) {
    paths.push(match[1].replace(/\\\\/g, '\\'));
  }
  return paths;
}

function parseAcfFile(content) {
  const appidMatch = content.match(/"appid"\s+"(\d+)"/i);
  const nameMatch = content.match(/"name"\s+"([^"]+)"/i);
  if (!appidMatch || !nameMatch) return null;
  return { appid: appidMatch[1], name: nameMatch[1] };
}

function makeSteamItem(appid, name) {
  return {
    id: `steam-${appid}`,
    name,
    category: 'Oyunlar',
    type: 'steam',
    target: `steam://rungameid/${appid}`,
    coverUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/library_600x900_2x.jpg`,
    fallbackCoverUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`,
    heroUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/library_hero.jpg`,
    videoPath: '',
    iconDataUrl: '',
    favorite: false,
    launchCount: 0,
    lastLaunched: null,
    accent: '#2563EB',
    tags: ['Steam']
  };
}

function scanSteamGames() {
  const results = [];
  const seenAppIds = new Set();

  const candidateRoots = [
    'C:\\Program Files (x86)\\Steam',
    'C:\\Program Files\\Steam',
    'D:\\Steam',
    'D:\\SteamLibrary',
    'E:\\Steam',
    'E:\\SteamLibrary',
    'F:\\Steam',
    'F:\\SteamLibrary'
  ];

  const steamAppsDirs = new Set();

  for (const root of candidateRoots) {
    const steamApps = path.join(root, 'steamapps');
    if (fs.existsSync(steamApps)) {
      steamAppsDirs.add(steamApps);
      const vdfPath = path.join(steamApps, 'libraryfolders.vdf');
      if (fs.existsSync(vdfPath)) {
        try {
          const vdfContent = fs.readFileSync(vdfPath, 'utf-8');
          for (const extra of parseVdfPaths(vdfContent)) {
            const extraSteamApps = path.join(extra, 'steamapps');
            if (fs.existsSync(extraSteamApps)) steamAppsDirs.add(extraSteamApps);
          }
        } catch {}
      }
    }
  }

  const ignoredAppIds = new Set(['228980']);

  for (const dir of steamAppsDirs) {
    try {
      for (const file of fs.readdirSync(dir)) {
        if (!file.startsWith('appmanifest_') || !file.endsWith('.acf')) continue;
        const content = fs.readFileSync(path.join(dir, file), 'utf-8');
        const info = parseAcfFile(content);
        if (!info || ignoredAppIds.has(info.appid) || seenAppIds.has(info.appid)) continue;
        if (/proton|redistributable|runtime|sdk|steamworks/i.test(info.name)) continue;

        seenAppIds.add(info.appid);
        results.push(makeSteamItem(info.appid, info.name));
      }
    } catch {}
  }

  return results.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}

async function scanEpicGames() {
  const manifestsDir = 'C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests';
  if (!fs.existsSync(manifestsDir)) return [];

  const results = [];
  try {
    for (const file of fs.readdirSync(manifestsDir)) {
      if (!file.endsWith('.item')) continue;
      try {
        const data = JSON.parse(fs.readFileSync(path.join(manifestsDir, file), 'utf-8'));
        if (!data.DisplayName || !data.AppName || data.bIsIncompleteInstall) continue;
        const ns = data.CatalogNamespace || '';
        const itemId = data.CatalogItemId || '';
        const appName = data.AppName;
        const target = ns && itemId
          ? `com.epicgames.launcher://apps/${encodeURIComponent(`${ns}:${itemId}:${appName}`)}?action=launch&silent=true`
          : `com.epicgames.launcher://apps/${encodeURIComponent(appName)}?action=launch&silent=true`;

        let iconDataUrl = '';
        if (data.InstallLocation && data.LaunchExecutable) {
          const exePath = path.join(data.InstallLocation, data.LaunchExecutable);
          if (fs.existsSync(exePath)) {
            try {
              const icon = await app.getFileIcon(exePath, { size: 'large' });
              if (icon && !icon.isEmpty()) iconDataUrl = icon.toDataURL();
            } catch {}
          }
        }

        results.push({
          id: `epic-${appName}`,
          name: data.DisplayName,
          category: 'Oyunlar',
          type: 'epic',
          target,
          coverUrl: '',
          fallbackCoverUrl: '',
          heroUrl: '',
          videoPath: '',
          iconDataUrl,
          favorite: false,
          launchCount: 0,
          lastLaunched: null,
          accent: '#2563EB',
          tags: ['Epic Games']
        });
      } catch {}
    }
  } catch {}
  return results;
}

async function scanRiotGames() {
  const installsPath = 'C:\\ProgramData\\Riot Games\\RiotClientInstalls.json';
  const metaDir = 'C:\\ProgramData\\Riot Games\\Metadata';
  if (!fs.existsSync(installsPath) || !fs.existsSync(metaDir)) return [];

  let riotClientExe = '';
  try {
    const installs = JSON.parse(fs.readFileSync(installsPath, 'utf-8'));
    riotClientExe = installs.rc_live || installs.rc_default || installs.rc_beta || '';
  } catch {
    return [];
  }
  if (!riotClientExe || !fs.existsSync(riotClientExe)) return [];

  let riotIcon = '';
  try {
    const ic = await app.getFileIcon(riotClientExe, { size: 'large' });
    if (ic && !ic.isEmpty()) riotIcon = ic.toDataURL();
  } catch {}

  const known = [
    { folder: 'valorant.live', product: 'valorant', name: 'VALORANT' },
    { folder: 'league_of_legends.live', product: 'league_of_legends', name: 'League of Legends' },
    { folder: 'bacon.live', product: 'bacon', name: 'Legends of Runeterra' }
  ];

  const results = [];
  for (const g of known) {
    if (fs.existsSync(path.join(metaDir, g.folder))) {
      results.push({
        id: `riot-${g.product}`,
        name: g.name,
        category: 'Oyunlar',
        type: 'riot',
        target: `"${riotClientExe}" --launch-product=${g.product} --launch-patchline=live`,
        coverUrl: '',
        fallbackCoverUrl: '',
        heroUrl: '',
        videoPath: '',
        iconDataUrl: riotIcon,
        favorite: false,
        launchCount: 0,
        lastLaunched: null,
        accent: '#2563EB',
        tags: ['Riot Games']
      });
    }
  }
  return results;
}

function collectFiles(dir, maxDepth = 3, currentDepth = 0, out = []) {
  if (currentDepth > maxDepth || !fs.existsSync(dir)) return out;
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        // Skip noisy folders
        if (/^(node_modules|\.git|kurulum|setup|belge|arşiv|backup|temp|cache|__pycache__)/i.test(entry.name)) continue;
        collectFiles(fullPath, maxDepth, currentDepth + 1, out);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (ext === '.lnk' || ext === '.url' || (ext === '.exe' && currentDepth <= 2)) {
          out.push(fullPath);
        }
      }
    }
  } catch {}
  return out;
}

function parseUrlFile(filePath) {
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    const urlMatch = content.match(/^URL=(.+)$/im);
    const iconMatch = content.match(/^IconFile=(.+)$/im);
    return {
      url: urlMatch ? urlMatch[1].trim() : '',
      iconFile: iconMatch ? iconMatch[1].trim() : ''
    };
  } catch {
    return { url: '', iconFile: '' };
  }
}

function categorizeItem(name, fullPath, targetPath) {
  const combined = `${name} ${fullPath} ${targetPath}`.toLowerCase();
  if (/\\oyunlar\\|\\games\\|steam:\/\/|epicgames|riot|valorant|league|roblox|minecraft|fivem|gta|grand theft|counter-strike|crysis|devour|brawlhalla|rocket league|stumble|garry|gmod|left 4 dead|fc 26|fc 25|ea sports|rockstar|ubisoft|gameloop|sklauncher|wallpaper engine|fnaf|five nights|xbox|playnite|neverness/i.test(combined)) {
    return 'Oyunlar';
  }
  if (/code|studio|git|node|python|unity|godot|blender|postman|docker|terminal|powershell|cursor|intellij|webstorm|pycharm|qoder|antigravity/i.test(combined)) {
    return 'Geliştirme';
  }
  if (/\\yazılımlar\\|obs|spotify|vlc|chrome|edge|firefox|brave|opera|photoshop|figma|notion|slack|telegram|whatsapp|discord|medal|voice|dpi|micup|zenit|rematch|dawn/i.test(combined)) {
    return 'Uygulamalar';
  }
  return 'Araçlar';
}

async function scanDirectoryForItems(rootDirs, maxDepth = 3) {
  const ignoreNameRegex = /uninstall|kaldır|readme|help|yardım|documentation|manual|license|updater|setup|installer|website|visit|release notes|debug|command prompt|developer command|kinetix|kurulum|sürüm notları|crashhandler|unins\d+/i;

  const files = [];
  for (const dir of rootDirs) {
    collectFiles(dir, maxDepth, 0, files);
  }

  const seenNames = new Set();
  const seenTargets = new Set();
  const items = [];

  for (const filePath of files) {
    const ext = path.extname(filePath).toLowerCase();
    const baseName = path.basename(filePath, ext).replace(/\.exe$/i, '').trim();
    if (!baseName || ignoreNameRegex.test(baseName)) continue;

    const lowerName = baseName.toLowerCase();
    if (seenNames.has(lowerName)) continue;

    if (ext === '.url') {
      const parsed = parseUrlFile(filePath);
      if (!parsed.url) continue;

      // If it's a Steam .url shortcut, upgrade it to a full Steam card with official HD cover & hero art!
      const steamMatch = parsed.url.match(/^steam:\/\/rungameid\/(\d+)/i);
      if (steamMatch) {
        const appid = steamMatch[1];
        const targetKey = `steam://rungameid/${appid}`;
        if (seenTargets.has(targetKey)) continue;
        seenTargets.add(targetKey);
        seenNames.add(lowerName);
        items.push(makeSteamItem(appid, baseName));
        continue;
      }

      if (seenTargets.has(parsed.url.toLowerCase())) continue;
      seenTargets.add(parsed.url.toLowerCase());
      seenNames.add(lowerName);

      let iconDataUrl = '';
      if (parsed.iconFile && fs.existsSync(parsed.iconFile)) {
        try {
          const ic = await app.getFileIcon(parsed.iconFile, { size: 'large' });
          if (ic && !ic.isEmpty()) iconDataUrl = ic.toDataURL();
        } catch {}
      }

      const category = categorizeItem(baseName, filePath, parsed.url);
      items.push({
        id: `url-${Buffer.from(parsed.url).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(0, 14)}`,
        name: baseName,
        category,
        type: 'url',
        target: parsed.url,
        coverUrl: '',
        fallbackCoverUrl: '',
        heroUrl: '',
        videoPath: '',
        iconDataUrl,
        favorite: false,
        launchCount: 0,
        lastLaunched: null,
        accent: '#2563EB',
        tags: ['Kısayol']
      });
      continue;
    }

    if (ext === '.lnk') {
      let resolvedTarget = '';
      let hasArgs = false;
      try {
        const details = shell.readShortcutLink(filePath);
        if (!details || !details.target) continue;
        if (ignoreNameRegex.test(details.target)) continue;
        resolvedTarget = details.target;
        hasArgs = Boolean(details.args && details.args.trim());
      } catch {
        continue;
      }

      // Preserve the .lnk path itself when it has launch arguments (e.g., VALORANT, FiveM, GMod server)
      const launchTarget = hasArgs ? filePath : (fs.existsSync(resolvedTarget) ? resolvedTarget : filePath);
      const targetKey = launchTarget.toLowerCase();
      if (seenTargets.has(targetKey)) continue;
      seenTargets.add(targetKey);
      seenNames.add(lowerName);

      let iconDataUrl = '';
      const iconSource = fs.existsSync(resolvedTarget) ? resolvedTarget : filePath;
      try {
        const ic = await app.getFileIcon(iconSource, { size: 'large' });
        if (ic && !ic.isEmpty()) iconDataUrl = ic.toDataURL();
      } catch {}

      const category = categorizeItem(baseName, filePath, resolvedTarget);
      items.push({
        id: `lnk-${Buffer.from(targetKey).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(0, 14)}`,
        name: baseName,
        category,
        type: 'exe',
        target: launchTarget,
        coverUrl: '',
        fallbackCoverUrl: '',
        heroUrl: '',
        videoPath: '',
        iconDataUrl,
        favorite: false,
        launchCount: 0,
        lastLaunched: null,
        accent: category === 'Oyunlar' ? '#2563EB' : '#10B981',
        tags: ['Windows']
      });
      continue;
    }

    if (ext === '.exe') {
      // Only include standalone .exe from user folders (like Desktop\Yazılımlar, custom folders), skip Start Menu
      if (/Start Menu/i.test(filePath)) continue;
      const targetKey = filePath.toLowerCase();
      if (seenTargets.has(targetKey)) continue;
      seenTargets.add(targetKey);
      seenNames.add(lowerName);

      let iconDataUrl = '';
      try {
        const ic = await app.getFileIcon(filePath, { size: 'large' });
        if (ic && !ic.isEmpty()) iconDataUrl = ic.toDataURL();
      } catch {}

      const category = categorizeItem(baseName, filePath, filePath);
      items.push({
        id: `exe-${Buffer.from(targetKey).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(0, 14)}`,
        name: baseName,
        category,
        type: 'exe',
        target: filePath,
        coverUrl: '',
        fallbackCoverUrl: '',
        heroUrl: '',
        videoPath: '',
        iconDataUrl,
        favorite: false,
        launchCount: 0,
        lastLaunched: null,
        accent: '#2563EB',
        tags: ['EXE']
      });
    }
  }

  return items;
}

function scanStartAppsUwp() {
  return new Promise((resolve) => {
    const script = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Get-StartApps | Where-Object { $_.AppID -like '*!*' } | Select-Object Name, AppID | ConvertTo-Json -Compress`;
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout: 10000, windowsHide: true, maxBuffer: 1024 * 1024 },
      (err, stdout) => {
        if (err || !stdout) return resolve([]);
        try {
          const parsed = JSON.parse(stdout.trim());
          const list = Array.isArray(parsed) ? parsed : [parsed];
          const skipRegex = /^(ayarlar|settings|yardım|get help|ipuçları|tips|hava durumu|weather|haberler|news|haritalar|maps|hesap makinesi|calculator|saat|clock|takvim|calendar|posta|mail|kişiler|people|ses kaydedicisi|sound recorder|kamera|camera|fotoğraflar|photos|ekran alıntısı|snipping|yapışkan notlar|sticky notes|feedback|geri bildirim|microsoft store|cortana|copilot|phone link|telefon bağlantısı|solitaire|clipchamp|journal|whiteboard|quick assist|hızlı yardım|power automate|family|xbox game bar|media player|filmler ve tv|movies)/i;

          const results = [];
          for (const entry of list) {
            const name = (entry.Name || '').trim();
            const appId = (entry.AppID || '').trim();
            if (!name || !appId || skipRegex.test(name)) continue;
            if (/^Microsoft\.(Windows|SecHealth|AAD|BioEnrollment|ECApp|LockApp|Win32WebViewHost)/i.test(appId)) continue;

            const category = categorizeItem(name, appId, appId);
            results.push({
              id: `uwp-${Buffer.from(appId).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(0, 14)}`,
              name,
              category,
              type: 'uwp',
              target: `shell:AppsFolder\\${appId}`,
              coverUrl: '',
              fallbackCoverUrl: '',
              heroUrl: '',
              videoPath: '',
              iconDataUrl: '',
              favorite: false,
              launchCount: 0,
              lastLaunched: null,
              accent: '#2563EB',
              tags: ['Store / Xbox']
            });
          }
          resolve(results);
        } catch {
          resolve([]);
        }
      }
    );
  });
}

function getStartAppsMap() {
  return new Promise((resolve) => {
    const script = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Get-StartApps | Select-Object Name, AppID | ConvertTo-Json -Compress`;
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout: 10000, windowsHide: true, maxBuffer: 2 * 1024 * 1024 },
      (err, stdout) => {
        if (err || !stdout) return resolve([]);
        try {
          const parsed = JSON.parse(stdout.trim());
          resolve(Array.isArray(parsed) ? parsed : [parsed]);
        } catch {
          resolve([]);
        }
      }
    );
  });
}

async function scanXboxGames() {
  const roots = ['C:\\XboxGames', 'D:\\XboxGames', 'E:\\XboxGames', 'F:\\XboxGames'];
  const gameDirs = [];

  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    try {
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        if (/^GameSave$/i.test(entry.name)) continue;
        const fullDir = path.join(root, entry.name);
        const contentDir = path.join(fullDir, 'Content');
        const configPath = fs.existsSync(path.join(contentDir, 'MicrosoftGame.config'))
          ? path.join(contentDir, 'MicrosoftGame.config')
          : fs.existsSync(path.join(fullDir, 'MicrosoftGame.config'))
            ? path.join(fullDir, 'MicrosoftGame.config')
            : '';
        if (configPath) {
          gameDirs.push({ folderName: entry.name, baseDir: path.dirname(configPath), configPath });
        }
      }
    } catch {}
  }

  if (!gameDirs.length) return [];

  const startApps = await getStartAppsMap();
  const results = [];

  for (const gd of gameDirs) {
    try {
      const xml = fs.readFileSync(gd.configPath, 'utf-8');
      const identityMatch = xml.match(/<Identity[^>]*\bName="([^"]+)"/i);
      const displayMatch = xml.match(/<ShellVisuals[^>]*\bDefaultDisplayName="([^"]+)"/i);
      const sq480Match = xml.match(/<ShellVisuals[^>]*\bSquare480x480Logo="([^"]+)"/i);
      const sq150Match = xml.match(/<ShellVisuals[^>]*\bSquare150x150Logo="([^"]+)"/i);
      const splashMatch = xml.match(/<ShellVisuals[^>]*\bSplashScreenImage="([^"]+)"/i);
      const exeNameMatch = xml.match(/<Executable[^>]*\bName="([^"]+)"/i);
      const exeIdMatch = xml.match(/<Executable[^>]*\bId="([^"]+)"/i);

      const identityName = identityMatch ? identityMatch[1] : '';
      let displayName = displayMatch ? displayMatch[1] : gd.folderName;
      if (!displayName || /^ms-resource:/i.test(displayName)) {
        displayName = gd.folderName;
      }

      let matchedApp = null;
      if (identityName) {
        matchedApp = startApps.find(
          (a) => a.AppID && a.AppID.toLowerCase().startsWith(`${identityName.toLowerCase()}_`)
        );
      }
      if (!matchedApp && exeIdMatch) {
        matchedApp = startApps.find(
          (a) => a.AppID && a.AppID.toLowerCase().endsWith(`!${exeIdMatch[1].toLowerCase()}`)
        );
      }
      if (!matchedApp) {
        matchedApp = startApps.find(
          (a) => a.Name && a.Name.toLowerCase() === displayName.toLowerCase()
        );
      }

      let target = '';
      if (matchedApp && matchedApp.AppID) {
        target = `shell:AppsFolder\\${matchedApp.AppID}`;
      } else if (exeNameMatch) {
        const exeCandidate = path.join(gd.baseDir, exeNameMatch[1]);
        if (fs.existsSync(exeCandidate)) target = exeCandidate;
      }
      if (!target) continue;

      const resolveAsset = (rel) => {
        if (!rel) return '';
        const p = path.join(gd.baseDir, rel.replace(/\//g, '\\'));
        return fs.existsSync(p) ? p : '';
      };

      const splashPath = resolveAsset(splashMatch?.[1]);
      const sq480Path = resolveAsset(sq480Match?.[1]);
      const sq150Path = resolveAsset(sq150Match?.[1]);

      const coverUrl = splashPath || sq480Path || sq150Path;
      const heroUrl = splashPath || sq480Path || sq150Path;

      results.push({
        id: `xbox-${(identityName || gd.folderName).replace(/[^a-zA-Z0-9]/g, '').toLowerCase()}`,
        name: displayName,
        category: 'Oyunlar',
        type: 'xbox',
        target,
        coverUrl,
        fallbackCoverUrl: sq480Path || sq150Path,
        heroUrl,
        videoPath: '',
        iconDataUrl: '',
        favorite: false,
        launchCount: 0,
        lastLaunched: null,
        accent: '#10B981',
        tags: ['Xbox']
      });
    } catch {}
  }

  return results.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}

async function scanKnownLocalApps() {
  const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const roaming = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');

  const candidates = [
    { name: 'FiveM', category: 'Oyunlar', target: path.join(localApp, 'FiveM', 'FiveM.exe'), tag: 'FiveM' },
    { name: 'RedM', category: 'Oyunlar', target: path.join(localApp, 'RedM', 'RedM.exe'), tag: 'RedM' },
    { name: 'Spotify', category: 'Uygulamalar', target: path.join(roaming, 'Spotify', 'Spotify.exe'), tag: 'Müzik' },
    { name: 'Medal', category: 'Uygulamalar', target: path.join(localApp, 'Medal', 'Medal.exe'), tag: 'Klip' }
  ];

  const results = [];
  for (const c of candidates) {
    if (!fs.existsSync(c.target)) continue;
    let iconDataUrl = '';
    try {
      const ic = await app.getFileIcon(c.target, { size: 'large' });
      if (ic && !ic.isEmpty()) iconDataUrl = ic.toDataURL();
    } catch {}
    results.push({
      id: `local-${c.name.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
      name: c.name,
      category: c.category,
      type: 'exe',
      target: c.target,
      coverUrl: '',
      fallbackCoverUrl: '',
      heroUrl: '',
      videoPath: '',
      iconDataUrl,
      favorite: false,
      launchCount: 0,
      lastLaunched: null,
      accent: '#2563EB',
      tags: [c.tag]
    });
  }
  return results;
}

async function scanAllGames() {
  const desktop = path.join(os.homedir(), 'Desktop');
  const publicDesktop = 'C:\\Users\\Public\\Desktop';
  const [steam, epic, riot, xbox, localKnown, desktopItems] = await Promise.all([
    Promise.resolve(scanSteamGames()),
    scanEpicGames(),
    scanRiotGames(),
    scanXboxGames(),
    scanKnownLocalApps(),
    scanDirectoryForItems([desktop, publicDesktop], 3)
  ]);

  const gameDesktopItems = desktopItems.filter((i) => i.category === 'Oyunlar');
  const localGames = localKnown.filter((i) => i.category === 'Oyunlar');
  return [...steam, ...xbox, ...epic, ...riot, ...localGames, ...gameDesktopItems].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}

function scanRegistryInstalledApps() {
  return new Promise((resolve) => {
    const script = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'
$paths = @(
  'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
)
$items = Get-ItemProperty $paths | Where-Object {
  $_.DisplayName -and -not $_.SystemComponent -and -not $_.ParentKeyName
} | Select-Object DisplayName, DisplayIcon, InstallLocation
$out = @()
foreach ($it in $items) {
  $exe = ''
  if ($it.DisplayIcon) {
    $raw = ($it.DisplayIcon -split ',')[0].Trim('"').Trim()
    if ($raw -match '\\.exe$' -and (Test-Path $raw)) { $exe = $raw }
  }
  if (-not $exe -and $it.InstallLocation -and (Test-Path $it.InstallLocation)) {
    $found = Get-ChildItem -Path $it.InstallLocation -Filter '*.exe' -File -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -notmatch 'unins|setup|update|crash|helper|redist|vc_redist' } |
      Sort-Object Length -Descending | Select-Object -First 1
    if ($found) { $exe = $found.FullName }
  }
  if ($exe) {
    $out += @{ name = $it.DisplayName.Trim(); target = $exe }
  }
}
$out | ConvertTo-Json -Compress`;

    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout: 15000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      async (err, stdout) => {
        if (err || !stdout) return resolve([]);
        try {
          const parsed = JSON.parse(stdout.trim());
          const list = Array.isArray(parsed) ? parsed : [parsed];
          const skipRegex = /redistributable|runtime|sdk|driver|sürücü|update|updater|framework|\.net|python \d|launcher prereq|directx|vulkan|physx|webview|edge update|microsoft visual c\+\+|windows software|anti-?cheat|battleye|easyanticheat|vanguard|punkbuster|kinetix|uninstall|setup|installer/i;

          const seen = new Set();
          const results = [];

          for (const entry of list) {
            const name = (entry.name || '').trim();
            const target = (entry.target || '').trim();
            if (!name || !target || skipRegex.test(name) || skipRegex.test(path.basename(target))) continue;
            const tKey = target.toLowerCase();
            if (seen.has(tKey) || !fs.existsSync(target)) continue;
            seen.add(tKey);

            let iconDataUrl = '';
            try {
              const ic = await app.getFileIcon(target, { size: 'large' });
              if (ic && !ic.isEmpty()) iconDataUrl = ic.toDataURL();
            } catch {}

            const category = categorizeItem(name, target, target);
            results.push({
              id: `reg-${Buffer.from(tKey).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(0, 14)}`,
              name,
              category,
              type: 'exe',
              target,
              coverUrl: '',
              fallbackCoverUrl: '',
              heroUrl: '',
              videoPath: '',
              iconDataUrl,
              favorite: false,
              launchCount: 0,
              lastLaunched: null,
              accent: category === 'Oyunlar' ? '#2563EB' : '#10B981',
              tags: ['Yüklü']
            });
          }

          resolve(results);
        } catch {
          resolve([]);
        }
      }
    );
  });
}

async function scanWindowsApps() {
  const programData = process.env.ProgramData || 'C:\\ProgramData';
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const desktop = path.join(os.homedir(), 'Desktop');
  const publicDesktop = 'C:\\Users\\Public\\Desktop';

  const dirs = [
    desktop,
    publicDesktop,
    path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(programData, 'Microsoft', 'Windows', 'Start Menu', 'Programs')
  ];

  const [dirItems, uwpItems, regItems] = await Promise.all([
    scanDirectoryForItems(dirs, 3),
    scanStartAppsUwp(),
    scanRegistryInstalledApps()
  ]);

  return [...dirItems, ...regItems, ...uwpItems].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}

async function scanCustomFolder(folderPath) {
  if (!folderPath || !fs.existsSync(folderPath)) return [];
  const items = await scanDirectoryForItems([folderPath], 3);
  return items.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}

module.exports = {
  scanSteamGames,
  scanXboxGames,
  scanAllGames,
  scanWindowsApps,
  scanCustomFolder
};
