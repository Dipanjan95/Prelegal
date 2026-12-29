# Builds and starts Prelegal, replacing the copy that is running, if any.
# Set $env:PRELEGAL_PORT to use a port other than 8000.
Get-Command docker -ErrorAction Stop | Out-Null
# Docker reports progress as error output, which 'Stop' would treat as a failure
# when the output is redirected. The exit codes show whether Docker succeeded.
$ErrorActionPreference = 'Continue'
$compose = Join-Path $PSScriptRoot '..\compose.yaml'
if (-not $env:PRELEGAL_PORT) { $env:PRELEGAL_PORT = '8000' }

docker compose --file $compose down
if ($LASTEXITCODE -ne 0) { exit 1 }

if (Get-NetTCPConnection -State Listen -LocalPort $env:PRELEGAL_PORT -ErrorAction SilentlyContinue) {
    Write-Host "Port $env:PRELEGAL_PORT is in use by another program."
    Write-Host 'Stop that program, or set $env:PRELEGAL_PORT to a different port.'
    exit 1
}

docker compose --file $compose up --build --detach --wait --wait-timeout 60
if ($LASTEXITCODE -ne 0) {
    docker compose --file $compose logs --tail 50
    Write-Host 'Prelegal did not start.'
    exit 1
}

Write-Host "Prelegal is running at http://localhost:$env:PRELEGAL_PORT"
