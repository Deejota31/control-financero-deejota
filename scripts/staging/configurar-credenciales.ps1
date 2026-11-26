# Guarda UNA VEZ las credenciales de deejota-staging, cifradas con la cuenta de Windows (DPAPI), FUERA del repositorio.
# Solo este usuario en este equipo puede descifrarlas. Nunca se imprimen. Borrar: configurar-credenciales.ps1 -Borrar
# Texto sin acentos a proposito (Windows PowerShell 5.1).
param([switch]$Borrar)
$ErrorActionPreference = 'Stop'
$ref = 'livyghtwnlnbjbupxjrg'
$carpeta = Join-Path $env:LOCALAPPDATA 'deejota-staging'
$archivo = Join-Path $carpeta 'credenciales.xml'
Set-Location (Join-Path $PSScriptRoot '..\..')

if ($Borrar) { if (Test-Path $archivo) { Remove-Item $archivo -Force }; Write-Host 'Credenciales de staging borradas de este equipo.'; exit 0 }

function Pedir([string]$titulo, [string]$ayuda, [string]$patron, [string]$siFalla) {
  Write-Host ''
  Write-Host $titulo -ForegroundColor Cyan
  Write-Host $ayuda
  for ($i = 1; $i -le 3; $i++) {
    $seguro = Read-Host 'Pega aqui (no se vera) y pulsa Enter' -AsSecureString
    $texto = ([System.Net.NetworkCredential]::new('', $seguro).Password).Trim()
    if ($texto -match $patron) { return (ConvertTo-SecureString $texto -AsPlainText -Force) }
    Write-Host $siFalla -ForegroundColor Yellow
  }
  Write-Host 'DETENIDO: no se guardo nada.' -ForegroundColor Red; exit 2
}

Write-Host 'Credenciales de deejota-staging (NUNCA las de produccion).' -ForegroundColor Green

$publica = Pedir '1 de 5 - Clave publica' 'Settings > API Keys > Publishable key (sb_publishable_...)' '^sb_publishable_\S+$' 'Debe empezar por sb_publishable_'
$secreta = Pedir '2 de 5 - Clave secreta' 'Settings > API Keys > Secret keys > default > icono de copiar (sb_secret_...)' '^sb_secret_\S+$' 'Debe empezar por sb_secret_'
$cadena = Pedir '3 de 5 - Cadena del Session pooler' 'Boton Connect > Direct > Session pooler. Pegala TAL CUAL, sin poner la contrasena.' ("^postgresql://postgres\.$ref" + ':[^@]*@[a-z0-9.-]+\.pooler\.supabase\.com:5432/postgres\??$') 'Debe ser la cadena del Session pooler de staging (puerto 5432).'
$clave = Pedir '4 de 5 - Contrasena de la base de datos' 'La de staging, de tu gestor de contrasenas.' '^.{6,}$' 'La contrasena esta vacia o es demasiado corta.'
$token = Pedir '5 de 5 - Token de acceso LIMITADO a staging' 'supabase.com/dashboard/account/tokens > Generate new token (con alcance). Solo el proyecto deejota-staging. Empieza por sbp_fc' '^sbp_fc\S+$' 'Debe ser un token CON ALCANCE (empieza por sbp_fc). Un token clasico daria acceso tambien a produccion.'

$servidor = [regex]::Match([System.Net.NetworkCredential]::new('', $cadena).Password, '@([a-z0-9.-]+\.pooler\.supabase\.com):5432').Groups[1].Value
New-Item -ItemType Directory -Force $carpeta | Out-Null
@{ ref = $ref; servidor = $servidor; publica = $publica; secreta = $secreta; clave = $clave; token = $token } | Export-Clixml -Path $archivo -Force
Write-Host ''
Write-Host "Guardado cifrado en $archivo" -ForegroundColor Green
Write-Host 'Comprobando (solo lectura)...'
& powershell -NoProfile -ExecutionPolicy Bypass -File scripts/staging/con-credenciales.ps1 verificar-credenciales
exit $LASTEXITCODE
