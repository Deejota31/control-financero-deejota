# Ejecuta UN script de la lista con las credenciales de staging en variables de ese proceso, y las borra al terminar. No imprime nada secreto.
# Uso: powershell -ExecutionPolicy Bypass -File scripts/staging/con-credenciales.ps1 <nombre> [argumentos]
param([Parameter(Mandatory = $true, Position = 0)][string]$Nombre, [Parameter(ValueFromRemainingArguments = $true)][string[]]$Resto)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..\..')
# Lista cerrada. conToken: solo estos reciben el token de la API de administracion (limitado a staging).
$permitidos = @{
  'verificar-credenciales' = @{ ruta = 'scripts/staging/verificar-credenciales.mjs'; conToken = $true }
  'aplicar-lotes'          = @{ ruta = 'scripts/staging/aplicar-lotes.mjs'; conToken = $false }
  'desplegar-funciones'    = @{ ruta = 'scripts/staging/desplegar-funciones.mjs'; conToken = $true }
  'configurar-staging'     = @{ ruta = 'scripts/staging/configurar-staging.mjs'; conToken = $true }
  'sembrar'                = @{ ruta = 'scripts/staging/sembrar-datos-sinteticos.mjs'; conToken = $false }
  'limite'                 = @{ ruta = 'scripts/probar-limite-validaciones.mjs'; conToken = $false }
  'auditoria'              = @{ ruta = 'scripts/auditar-aislamiento.mjs'; conToken = $false }
  'e2e-staging'            = @{ ruta = 'scripts/staging/e2e-staging.mjs'; conToken = $false }
  'probar-cache'           = @{ ruta = 'scripts/staging/probar-cache.mjs'; conToken = $false }
  'probar-gancho'          = @{ ruta = 'scripts/staging/probar-gancho.mjs'; conToken = $true }
}
if (-not $permitidos.ContainsKey($Nombre)) { Write-Host "DENEGADO: '$Nombre' no esta en la lista." -ForegroundColor Red; exit 2 }
$archivo = Join-Path $env:LOCALAPPDATA 'deejota-staging\credenciales.xml'
if (-not (Test-Path $archivo)) { Write-Host 'No hay credenciales. Ejecuta antes scripts/staging/configurar-credenciales.ps1' -ForegroundColor Yellow; exit 2 }
$c = Import-Clixml $archivo
function Texto($s) { [System.Net.NetworkCredential]::new('', $s).Password }
$nombres = 'STAGING_REF', 'STAGING_API_URL', 'STAGING_ANON_KEY', 'STAGING_SERVICE_KEY', 'STAGING_DB_URL', 'CONFIRMO_STAGING', 'SUPABASE_ACCESS_TOKEN'
try {
  Remove-Item Env:SUPABASE_ACCESS_TOKEN, Env:SUPABASE_DB_PASSWORD -ErrorAction SilentlyContinue
  $env:STAGING_REF = $c.ref
  $env:STAGING_API_URL = "https://$($c.ref).supabase.co"
  $env:STAGING_ANON_KEY = Texto $c.publica
  $env:STAGING_SERVICE_KEY = Texto $c.secreta
  $env:STAGING_DB_URL = "postgresql://postgres.$($c.ref):$([uri]::EscapeDataString((Texto $c.clave)))@$($c.servidor):5432/postgres"
  $env:CONFIRMO_STAGING = 'si-es-staging'
  if ($permitidos[$Nombre].conToken) { $env:SUPABASE_ACCESS_TOKEN = Texto $c.token }
  $extra = @(); if ($Resto) { $extra = $Resto }
  if ($Nombre -in 'sembrar', 'limite', 'auditoria') { $extra = @($extra) + '--destino=staging' }
  & node $permitidos[$Nombre].ruta @extra
  $codigo = $LASTEXITCODE
}
finally { foreach ($n in $nombres) { Remove-Item "Env:$n" -ErrorAction SilentlyContinue } }
exit $codigo
