# Asistente de P0 (SOLO LECTURA). Pregunta tres datos, define las variables SOLO dentro de este proceso, ejecuta p0-solo-lectura.mjs y las borra.
# No guarda nada en archivos ni en el historial. No pide la clave secreta ni tokens. Texto sin acentos a proposito (Windows PowerShell 5.1).
$ErrorActionPreference = 'Stop'
$ref = 'livyghtwnlnbjbupxjrg'   # proyecto deejota-staging (no es un secreto)
Set-Location (Join-Path $PSScriptRoot '..\..')

Write-Host ''
Write-Host 'P0 de staging: solo lectura. No modifica nada.' -ForegroundColor Cyan
Write-Host ''
Write-Host 'PREGUNTA 1 de 3: la clave PUBLICA (Settings > API Keys > Publishable key).'
$clave = (Read-Host 'Pega la clave que empieza por sb_publishable_').Trim()
if ($clave -notmatch '^sb_publishable_') { Write-Host 'DETENIDO: esa no es la clave publishable. No uses la clave secreta.' -ForegroundColor Red; exit 2 }

Write-Host ''
Write-Host 'PREGUNTA 2 de 3: boton Connect (arriba en Supabase) > Session pooler. Copia la cadena TAL CUAL, con [YOUR-PASSWORD] sin reemplazar.'
$cadena = (Read-Host 'Pega la cadena').Trim()
if ($cadena -notmatch 'postgres\.(?<ref>[a-z0-9]{20}):[^@]*@(?<host>[a-z0-9.-]+\.pooler\.supabase\.com):(?<puerto>\d+)') { Write-Host 'DETENIDO: no parece la cadena del pooler (debe contener .pooler.supabase.com).' -ForegroundColor Red; exit 2 }
$refCadena = $Matches['ref']; $servidor = $Matches['host']; $puerto = $Matches['puerto']
if ($refCadena -ne $ref) { Write-Host "DETENIDO: la cadena es de otro proyecto ($refCadena), no de staging ($ref)." -ForegroundColor Red; exit 2 }
if ($puerto -ne '5432') { Write-Host "DETENIDO: el puerto es $puerto. Elige 'Session pooler' (puerto 5432), no 'Transaction pooler'." -ForegroundColor Red; exit 2 }

Write-Host ''
Write-Host 'PREGUNTA 3 de 3: la contrasena de la base de datos de staging. Al escribirla o pegarla veras asteriscos o nada: es normal.'
$segura = Read-Host 'Contrasena' -AsSecureString
$puntero = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($segura)
try {
  $plana = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($puntero)
  if (-not $plana) { Write-Host 'DETENIDO: la contrasena esta vacia.' -ForegroundColor Red; exit 2 }
  $env:STAGING_REF = $ref
  $env:STAGING_API_URL = "https://$ref.supabase.co"
  $env:STAGING_ANON_KEY = $clave
  $env:STAGING_DB_URL = "postgresql://postgres.$($ref):$([uri]::EscapeDataString($plana))@$($servidor):5432/postgres"
  $env:CONFIRMO_STAGING = 'si-es-staging'
  $plana = $null
  Write-Host ''
  Write-Host 'Ejecutando comprobaciones (puede tardar un minuto)...' -ForegroundColor Cyan
  node scripts/staging/p0-solo-lectura.mjs
  $codigo = $LASTEXITCODE
}
finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($puntero)
  Remove-Item Env:STAGING_REF, Env:STAGING_API_URL, Env:STAGING_ANON_KEY, Env:STAGING_DB_URL, Env:CONFIRMO_STAGING -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host 'Terminado. Copia todo desde "== 1. Aislamiento" hasta aqui y enviaselo a Claude.' -ForegroundColor Cyan
exit $codigo
