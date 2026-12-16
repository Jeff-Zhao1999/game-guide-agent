# 游戏攻略折扣助手 · 面试演示启动脚本
# 用法：
#   .\start-demo.ps1            启动服务，打印本机 / 手机（同一 Wi-Fi 或手机热点）访问地址
#   .\start-demo.ps1 -Public    同时尝试 Cloudflare 临时公网隧道（免费、免账号，但可能被限流）
#   .\start-demo.ps1 -Stop      停止本脚本启动的服务和隧道
param(
  [switch]$Public,
  [switch]$Stop,
  [int]$Port = 3000
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location -LiteralPath $root

$demoDir = Join-Path $root '.demo'
$serverPidFile = Join-Path $demoDir 'server.pid'
$tunnelPidFile = Join-Path $demoDir 'cloudflared.pid'

function Stop-ByPidFile([string]$file) {
  if (Test-Path -LiteralPath $file) {
    $value = Get-Content -LiteralPath $file -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($value) {
      Stop-Process -Id ([int]$value) -Force -ErrorAction SilentlyContinue
    }
    Remove-Item -LiteralPath $file -ErrorAction SilentlyContinue
  }
}

if ($Stop) {
  Stop-ByPidFile $tunnelPidFile
  Stop-ByPidFile $serverPidFile
  Write-Host '已停止本脚本启动的服务和隧道。'
  exit 0
}

function Test-LocalReady {
  try {
    $r = Invoke-WebRequest -Uri ("http://127.0.0.1:{0}/" -f $Port) -TimeoutSec 3 -UseBasicParsing
    return ($r.StatusCode -eq 200)
  } catch {
    return $false
  }
}

# ---------- 1. 找 bun ----------
$bun = 'D:\bun\bun.exe'
if (-not (Test-Path -LiteralPath $bun)) {
  $cmd = Get-Command bun -ErrorAction SilentlyContinue
  if ($cmd) { $bun = $cmd.Source }
}
if (-not (Test-Path -LiteralPath $bun)) {
  Write-Host '找不到 bun.exe：请确认 D:\bun\bun.exe 存在，或 bun 已加入 PATH。'
  exit 1
}

# ---------- 2. 启动服务端 ----------
if (Test-LocalReady) {
  Write-Host ("端口 {0} 已有服务在运行，直接复用。" -f $Port)
} else {
  New-Item -ItemType Directory -Force -Path $demoDir | Out-Null
  $serverOut = Join-Path $demoDir 'server.log'
  $serverErr = Join-Path $demoDir 'server.err.log'
  Remove-Item -LiteralPath $serverOut, $serverErr -ErrorAction SilentlyContinue
  $proc = Start-Process -FilePath $bun -ArgumentList 'src/index.ts' -WorkingDirectory $root -RedirectStandardOutput $serverOut -RedirectStandardError $serverErr -PassThru -WindowStyle Hidden
  Set-Content -LiteralPath $serverPidFile -Value $proc.Id
  Write-Host ("正在启动服务（PID {0}）..." -f $proc.Id)
  $ready = $false
  for ($i = 0; $i -lt 25; $i++) {
    Start-Sleep -Milliseconds 800
    if ($proc.HasExited) { break }
    if (Test-LocalReady) { $ready = $true; break }
  }
  if (-not $ready) {
    Write-Host '服务没有在 20 秒内就绪。错误日志（.demo\server.err.log）：'
    if (Test-Path -LiteralPath $serverErr) { Get-Content -LiteralPath $serverErr -ErrorAction SilentlyContinue | Select-Object -Last 10 | ForEach-Object { Write-Host $_ } }
    exit 1
  }
}

# ---------- 3. 可选：Cloudflare 临时公网隧道 ----------
$publicUrl = ''
if ($Public) {
  $cf = 'D:\bun\cloudflared.exe'
  if (-not (Test-Path -LiteralPath $cf)) {
    $cfCmd = Get-Command cloudflared -ErrorAction SilentlyContinue
    if ($cfCmd) { $cf = $cfCmd.Source }
  }
  if (-not (Test-Path -LiteralPath $cf)) {
    Write-Host '没找到 cloudflared.exe，跳过公网隧道（只提供局域网地址）。'
  } else {
    New-Item -ItemType Directory -Force -Path $demoDir | Out-Null
    $cfErr = Join-Path $demoDir 'cloudflared.log'
    Remove-Item -LiteralPath $cfErr -ErrorAction SilentlyContinue
    $tproc = Start-Process -FilePath $cf -ArgumentList 'tunnel', '--url', ("http://127.0.0.1:{0}" -f $Port), '--no-autoupdate' -RedirectStandardOutput (Join-Path $demoDir 'cloudflared.out.log') -RedirectStandardError $cfErr -PassThru -WindowStyle Hidden
    Set-Content -LiteralPath $tunnelPidFile -Value $tproc.Id
    Write-Host '正在申请 Cloudflare 临时公网地址（最多等 25 秒）...'
    for ($i = 0; $i -lt 25; $i++) {
      Start-Sleep -Seconds 1
      $text = Get-Content -LiteralPath $cfErr -Raw -ErrorAction SilentlyContinue
      if ($text -match 'https://[a-z0-9-]+\.trycloudflare\.com') { $publicUrl = $Matches[0]; break }
      if ($tproc.HasExited) { break }
    }
    if (-not $publicUrl) {
      Stop-Process -Id $tproc.Id -Force -ErrorAction SilentlyContinue
      Remove-Item -LiteralPath $tunnelPidFile -ErrorAction SilentlyContinue
      Write-Host '这次没拿到公网地址（多半是 Cloudflare 临时隧道限流 429），过一会儿再运行一次带 -Public 的命令试试；局域网访问不受影响。'
    }
  }
}

# ---------- 4. 打印访问地址 ----------
Write-Host ''
Write-Host '========== 游戏攻略折扣助手 已启动 =========='
Write-Host ("本机访问：  http://localhost:{0}" -f $Port)

$ips = @()
try {
  $ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object {
    $_.IPAddress -ne '127.0.0.1' -and
    $_.IPAddress -notlike '169.254.*' -and
    $_.InterfaceAlias -notmatch 'Loopback|vEthernet|VMware|VirtualBox|WSL|Bluetooth|Teredo|isatap'
  }
} catch { }
if ($ips) {
  Write-Host '手机访问（手机和电脑连同一个 Wi-Fi，或手机开热点给电脑连）：'
  foreach ($ip in $ips) {
    Write-Host ("  http://{0}:{1}    （网卡：{2}）" -f $ip.IPAddress, $Port, $ip.InterfaceAlias)
  }
}
if ($publicUrl) {
  Write-Host ("公网访问（手机流量 / 发给别人）： {0}" -f $publicUrl)
} elseif ($Public) {
  Write-Host '公网访问：本次未拿到（见上方提示）。'
}
Write-Host ''
Write-Host '演示账号：webdemo@example.com / 12345678（昵称：面试演示），demo@example.com / 12345678'
Write-Host '停止服务： .\start-demo.ps1 -Stop'