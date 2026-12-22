param([switch]$Check,[switch]$Silent)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
function Test-LocalPage($url){
 try { return (Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 4).StatusCode -eq 200 } catch {return $false}
}
function Wait-LocalPage($url){
 for($i=0;$i -lt 55;$i++){if(Test-LocalPage $url){return}; Start-Sleep 1}
 throw "Service unavailable: $url. See .local logs"
}
New-Item .local -ItemType Directory -Force | Out-Null
if(!(Test-Path .venv/Scripts/python.exe)){throw 'Run SETUP.cmd before START.cmd'}
$env:SPT_DEMO=if($Check){'check'}else{'1'}
$env:PORT=if($Check){'4019'}else{'4017'}
$webPort=if($Check){'3019'}else{'3017'}
$env:CORS_ORIGIN="http://127.0.0.1:$webPort"
$env:VITE_API_URL="http://127.0.0.1:$env:PORT"
$env:VITE_USE_MOCK="false"
$env:VITE_SHOW_PORT=$webPort
Write-Host "Checking Docker and PostgreSQL..."
docker info --format '{{.ServerVersion}}'
if($LASTEXITCODE){
 Start-Process "$env:ProgramFiles\Docker\Docker\Docker Desktop.exe" -WindowStyle Hidden
 for($i=0;$i -lt 80;$i++){Start-Sleep 2; docker info --format '{{.ServerVersion}}';if(!$LASTEXITCODE){break}}
}
docker compose -f backend/docker-compose.yml up -d --wait --no-recreate
if($LASTEXITCODE){throw "Docker is unavailable"}
if((Get-Command ollama -ErrorAction SilentlyContinue) -and !(Test-LocalPage 'http://127.0.0.1:11434/api/tags')){
 Start-Process ollama -ArgumentList 'serve' -WindowStyle Hidden
}
if(!(Test-LocalPage "$env:VITE_API_URL/health")){
 Start-Process node -WorkingDirectory "$PSScriptRoot/backend" -ArgumentList 'node_modules/tsx/dist/cli.mjs src/index.ts' -WindowStyle Hidden -RedirectStandardOutput "$PSScriptRoot/.local/$([guid]::NewGuid()).log" -RedirectStandardError "$PSScriptRoot/.local/api$webPort.log"
}
Wait-LocalPage "$env:VITE_API_URL/health"
$env:PORT=$webPort
if(!(Test-LocalPage $env:CORS_ORIGIN)){
 Start-Process node -ArgumentList "node_modules/vite/bin/vite.js dev --host 127.0.0.1 --port $webPort --strictPort" -WindowStyle Hidden -RedirectStandardOutput "$PSScriptRoot/.local/$([guid]::NewGuid()).log" -RedirectStandardError "$PSScriptRoot/.local/web$webPort.log"
}
Wait-LocalPage $env:CORS_ORIGIN
Write-Host $env:CORS_ORIGIN
if(!$Silent){Start-Process ($env:CORS_ORIGIN+$(if($Check){"/results"}else{"/import"}))}
