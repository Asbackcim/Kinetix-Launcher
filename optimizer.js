const os = require('os');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

function runPowerShell(script, timeoutMs = 12000) {
  return new Promise((resolve) => {
    const wrapped = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n${script}`;
    const encoded = Buffer.from(wrapped, 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 2 * 1024 * 1024 },
      (err, stdout) => {
        if (err) return resolve('');
        resolve((stdout || '').trim());
      }
    );
  });
}

function pingHost(label, host) {
  return new Promise((resolve) => {
    execFile('ping', ['-n', '1', '-w', '1500', host], { timeout: 2500, windowsHide: true }, (err, stdout) => {
      if (err || !stdout) {
        return resolve({ label, host, ms: null, ok: false });
      }
      // Matches both English "time=14ms" / "time<1ms" and Turkish "süre=14ms" / "süre<1ms"
      const m = stdout.match(/(?:time|süre|zeit|temps)\s*[=<]\s*(\d+)\s*ms/i);
      if (m) {
        resolve({ label, host, ms: parseInt(m[1], 10), ok: true });
      } else {
        resolve({ label, host, ms: null, ok: false });
      }
    });
  });
}

async function measurePings() {
  const targets = [
    { label: 'Cloudflare', host: '1.1.1.1' },
    { label: 'Google DNS', host: '8.8.8.8' },
    { label: 'Frankfurt EU', host: 'dynamodb.eu-central-1.amazonaws.com' },
    { label: 'Steam', host: 'steampowered.com' }
  ];
  return await Promise.all(targets.map((t) => pingHost(t.label, t.host)));
}

function flushDns() {
  return new Promise((resolve) => {
    execFile('ipconfig', ['/flushdns'], { timeout: 5000, windowsHide: true }, (err) => {
      resolve({ ok: !err });
    });
  });
}

function cleanTempFiles() {
  const tempDir = os.tmpdir();
  let deletedFiles = 0;
  let freedBytes = 0;

  function removeDirContents(dir, depth = 0) {
    if (depth > 2 || !fs.existsSync(dir)) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      try {
        if (entry.isFile()) {
          const st = fs.statSync(fullPath);
          fs.unlinkSync(fullPath);
          deletedFiles++;
          freedBytes += st.size;
        } else if (entry.isDirectory()) {
          removeDirContents(fullPath, depth + 1);
          try {
            fs.rmdirSync(fullPath);
          } catch {}
        }
      } catch {
        // Locked by running process — safely skip
      }
    }
  }

  removeDirContents(tempDir, 0);
  return {
    ok: true,
    deletedFiles,
    freedMb: +(freedBytes / (1024 * 1024)).toFixed(1)
  };
}

async function trimMemory() {
  const beforeFree = os.freemem();
  const script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class KinetixMem {
  [DllImport("psapi.dll")]
  public static extern bool EmptyWorkingSet(IntPtr hProcess);
}
"@ -Language CSharp
Get-Process | Where-Object { $_.WorkingSet64 -gt 30MB } | ForEach-Object {
  try { [KinetixMem]::EmptyWorkingSet($_.Handle) | Out-Null } catch {}
}
"OK"
`;
  await runPowerShell(script, 8000);
  const afterFree = os.freemem();
  const diffMb = Math.max(0, Math.round((afterFree - beforeFree) / (1024 * 1024)));
  return { ok: true, freedRamMb: diffMb };
}

async function activateBestPowerPlan() {
  const out = await runPowerShell('powercfg /list', 5000);
  const lines = out.split(/\r?\n/);
  let ultimate = null;
  let highPerf = null;

  for (const line of lines) {
    const m = line.match(/GUID:\s+([a-fA-F0-9-]+)\s+\(([^)]+)\)/i);
    if (!m) continue;
    const guid = m[1];
    const name = m[2].trim();
    if (/nihai|ultimate/i.test(name)) ultimate = { guid, name };
    else if (/yüksek|high/i.test(name)) highPerf = { guid, name };
  }

  const chosen = ultimate || highPerf;
  if (!chosen) return null;

  await new Promise((resolve) => {
    execFile('powercfg', ['/setactive', chosen.guid], { windowsHide: true }, () => resolve());
  });
  return chosen.name;
}

async function activateGameMode() {
  const [powerPlan, dnsRes, tempRes, memRes] = await Promise.all([
    activateBestPowerPlan(),
    flushDns(),
    Promise.resolve(cleanTempFiles()),
    trimMemory()
  ]);

  return {
    ok: true,
    powerPlan: powerPlan || 'Mevcut Plan',
    dnsFlushed: dnsRes.ok,
    freedTempMb: tempRes.freedMb,
    freedRamMb: memRes.freedRamMb
  };
}

async function setGamingDns(provider) {
  let dnsCmd = '';
  if (provider === 'cloudflare') {
    dnsCmd = `Get-NetAdapter | Where-Object Status -eq 'Up' | ForEach-Object { Set-DnsClientServerAddress -InterfaceIndex $_.ifIndex -ServerAddresses ('1.1.1.1','1.0.0.1') }`;
  } else if (provider === 'google') {
    dnsCmd = `Get-NetAdapter | Where-Object Status -eq 'Up' | ForEach-Object { Set-DnsClientServerAddress -InterfaceIndex $_.ifIndex -ServerAddresses ('8.8.8.8','8.8.4.4') }`;
  } else {
    dnsCmd = `Get-NetAdapter | Where-Object Status -eq 'Up' | ForEach-Object { Set-DnsClientServerAddress -InterfaceIndex $_.ifIndex -ResetServerAddresses }`;
  }

  const fullCmd = `${dnsCmd}; ipconfig /flushdns`;
  const script = `Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile -ExecutionPolicy Bypass -Command "${fullCmd}"'`;
  await runPowerShell(script, 25000);
  return { ok: true, provider };
}

async function getHeavyProcesses() {
  const script = `
$ignore = @('Idle','System','Registry','Memory Compression','svchost','dwm','csrss','wininit','services','lsass','explorer','electron','MsMpEng','SearchHost','StartMenuExperienceHost','RuntimeBroker','ShellExperienceHost','TextInputHost','conhost','powershell','audiodg','fontdrvhost','sihost','taskhostw','ctfmon','SecurityHealthService')
Get-Process | Where-Object { $_.WorkingSet64 -gt 40MB -and $ignore -notcontains $_.ProcessName } |
  Group-Object ProcessName |
  ForEach-Object {
    $sumMb = [math]::Round((($_.Group | Measure-Object WorkingSet64 -Sum).Sum) / 1MB)
    [PSCustomObject]@{
      name = $_.Name
      ramMb = $sumMb
      count = $_.Count
    }
  } |
  Sort-Object ramMb -Descending |
  Select-Object -First 6 |
  ConvertTo-Json -Compress
`;
  const raw = await runPowerShell(script, 6000);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [];
  }
}

function killProcessByName(procName) {
  return new Promise((resolve) => {
    if (!procName || !/^[a-zA-Z0-9._ -]+$/.test(procName)) {
      return resolve({ ok: false, error: 'Geçersiz işlem adı.' });
    }
    execFile('taskkill', ['/F', '/IM', `${procName}.exe`], { windowsHide: true }, (err) => {
      resolve({ ok: !err });
    });
  });
}

function getFolderSizeBytes(dir, maxDepth = 2, depth = 0) {
  if (depth > maxDepth || !dir || !fs.existsSync(dir)) return 0;
  let total = 0;
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      try {
        if (entry.isFile()) total += fs.statSync(p).size;
        else if (entry.isDirectory()) total += getFolderSizeBytes(p, maxDepth, depth + 1);
      } catch {}
    }
  } catch {}
  return total;
}

function cleanFolderSafe(dir, maxDepth = 2, depth = 0) {
  if (depth > maxDepth || !dir || !fs.existsSync(dir)) return { files: 0, bytes: 0 };
  let files = 0;
  let bytes = 0;
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      try {
        if (entry.isFile()) {
          const sz = fs.statSync(p).size;
          fs.unlinkSync(p);
          files++;
          bytes += sz;
        } else if (entry.isDirectory()) {
          const sub = cleanFolderSafe(p, maxDepth, depth + 1);
          files += sub.files;
          bytes += sub.bytes;
          try { fs.rmdirSync(p); } catch {}
        }
      } catch {}
    }
  } catch {}
  return { files, bytes };
}

function getGameCachePaths() {
  const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return [
    path.join(localApp, 'FiveM', 'FiveM.app', 'data', 'cache'),
    path.join(localApp, 'FiveM', 'FiveM.app', 'data', 'server-cache'),
    path.join(localApp, 'FiveM', 'FiveM.app', 'data', 'server-cache-priv'),
    path.join(localApp, 'FiveM', 'FiveM.app', 'data', 'nui-storage'),
    path.join(localApp, 'VALORANT', 'Saved', 'Logs'),
    path.join(localApp, 'VALORANT', 'Saved', 'Crashes'),
    path.join(localApp, 'Riot Games', 'Riot Client', 'Logs'),
    path.join(localApp, 'EpicGamesLauncher', 'Saved', 'Logs'),
    path.join(localApp, 'EpicGamesLauncher', 'Saved', 'webcache'),
    path.join(localApp, 'EpicGamesLauncher', 'Saved', 'webcache_4430'),
    'C:\\Program Files (x86)\\Steam\\steamapps\\downloading',
    'C:\\Program Files (x86)\\Steam\\logs'
  ];
}

function findOrphanSteamFolders() {
  const roots = [
    'C:\\Program Files (x86)\\Steam\\steamapps',
    'D:\\SteamLibrary\\steamapps',
    'D:\\Steam\\steamapps'
  ];
  const orphans = [];

  for (const sa of roots) {
    const commonDir = path.join(sa, 'common');
    if (!fs.existsSync(commonDir)) continue;
    const installedInstallDirs = new Set();
    try {
      for (const f of fs.readdirSync(sa)) {
        if (!f.startsWith('appmanifest_') || !f.endsWith('.acf')) continue;
        const content = fs.readFileSync(path.join(sa, f), 'utf-8');
        const m = content.match(/"installdir"\s+"([^"]+)"/i);
        if (m) installedInstallDirs.add(m[1].toLowerCase());
      }
      for (const entry of fs.readdirSync(commonDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        if (/steamworks|proton|redist|controller configs|steam\.dll/i.test(entry.name)) continue;
        if (!installedInstallDirs.has(entry.name.toLowerCase())) {
          const fullPath = path.join(commonDir, entry.name);
          const bytes = getFolderSizeBytes(fullPath, 3);
          if (bytes > 0) {
            orphans.push({
              name: entry.name,
              path: fullPath,
              sizeMb: +(bytes / (1024 * 1024)).toFixed(1)
            });
          }
        }
      }
    } catch {}
  }
  return orphans;
}

async function analyzeStorage() {
  const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const tempBytes = getFolderSizeBytes(os.tmpdir(), 2);
  const shaderBytes =
    getFolderSizeBytes(path.join(localApp, 'NVIDIA', 'DXCache'), 2) +
    getFolderSizeBytes(path.join(localApp, 'D3DSCache'), 2);
  const crashBytes = getFolderSizeBytes(path.join(localApp, 'CrashDumps'), 1);

  let gameCacheBytes = 0;
  for (const p of getGameCachePaths()) {
    gameCacheBytes += getFolderSizeBytes(p, 3);
  }

  const orphanGames = findOrphanSteamFolders();
  const orphanBytes = orphanGames.reduce((acc, o) => acc + o.sizeMb * 1024 * 1024, 0);

  const recycleRaw = await runPowerShell(`
$shell = New-Object -ComObject Shell.Application
$rb = $shell.NameSpace(10)
$sum = 0
foreach ($item in $rb.Items()) { $sum += $item.Size }
$sum
`, 5000);
  const recycleBytes = parseInt(recycleRaw, 10) || 0;

  return {
    tempMb: +(tempBytes / (1024 * 1024)).toFixed(1),
    shaderMb: +(shaderBytes / (1024 * 1024)).toFixed(1),
    crashMb: +(crashBytes / (1024 * 1024)).toFixed(1),
    gameCacheMb: +(gameCacheBytes / (1024 * 1024)).toFixed(1),
    orphanGames,
    orphanMb: +(orphanBytes / (1024 * 1024)).toFixed(1),
    recycleMb: +(recycleBytes / (1024 * 1024)).toFixed(1),
    totalMb: +((tempBytes + shaderBytes + crashBytes + gameCacheBytes + orphanBytes + recycleBytes) / (1024 * 1024)).toFixed(1)
  };
}

async function optimizeStorage(options = { temp: true, shader: true, crash: true, gameCache: true, orphans: true, recycle: true }) {
  const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  let freedBytes = 0;
  let deletedFiles = 0;

  if (options.temp) {
    const r = cleanFolderSafe(os.tmpdir(), 2);
    freedBytes += r.bytes;
    deletedFiles += r.files;
  }
  if (options.shader) {
    const r1 = cleanFolderSafe(path.join(localApp, 'NVIDIA', 'DXCache'), 2);
    const r2 = cleanFolderSafe(path.join(localApp, 'D3DSCache'), 2);
    freedBytes += r1.bytes + r2.bytes;
    deletedFiles += r1.files + r2.files;
  }
  if (options.crash) {
    const r = cleanFolderSafe(path.join(localApp, 'CrashDumps'), 1);
    freedBytes += r.bytes;
    deletedFiles += r.files;
  }
  if (options.gameCache) {
    for (const p of getGameCachePaths()) {
      const r = cleanFolderSafe(p, 3);
      freedBytes += r.bytes;
      deletedFiles += r.files;
    }
  }
  if (options.orphans) {
    const orphans = findOrphanSteamFolders();
    for (const o of orphans) {
      const r = cleanFolderSafe(o.path, 4);
      freedBytes += r.bytes;
      deletedFiles += r.files;
      try { fs.rmSync(o.path, { recursive: true, force: true }); } catch {}
    }
  }
  if (options.recycle) {
    await runPowerShell('Clear-RecycleBin -Force -ErrorAction SilentlyContinue', 8000);
  }

  return {
    ok: true,
    deletedFiles,
    freedMb: +(freedBytes / (1024 * 1024)).toFixed(1)
  };
}

async function uninstallApplication(item) {
  if (!item) return { ok: false, error: 'Öğe seçilmedi.' };
  const target = (item.target || '').trim();

  // 1. Steam game -> official Steam uninstall protocol
  const steamMatch = target.match(/^steam:\/\/rungameid\/(\d+)/i);
  if (steamMatch) {
    return { ok: true, mode: 'external', url: `steam://uninstall/${steamMatch[1]}` };
  }

  // 2. Microsoft Store / Xbox UWP app -> Remove-AppxPackage
  const uwpMatch = target.match(/^shell:AppsFolder\\([^!]+)_/i);
  if (uwpMatch) {
    const pkgName = uwpMatch[1];
    const out = await runPowerShell(`
$pkg = Get-AppxPackage | Where-Object { $_.Name -eq '${pkgName.replace(/'/g, "''")}' } | Select-Object -First 1
if ($pkg) { Remove-AppxPackage -Package $pkg.PackageFullName; "REMOVED" } else { "NOT_FOUND" }
`, 20000);
    if (out.includes('REMOVED')) return { ok: true, mode: 'uwp' };
  }

  // 3. Standard Windows installed app -> lookup UninstallString in Registry and launch official uninstaller
  const safeName = (item.name || '').replace(/'/g, "''").trim();
  if (safeName) {
    const uninst = await runPowerShell(`
$paths = @(
  'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
)
$hit = Get-ItemProperty $paths -ErrorAction SilentlyContinue |
  Where-Object { $_.DisplayName -and ($_.DisplayName -eq '${safeName}' -or $_.DisplayName -like '*${safeName}*') -and $_.UninstallString } |
  Select-Object -First 1
if ($hit) { $hit.UninstallString }
`, 8000);

    if (uninst) {
      await runPowerShell(`Start-Process cmd.exe -ArgumentList '/c ${uninst.replace(/'/g, "''")}'`, 5000);
      return { ok: true, mode: 'uninstaller' };
    }
  }

  // Fallback: open Windows Installed Apps settings page
  return { ok: true, mode: 'external', url: 'ms-settings:appsfeatures' };
}

function scanGameClips(customDirs = []) {
  const videosDir = path.join(os.homedir(), 'Videos');
  const candidateDirs = [
    path.join(videosDir, 'Captures'),
    path.join(videosDir, 'Medal'),
    path.join(videosDir, 'NVIDIA'),
    videosDir,
    ...customDirs
  ];

  const seen = new Set();
  const clips = [];

  function walk(dir, depth = 0) {
    if (depth > 2 || !dir || !fs.existsSync(dir)) return;
    try {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full, depth + 1);
        } else if (entry.isFile() && /\.(mp4|webm|mkv|mov)$/i.test(entry.name)) {
          const key = full.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          try {
            const st = fs.statSync(full);
            clips.push({
              path: full,
              name: path.basename(full, path.extname(full)),
              folder: path.basename(path.dirname(full)),
              sizeMb: +(st.size / (1024 * 1024)).toFixed(1),
              mtime: st.mtime.toISOString()
            });
          } catch {}
        }
      }
    } catch {}
  }

  for (const d of candidateDirs) walk(d, 0);
  return clips.sort((a, b) => new Date(b.mtime) - new Date(a.mtime)).slice(0, 60);
}

function deleteClipFile(filePath) {
  try {
    if (filePath && fs.existsSync(filePath) && /\.(mp4|webm|mkv|mov)$/i.test(filePath)) {
      fs.unlinkSync(filePath);
      return { ok: true };
    }
    return { ok: false, error: 'Klip dosyası bulunamadı.' };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

module.exports = {
  measurePings,
  flushDns,
  cleanTempFiles,
  trimMemory,
  activateGameMode,
  setGamingDns,
  getHeavyProcesses,
  killProcessByName,
  analyzeStorage,
  optimizeStorage,
  uninstallApplication,
  scanGameClips,
  deleteClipFile
};
