@echo off
setlocal
cd /d "%~dp0"

echo Starting Steve VTuber Server...
powershell -NoProfile -Command "$c = New-Object System.Net.Sockets.TcpClient; try { $ar = $c.BeginConnect('127.0.0.1', 3737, $null, $null); $ok = $ar.AsyncWaitHandle.WaitOne(150); if (-not ($ok -and $c.Connected)) { Start-Process -FilePath 'node' -ArgumentList 'server/index.mjs' -WorkingDirectory '%~dp0' } } finally { $c.Close() }"

timeout /t 1 /nobreak >nul
start "" "http://127.0.0.1:3737/stage"
start "" "http://127.0.0.1:3737/controls"
