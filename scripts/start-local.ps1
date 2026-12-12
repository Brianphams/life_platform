$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$nodeBinary = (Get-Command node).Source
$databaseBinary = 'C:\xampp\mysql\bin\mysqld.exe'

function Test-LocalPort([int]$Port) {
  $client = [System.Net.Sockets.TcpClient]::new()
  try { $client.Connect('127.0.0.1', $Port); return $true }
  catch { return $false }
  finally { $client.Dispose() }
}

if (!(Test-Path -LiteralPath "$projectRoot\apps\api\.env")) {
  throw 'Local database is not configured. Follow docs/local-database.md first.'
}
if (!(Test-LocalPort 33306)) {
  Start-Process -FilePath $databaseBinary -ArgumentList @("--defaults-file=`"$projectRoot\.local\mysql\my.ini`"", '--bind-address=127.0.0.1') -WindowStyle Hidden -WorkingDirectory $projectRoot
  for ($attempt = 0; $attempt -lt 30 -and !(Test-LocalPort 33306); $attempt++) { Start-Sleep -Milliseconds 500 }
  if (!(Test-LocalPort 33306)) { throw 'MariaDB failed to start. Inspect .local/mysql/*.err.' }
}
if (!(Test-LocalPort 3102)) {
  Start-Process -FilePath $nodeBinary -ArgumentList @('--env-file=.env', 'dist/main.js') -WindowStyle Hidden -WorkingDirectory "$projectRoot\apps\api" -RedirectStandardOutput "$projectRoot\.local\api.log" -RedirectStandardError "$projectRoot\.local\api-error.log"
}
if (!(Test-LocalPort 3200)) {
  Start-Process -FilePath $nodeBinary -ArgumentList @('../../node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3200') -WindowStyle Hidden -WorkingDirectory "$projectRoot\apps\web" -RedirectStandardOutput "$projectRoot\.local\web.log" -RedirectStandardError "$projectRoot\.local\web-error.log"
}
Write-Output 'TalentFlow: http://127.0.0.1:3200 — database files persist in .local/mysql.'
