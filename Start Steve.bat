@echo off
setlocal
cd /d "%~dp0"

rem Starts Steve's server, or restarts it if it's already running.
rem Exit codes from the PowerShell step: 0 = fresh start, 10 = restarted, 1 = failed.
rem Only a fresh start opens the stage and cockpit; open tabs reconnect on their own after a restart.

echo Starting Steve VTuber Server...
powershell -NoProfile -Command "$dir = '%~dp0'; $restarted = $false; $listen = Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 3737 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1; if ($listen) { $p = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $listen.OwningProcess); if ($p.Name -ne 'node.exe' -or $p.CommandLine -notlike '*server/index.mjs*') { Write-Host 'Port 3737 is in use by another program. Steve was not restarted.'; exit 1 }; Write-Host 'Steve is already running. Restarting...'; Stop-Process -Id $p.ProcessId -Force; for ($i = 0; $i -lt 50 -and (Get-NetTCPConnection -LocalPort 3737 -State Listen -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 100 }; $restarted = $true }; Start-Process -FilePath 'node' -ArgumentList '--env-file-if-exists=.env.local', 'server/index.mjs' -WorkingDirectory $dir; for ($i = 0; $i -lt 150; $i++) { if (Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 3737 -State Listen -ErrorAction SilentlyContinue) { if ($restarted) { exit 10 } else { exit 0 } }; Start-Sleep -Milliseconds 100 }; Write-Host 'Steve did not start within 15 seconds.'; exit 1"

if errorlevel 10 (
  echo Steve restarted. Open tabs will reconnect.
  exit /b 0
)
if errorlevel 1 (
  echo Could not start Steve.
  timeout /t 5 >nul
  exit /b 1
)

start "" "http://127.0.0.1:3737/stage"
start "" "http://127.0.0.1:3737/controls"
