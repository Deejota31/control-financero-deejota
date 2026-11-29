# Ejecuta UN paso del despliegue con las credenciales cifradas en variables de ese proceso y las borra al terminar. No imprime nada secreto.
# Uso: powershell -ExecutionPolicy Bypass -File scripts/produccion/ejecutar.ps1 <paso> [argumentos]      Con -Staging usa deejota-staging (ensayo).
param([Parameter(Mandatory = $true, Position = 0)][string]$Paso, [switch]$Staging, [Parameter(ValueFromRemainingArguments = $true)][string[]]$Resto)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..\..')
$pasos = @{
  'leer'      = @{ ruta = 'scripts/produccion/leer.mjs'; conToken = $false }
  'respaldar' = @{ ruta = 'scripts/produccion/respaldar.mjs'; conToken = $false }
  'aplicar'   = @{ ruta = 'scripts/produccion/aplicar.mjs'; conToken = $false }
  'funciones' = @{ ruta = 'scripts/produccion/funciones.mjs'; conToken = $true }
  'tareas'    = @{ ruta = 'scripts/produccion/tareas.mjs'; conToken = $false }
}
if (-not $pasos.ContainsKey($Paso)) { Write-Host "DENEGADO: '$Paso' no esta en la lista." -ForegroundColor Red; exit 2 }
$destino = if ($Staging) { 'staging' } else { 'produccion' }
$archivo = Join-Path $env:LOCALAPPDATA "deejota-$destino\credenciales.xml"
if (-not (Test-Path $archivo)) { Write-Host "No hay credenciales de $destino. Ejecuta antes scripts/$destino/configurar-credenciales.ps1" -ForegroundColor Yellow; exit 2 }
$c = Import-Clixml $archivo
function Texto($s) { [System.Net.NetworkCredential]::new('', $s).Password }
$servidor = if ($Staging) { $c.servidor } else { 'aws-0-us-east-1.pooler.supabase.com' }
$nombres = 'DESTINO', 'DESTINO_REF', 'DESTINO_PUBLICA', 'DESTINO_SECRETA', 'DESTINO_DB_URL', 'SUPABASE_ACCESS_TOKEN'
try {
  Remove-Item Env:SUPABASE_ACCESS_TOKEN, Env:SUPABASE_DB_PASSWORD -ErrorAction SilentlyContinue
  $env:DESTINO = $destino
  $env:DESTINO_REF = $c.ref
  $env:DESTINO_PUBLICA = Texto $c.publica
  $env:DESTINO_SECRETA = Texto $c.secreta
  $env:DESTINO_DB_URL = "postgresql://postgres.$($c.ref):$([uri]::EscapeDataString((Texto $c.clave)))@$($servidor):5432/postgres"
  if ($pasos[$Paso].conToken) { $env:SUPABASE_ACCESS_TOKEN = Texto $c.token }
  $extra = @(); if ($Resto) { $extra = $Resto }
  & node $pasos[$Paso].ruta @extra
  $codigo = $LASTEXITCODE
}
finally { foreach ($n in $nombres) { Remove-Item "Env:$n" -ErrorAction SilentlyContinue } }
exit $codigo
