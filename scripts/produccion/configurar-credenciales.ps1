# Guarda las credenciales de PRODUCCION cifradas con la cuenta de Windows (DPAPI), FUERA del repositorio. Nunca se imprimen.
# Borrar al terminar el despliegue: configurar-credenciales.ps1 -Borrar        (Texto sin acentos: Windows PowerShell 5.1.)
param([switch]$Borrar)
$ErrorActionPreference = 'Stop'
$ref = 'etdmfawgyavkfpulenpu'
$carpeta = Join-Path $env:LOCALAPPDATA 'deejota-produccion'
$archivo = Join-Path $carpeta 'credenciales.xml'
Set-Location (Join-Path $PSScriptRoot '..\..')

if ($Borrar) { if (Test-Path $archivo) { Remove-Item $archivo -Force }; Write-Host 'Credenciales de produccion borradas de este equipo (los respaldos se conservan).'; exit 0 }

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

Write-Host "Credenciales de PRODUCCION (proyecto $ref). Comprueba que la direccion del panel contiene esa referencia." -ForegroundColor Yellow

$clave = Pedir '1 de 4 - Contrasena de la base de datos' 'La de produccion. Si no la recuerdas: Project Settings > Database > Reset database password (la aplicacion no se ve afectada).' '^.{6,}$' 'La contrasena esta vacia o es demasiado corta.'
$publica = Pedir '2 de 4 - Clave publica' 'Project Settings > API Keys: Publishable (sb_publishable_...) o, en la pestana Legacy, anon (empieza por eyJ).' '^(sb_publishable_\S+|eyJ\S+)$' 'Debe empezar por sb_publishable_ o por eyJ'
$secreta = Pedir '3 de 4 - Clave secreta' 'La pareja de la anterior: Secret key (sb_secret_...) o, en Legacy, service_role (eyJ...).' '^(sb_secret_\S+|eyJ\S+)$' 'Debe empezar por sb_secret_ o por eyJ'
$token = Pedir '4 de 4 - Token de acceso' 'supabase.com/dashboard/account/tokens > Generate new token CON ALCANCE: solo el proyecto de produccion; permisos Edge Functions (lectura y escritura), Auth (lectura) y Project (lectura). Caducidad: 7 dias.' '^sbp_\S+$' 'Debe empezar por sbp_'

New-Item -ItemType Directory -Force $carpeta | Out-Null
@{ ref = $ref; publica = $publica; secreta = $secreta; clave = $clave; token = $token } | Export-Clixml -Path $archivo -Force
Write-Host ''
Write-Host "Guardado cifrado en $archivo" -ForegroundColor Green
Write-Host 'Comprobando (SOLO LECTURA, no modifica nada)...'
& powershell -NoProfile -ExecutionPolicy Bypass -File scripts/produccion/ejecutar.ps1 leer
exit $LASTEXITCODE
