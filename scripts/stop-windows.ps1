# Stops Prelegal and deletes its container, including the database.
Get-Command docker -ErrorAction Stop | Out-Null
# Docker reports progress as error output, which 'Stop' would treat as a failure
# when the output is redirected. The exit codes show whether Docker succeeded.
$ErrorActionPreference = 'Continue'
$compose = Join-Path $PSScriptRoot '..\compose.yaml'

docker compose --file $compose down
if ($LASTEXITCODE -ne 0) { exit 1 }
Write-Host 'Prelegal is stopped.'
