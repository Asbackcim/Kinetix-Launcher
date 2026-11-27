const os = require('os');
const { execFile, exec } = require('child_process');
const { shell } = require('electron');

let prevCpuTimes = getCpuTimes();

function getCpuTimes() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    for (const key of Object.keys(cpu.times)) {
      total += cpu.times[key];
    }
    idle += cpu.times.idle;
  }
  return { idle, total };
}

function getFastMetrics() {
  const curr = getCpuTimes();
  const idleDelta = curr.idle - prevCpuTimes.idle;
  const totalDelta = curr.total - prevCpuTimes.total;
  prevCpuTimes = curr;

  const cpuPercent = totalDelta > 0 ? Math.max(0, Math.min(100, Math.round((1 - idleDelta / totalDelta) * 100))) : 0;
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const ramPercent = Math.round((usedMem / totalMem) * 100);

  return {
    cpuPercent,
    cpuModel: (os.cpus()[0]?.model || 'CPU').replace(/\s+/g, ' ').trim(),
    cpuCores: os.cpus().length,
    ramPercent,
    ramUsedGb: +(usedMem / (1024 ** 3)).toFixed(1),
    ramTotalGb: +(totalMem / (1024 ** 3)).toFixed(1),
    uptimeSeconds: Math.floor(os.uptime())
  };
}

function runPowerShell(script, timeoutMs = 12000) {
  return new Promise((resolve) => {
    const wrapped = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n${script}`;
    const encoded = Buffer.from(wrapped, 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 1024 * 1024 },
      (err, stdout) => {
        if (err) {
          resolve('');
          return;
        }
        resolve((stdout || '').trim());
      }
    );
  });
}

function getGpuStats() {
  return new Promise((resolve) => {
    execFile(
      'nvidia-smi',
      ['--query-gpu=name,utilization.gpu,temperature.gpu,memory.used,memory.total', '--format=csv,noheader,nounits'],
      { timeout: 3000, windowsHide: true },
      (err, stdout) => {
        if (err || !stdout) {
          resolve(null);
          return;
        }
        const line = stdout.trim().split(/\r?\n/)[0];
        if (!line) {
          resolve(null);
          return;
        }
        const parts = line.split(',').map((s) => s.trim());
        resolve({
          name: parts[0] || 'GPU',
          utilization: Math.round(Number(parts[1]) || 0),
          temperature: Math.round(Number(parts[2]) || 0),
          memUsedMb: Math.round(Number(parts[3]) || 0),
          memTotalMb: Math.round(Number(parts[4]) || 0)
        });
      }
    );
  });
}

function cleanDeviceName(raw) {
  return String(raw || 'Cihaz')
    .replace(/\s*(Hands-Free AG Audio|Hands-Free AG|Hands-Free|Avrcp Transport|Stereo|Audio)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectDeviceKind(name, cls) {
  const s = `${name} ${cls}`.toLowerCase();
  if (/mouse|fare|logitech g|razer|deathadder|viper|superlight|rival|aerox|g305|g502/i.test(s)) return 'mouse';
  if (/headset|headphone|kulakl|qcy|airpods|buds|wh-|wf-|arctis|cloud|kraken|barracuda|jbl|sony|bose|audio|hands-free|ear/i.test(s)) return 'headset';
  if (/keyboard|klavye|keychron|huntsman|apex|blackwidow/i.test(s)) return 'keyboard';
  if (/xbox|controller|gamepad|dualsense|dualshock|joystick/i.test(s)) return 'gamepad';
  return 'device';
}

async function getDevicesAndBatteries() {
  const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$result = [ordered]@{
  laptop = $null
  devices = @()
  disk = $null
  powerPlans = @()
}

$bat = Get-CimInstance Win32_Battery | Select-Object -First 1
if ($bat) {
  $result.laptop = @{
    name = 'Bilgisayar Pili'
    percent = [int]$bat.EstimatedChargeRemaining
    charging = ($bat.BatteryStatus -in @(2, 6, 7, 8, 9))
  }
}

$disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'" | Select-Object -First 1
if ($disk -and $disk.Size -gt 0) {
  $freeGb = [math]::Round($disk.FreeSpace / 1GB, 1)
  $totalGb = [math]::Round($disk.Size / 1GB, 1)
  $usedGb = [math]::Round(($disk.Size - $disk.FreeSpace) / 1GB, 1)
  $result.disk = @{
    drive = 'C:'
    usedGb = $usedGb
    totalGb = $totalGb
    freeGb = $freeGb
    percent = [math]::Round(($usedGb / $totalGb) * 100)
  }
}

$devs = Get-PnpDevice -Status OK | Where-Object { $_.InstanceId -match '^BTH' -or $_.Class -eq 'Bluetooth' }
if ($devs) {
  $props = $devs | Get-PnpDeviceProperty -KeyName '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2' | Where-Object { $null -ne $_.Data }
  $connProps = $devs | Get-PnpDeviceProperty -KeyName '{83DA6326-97A6-4088-9453-A1923F573B29} 15'
  $connMap = @{}
  foreach ($cp in $connProps) { $connMap[$cp.InstanceId] = [bool]$cp.Data }

  $list = @()
  foreach ($p in $props) {
    $d = $devs | Where-Object InstanceId -eq $p.InstanceId | Select-Object -First 1
    if ($d) {
      $list += @{
        id = $d.InstanceId
        name = $d.FriendlyName
        class = $d.Class
        battery = [int]$p.Data
        connected = if ($connMap.ContainsKey($d.InstanceId)) { $connMap[$d.InstanceId] } else { $true }
      }
    }
  }
  $result.devices = $list
}

$pcfg = powercfg /list
$plans = @()
foreach ($line in $pcfg) {
  if ($line -match 'GUID:\\s+([a-fA-F0-9-]+)\\s+\\(([^)]+)\\)(\\s+\\*)?') {
    $plans += @{
      guid = $matches[1]
      name = $matches[2].Trim()
      active = [bool]$matches[3]
    }
  }
}
$result.powerPlans = $plans

$result | ConvertTo-Json -Depth 5 -Compress
`;

  const raw = await runPowerShell(psScript, 15000);
  if (!raw) {
    return { laptop: null, devices: [], disk: null, powerPlans: [] };
  }

  try {
    const parsed = JSON.parse(raw);
    const rawDevices = Array.isArray(parsed.devices) ? parsed.devices : parsed.devices ? [parsed.devices] : [];

    // Deduplicate devices by cleaned name, preferring connected ones
    const byName = new Map();
    for (const d of rawDevices) {
      const cleanName = cleanDeviceName(d.name);
      const existing = byName.get(cleanName.toLowerCase());
      const entry = {
        id: d.id,
        name: cleanName,
        kind: detectDeviceKind(cleanName, d.class),
        battery: Math.max(0, Math.min(100, Number(d.battery) || 0)),
        connected: Boolean(d.connected)
      };
      if (!existing || (entry.connected && !existing.connected)) {
        byName.set(cleanName.toLowerCase(), entry);
      }
    }

    const powerPlans = Array.isArray(parsed.powerPlans)
      ? parsed.powerPlans
      : parsed.powerPlans
        ? [parsed.powerPlans]
        : [];

    return {
      laptop: parsed.laptop || null,
      devices: Array.from(byName.values()),
      disk: parsed.disk || null,
      powerPlans
    };
  } catch (err) {
    console.error('Failed to parse device battery JSON:', err);
    return { laptop: null, devices: [], disk: null, powerPlans: [] };
  }
}

const AUDIO_CS = `
using System;
using System.Runtime.InteropServices;

[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int f(); int g(); int h(); int i();
  int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
  int j();
  int GetMasterVolumeLevelScalar(out float pfLevel);
  int k(); int l(); int m(); int n();
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
  int GetMute(out bool pbMute);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
}
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IntPtr ppDevices);
  int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
}
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class MMDeviceEnumeratorComObject {}

public class KinetixAudio {
  private static IAudioEndpointVolume GetVol() {
    var enumerator = new MMDeviceEnumeratorComObject() as IMMDeviceEnumerator;
    IMMDevice dev;
    enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
    Guid iid = typeof(IAudioEndpointVolume).GUID;
    object o;
    dev.Activate(ref iid, 23, IntPtr.Zero, out o);
    return o as IAudioEndpointVolume;
  }
  public static string GetState() {
    var v = GetVol();
    float level; bool muted;
    v.GetMasterVolumeLevelScalar(out level);
    v.GetMute(out muted);
    return Math.round ? "" : (int)Math.Round(level * 100) + "," + (muted ? "1" : "0");
  }
  public static void SetLevel(int pct) {
    var v = GetVol();
    float f = Math.Max(0f, Math.Min(1f, pct / 100f));
    v.SetMasterVolumeLevelScalar(f, Guid.Empty);
  }
  public static void SetMute(bool m) {
    var v = GetVol();
    v.SetMute(m, Guid.Empty);
  }
}
`.replace('Math.round ? "" : ', '');

async function getAudioState() {
  const script = `
Add-Type -TypeDefinition @"
${AUDIO_CS}
"@ -Language CSharp
[KinetixAudio]::GetState()
`;
  const out = await runPowerShell(script, 6000);
  if (!out || !out.includes(',')) return { volume: 50, muted: false };
  const [volStr, muteStr] = out.split(',');
  return {
    volume: Math.max(0, Math.min(100, parseInt(volStr, 10) || 0)),
    muted: muteStr.trim() === '1'
  };
}

async function setAudioState({ volume, muted }) {
  const cmds = [];
  if (typeof volume === 'number') {
    const clamped = Math.max(0, Math.min(100, Math.round(volume)));
    cmds.push(`[KinetixAudio]::SetLevel(${clamped})`);
  }
  if (typeof muted === 'boolean') {
    cmds.push(`[KinetixAudio]::SetMute($${muted ? 'true' : 'false'})`);
  }
  cmds.push('[KinetixAudio]::GetState()');

  const script = `
Add-Type -TypeDefinition @"
${AUDIO_CS}
"@ -Language CSharp
${cmds.join('\n')}
`;
  const out = await runPowerShell(script, 6000);
  if (!out || !out.includes(',')) return { ok: false };
  const [volStr, muteStr] = out.split(',');
  return {
    ok: true,
    volume: Math.max(0, Math.min(100, parseInt(volStr, 10) || 0)),
    muted: muteStr.trim() === '1'
  };
}

function setPowerPlan(guid) {
  return new Promise((resolve) => {
    if (!/^[a-fA-F0-9-]+$/.test(guid)) {
      resolve({ ok: false, error: 'Geçersiz güç planı.' });
      return;
    }
    execFile('powercfg', ['/setactive', guid], { windowsHide: true }, (err) => {
      if (err) resolve({ ok: false, error: err.message });
      else resolve({ ok: true });
    });
  });
}

async function runSystemAction(action) {
  try {
    switch (action) {
      case 'bluetooth':
        await shell.openExternal('ms-settings:bluetooth');
        return { ok: true };
      case 'sound':
        await shell.openExternal('ms-settings:sound');
        return { ok: true };
      case 'taskmgr':
        exec('start taskmgr', { windowsHide: true });
        return { ok: true };
      case 'lock':
        execFile('rundll32.exe', ['user32.dll,LockWorkStation'], { windowsHide: true });
        return { ok: true };
      case 'sleep':
        execFile('rundll32.exe', ['powrprof.dll,SetSuspendState', '0,1,0'], { windowsHide: true });
        return { ok: true };
      default:
        return { ok: false, error: 'Bilinmeyen işlem.' };
    }
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

module.exports = {
  getFastMetrics,
  getGpuStats,
  getDevicesAndBatteries,
  getAudioState,
  setAudioState,
  setPowerPlan,
  runSystemAction
};
