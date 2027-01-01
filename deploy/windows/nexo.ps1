<#
  Nexo Academy no Windows Server (sem Docker).
  Rode no PowerShell como Administrador:   C:\nexo\nexo.ps1 <comando>

    instalar          instala tudo (Node, PostgreSQL, Caddy com HTTPS, conversores), cria o Proprietário e liga os serviços
    atualizar         baixa a versão nova do GitHub, recompila e reinicia (o site fica fora menos de 1 minuto)
    status            situação dos serviços
    logs [app|worker|caddy]   últimas linhas do registro
    reiniciar         reinicia os três serviços
    verificar         confere a configuração de produção
    cursos [ARQUIVO]  importa os cursos prontos (nexo-cursos.zip) como rascunho, sem publicar
    identidade [confirmar|desfazer]   mostra, aplica ou desfaz as cores, o logotipo e a arte do certificado da Nexo Academy
    capas [confirmar|desfazer]        mostra, coloca ou desfaz as capas e os banners dos cursos (nexo-capas.zip)
    criar-dono        cria o Proprietário (pede e-mail, nome e senha)
    backup            gera um backup agora (banco + arquivos)
    backups           lista os backups
    restaurar ARQUIVO volta o banco e os arquivos para um backup (pede confirmação)

  Pastas: C:\nexo\app (versão em uso), C:\nexo\dados (arquivos, backups, certificados), C:\nexo\.env.producao (segredos).
#>
param([Parameter(Position = 0)][string]$Comando = "", [Parameter(Position = 1)][string]$Arg = "")

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Repo = "resgatecbv-boop/nexo-academy"
$Branch = "main"
$Root = "C:\nexo"
$EnvFile = Join-Path $Root ".env.producao"
$App = Join-Path $Root "app"
$Releases = Join-Path $Root "versoes"
$Tools = Join-Path $Root "ferramentas"
$Svc = Join-Path $Root "servicos"
$Data = Join-Path $Root "dados"
$Logs = Join-Path $Root "logs"
$Utf8 = New-Object System.Text.UTF8Encoding $false
$Services = @("nexo-app", "nexo-worker", "nexo-caddy")

function Say($t) { Write-Host "==> $t" -ForegroundColor Cyan }
function Ok($t) { Write-Host "    $t" -ForegroundColor Green }
function Warn($t) { Write-Host "    $t" -ForegroundColor Yellow }
function Fail($t) { Write-Host "ERRO: $t" -ForegroundColor Red; exit 1 }
function WriteText($path, $text) { [IO.File]::WriteAllText($path, $text, $Utf8) }
function Download($url, $out) { Invoke-WebRequest -Uri $url -OutFile $out -UseBasicParsing -Headers @{ "User-Agent" = "nexo-instalador" } }
function RandHex($n) { $b = New-Object byte[] $n; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); ($b | ForEach-Object { $_.ToString("x2") }) -join "" }
function RandB64($n) { $b = New-Object byte[] $n; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b) }

function Assert-Admin {
  $id = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
  if (-not $id.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Fail "Abra o PowerShell como Administrador (botão direito > Executar como administrador)." }
}

function Refresh-Path {
  $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
}

function Add-MachinePath($dir) {
  $p = [Environment]::GetEnvironmentVariable("Path", "Machine")
  if (($p -split ";") -notcontains $dir) { [Environment]::SetEnvironmentVariable("Path", "$p;$dir", "Machine") }
  Refresh-Path
}

# Lê o .env.producao (CHAVE="valor") para o ambiente deste PowerShell (os serviços leem o arquivo direto).
function Read-EnvFile {
  if (-not (Test-Path $EnvFile)) { Fail "Falta o $EnvFile. Rode: C:\nexo\nexo.ps1 instalar" }
  $vars = @{}
  foreach ($line in [IO.File]::ReadAllLines($EnvFile)) {
    if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') {
      $v = $Matches[2].Trim()
      if ($v.Length -ge 2 -and (($v.StartsWith('"') -and $v.EndsWith('"')) -or ($v.StartsWith("'") -and $v.EndsWith("'")))) { $v = $v.Substring(1, $v.Length - 2) }
      $vars[$Matches[1]] = $v
    }
  }
  return $vars
}
function Import-EnvFile { $vars = Read-EnvFile; foreach ($k in $vars.Keys) { Set-Item -Path "env:$k" -Value $vars[$k] }; return $vars }

function Run($exe, [string[]]$argv, $cwd) {
  if ($cwd) { Push-Location $cwd }
  try {
    & $exe @argv | Out-Host
    if ($LASTEXITCODE -ne 0) { Fail "$exe $($argv -join ' ') terminou com erro ($LASTEXITCODE)." }
  } finally { if ($cwd) { Pop-Location } }
}

# ───────────────────────────────────────────── programas

function Install-Node {
  if (Get-Command node -ErrorAction SilentlyContinue) {
    $v = (& node -v)
    if ($v -match '^v(2[2-9]|[3-9]\d)\.') { Ok "Node.js $v já instalado."; return }
  }
  Say "Instalando Node.js 22 (LTS)"
  $idx = Invoke-RestMethod -Uri "https://nodejs.org/dist/index.json" -UseBasicParsing
  $rel = $idx | Where-Object { $_.version -like "v22.*" -and $_.lts } | Select-Object -First 1
  if (-not $rel) { Fail "Não achei a versão 22 do Node.js." }
  $msi = Join-Path $env:TEMP "node-$($rel.version)-x64.msi"
  Download "https://nodejs.org/dist/$($rel.version)/node-$($rel.version)-x64.msi" $msi
  Start-Process msiexec.exe -ArgumentList "/i `"$msi`" /qn /norestart" -Wait
  Refresh-Path
  Ok "Node.js $(& node -v)"
}

function Pg-Bin {
  $d = Get-ChildItem "C:\Program Files\PostgreSQL" -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^\d+$' -and [int]$_.Name -ge 16 } | Sort-Object { [int]$_.Name } -Descending | Select-Object -First 1
  if ($d) { return (Join-Path $d.FullName "bin") }
  return $null
}

function Install-Postgres($superPass) {
  if (Pg-Bin) { Ok "PostgreSQL já instalado ($(Pg-Bin))."; return $false }
  Say "Instalando PostgreSQL 16 (pode levar alguns minutos)"
  $versions = Invoke-RestMethod -Uri "https://www.postgresql.org/versions.json" -UseBasicParsing
  $minor = ($versions | Where-Object { "$($_.major)" -eq "16" }).latestMinor
  if ($null -eq $minor) { Fail "Não achei a versão 16 do PostgreSQL." }
  $exe = Join-Path $env:TEMP "postgresql-16.$minor-windows-x64.exe"
  Download "https://get.enterprisedb.com/postgresql/postgresql-16.$minor-1-windows-x64.exe" $exe
  Start-Process $exe -ArgumentList "--mode unattended --unattendedmodeui none --superpassword `"$superPass`" --servicename postgresql-16 --serverport 5432 --enable-components server,commandlinetools" -Wait
  if (-not (Pg-Bin)) { Fail "A instalação do PostgreSQL não terminou." }
  Ok "PostgreSQL 16.$minor"
  return $true
}

function Install-Caddy {
  $exe = Join-Path $Tools "caddy.exe"
  if (Test-Path $exe) { Ok "Caddy já instalado."; return }
  Say "Baixando Caddy (HTTPS automático)"
  Download "https://caddyserver.com/api/download?os=windows&arch=amd64" $exe
  Ok (& $exe version)
}

function Install-WinSW {
  $exe = Join-Path $Tools "WinSW-x64.exe"
  if (Test-Path $exe) { return }
  Say "Baixando WinSW (serviços do Windows)"
  Download "https://github.com/winsw/winsw/releases/download/v2.12.0/WinSW-x64.exe" $exe
}

function Install-Converters {
  # Conversão de PowerPoint/Word (LibreOffice), PDF em imagens (Poppler) e vídeo (FFmpeg), usados pelo worker.
  $pop = Join-Path $Tools "poppler"
  if (-not (Get-ChildItem $pop -Recurse -Filter pdftoppm.exe -ErrorAction SilentlyContinue | Select-Object -First 1)) {
    Say "Baixando Poppler (PDF)"
    $rel = Invoke-RestMethod -Uri "https://api.github.com/repos/oschwartz10612/poppler-windows/releases/latest" -UseBasicParsing -Headers @{ "User-Agent" = "nexo-instalador" }
    $asset = $rel.assets | Where-Object { $_.name -like "*.zip" } | Select-Object -First 1
    $zip = Join-Path $env:TEMP "poppler.zip"
    Download $asset.browser_download_url $zip
    Expand-Archive $zip -DestinationPath $pop -Force
  }
  $bin = (Get-ChildItem $pop -Recurse -Filter pdftoppm.exe | Select-Object -First 1).DirectoryName
  Add-MachinePath $bin

  $ff = Join-Path $Tools "ffmpeg"
  if (-not (Get-ChildItem $ff -Recurse -Filter ffmpeg.exe -ErrorAction SilentlyContinue | Select-Object -First 1)) {
    Say "Baixando FFmpeg (vídeo)"
    $zip = Join-Path $env:TEMP "ffmpeg.zip"
    Download "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip" $zip
    Expand-Archive $zip -DestinationPath $ff -Force
  }
  Add-MachinePath (Get-ChildItem $ff -Recurse -Filter ffmpeg.exe | Select-Object -First 1).DirectoryName

  if (-not (Test-Path "C:\Program Files\LibreOffice\program\soffice.exe")) {
    Say "Instalando LibreOffice (PowerPoint e Word) - download grande"
    $list = (Invoke-WebRequest -Uri "https://download.documentfoundation.org/libreoffice/stable/" -UseBasicParsing).Content
    $ver = [regex]::Matches($list, 'href="(\d+\.\d+\.\d+)/"') | ForEach-Object { $_.Groups[1].Value } | Sort-Object { [version]$_ } -Descending | Select-Object -First 1
    if (-not $ver) { Warn "Não achei a versão do LibreOffice; apresentações não serão convertidas até instalar manualmente."; return }
    $msi = Join-Path $env:TEMP "LibreOffice_$ver.msi"
    Download "https://download.documentfoundation.org/libreoffice/stable/$ver/win/x86_64/LibreOffice_${ver}_Win_x86-64.msi" $msi
    Start-Process msiexec.exe -ArgumentList "/i `"$msi`" /qn /norestart ALLUSERS=1 CREATEDESKTOPLINK=0 REGISTER_ALL_MSO_TYPES=0 ISCHECKFORPRODUCTUPDATES=0 QUICKSTART=0" -Wait
  }
  Ok "Conversores prontos."
}

# ───────────────────────────────────────────── configuração

function New-EnvFile($dbPass) {
  if (Test-Path $EnvFile) { Ok "$EnvFile já existe (mantido)."; return }
  Say "Configuração"
  $domain = Read-Host "Endereço da plataforma [academynexo.com.br]"
  if (-not $domain) { $domain = "academynexo.com.br" }
  $domain = $domain.Trim().ToLower() -replace '^https?://', '' -replace '/.*$', ''
  do { $email = (Read-Host "Seu e-mail (avisos do HTTPS e login do Proprietário)").Trim() } while ($email -notmatch '^[^@\s]+@[^@\s]+\.[^@\s]+$')
  $key = RandB64 32
  $vapid = $null
  $text = @"
# Gerado por nexo.ps1. Não envie este arquivo para ninguém. Guarde uma cópia da APP_ENCRYPTION_KEY em local seguro.
NODE_ENV="production"
APP_DOMAIN="$domain"
APP_URL="https://$domain"
ACME_EMAIL="$email"
TRUSTED_PROXY_HOPS="1"
PORT="3000"
HOSTNAME="127.0.0.1"
DATABASE_URL="postgresql://nexo:$dbPass@127.0.0.1:5432/nexo?schema=public"
APP_ENCRYPTION_KEY="$key"
DEFAULT_COMPANY_SLUG="resgate-e-combate"
PLATFORM_BASE_DOMAIN=""
REQUIRE_EMAIL_VERIFICATION="true"
STORAGE_DIR="C:/nexo/dados/storage"
BACKUP_DIR="C:/nexo/dados/backups"
BACKUP_KEEP="14"
SOFFICE_PATH="C:/Program Files/LibreOffice/program/soffice.exe"

# E-mail (Brevo ou outro SMTP). Sem SMTP, os e-mails só aparecem no registro.
SMTP_HOST=""
SMTP_PORT="587"
SMTP_USER=""
SMTP_PASSWORD=""
SMTP_FROM="Nexo Academy <nao-responda@$domain>"

# Pagamentos: vazio = checkout indisponível até configurar o Mercado Pago.
PAYMENT_PROVIDER=""
PAYMENT_ENV="sandbox"
PAYOUT_PROVIDER=""
MP_ACCESS_TOKEN=""
MP_WEBHOOK_SECRET=""

# IA: vazio = recursos de IA indisponíveis.
AI_PROVIDER=""
ANTHROPIC_API_KEY=""
AI_MODEL="claude-opus-5-5"

# Notificações no celular (preenchidas pelo instalador)
VAPID_SUBJECT="mailto:$email"
"@
  New-Item -ItemType Directory -Force -Path $Root | Out-Null
  WriteText $EnvFile $text
  # Só Administradores e o sistema leem o arquivo de segredos.
  icacls $EnvFile /inheritance:r /grant:r "*S-1-5-32-544:(F)" "*S-1-5-18:(F)" | Out-Null
  Ok "Criado $EnvFile"
}

# Só Administradores e o sistema (serviços) acessam: backups têm o banco inteiro e os arquivos dos cursos.
function Protect-Dir($dir) {
  icacls $dir /inheritance:r /grant:r "*S-1-5-32-544:(OI)(CI)F" "*S-1-5-18:(OI)(CI)F" /T /C /Q | Out-Null
}

function Add-EnvLine($name, $value) {
  $lines = [IO.File]::ReadAllLines($EnvFile) | Where-Object { $_ -notmatch "^\s*$name\s*=" }
  $lines += "$name=`"$value`""
  WriteText $EnvFile (($lines -join "`r`n") + "`r`n")
}
function Remove-EnvLine($name) {
  $lines = [IO.File]::ReadAllLines($EnvFile) | Where-Object { $_ -notmatch "^\s*$name\s*=" }
  WriteText $EnvFile (($lines -join "`r`n") + "`r`n")
}

function Setup-Database($superPass) {
  $vars = Read-EnvFile
  if ($vars["DATABASE_URL"] -notmatch 'postgresql://nexo:([^@]+)@') { Fail "DATABASE_URL inesperada no .env.producao." }
  $dbPass = $Matches[1]
  $psql = Join-Path (Pg-Bin) "psql.exe"
  $env:PGPASSWORD = $superPass
  $exists = & $psql -U postgres -h 127.0.0.1 -tAc "SELECT 1 FROM pg_roles WHERE rolname='nexo'"
  if ($LASTEXITCODE -ne 0) { Fail "Não consegui entrar no PostgreSQL como postgres." }
  if ("$exists".Trim() -ne "1") {
    Say "Criando o banco 'nexo'"
    Run $psql @("-U", "postgres", "-h", "127.0.0.1", "-v", "ON_ERROR_STOP=1", "-c", "CREATE ROLE nexo LOGIN PASSWORD '$dbPass'")
    Run $psql @("-U", "postgres", "-h", "127.0.0.1", "-v", "ON_ERROR_STOP=1", "-c", "CREATE DATABASE nexo OWNER nexo ENCODING 'UTF8' TEMPLATE template0")
  }
  # O banco só aceita conexões do próprio servidor.
  Run $psql @("-U", "postgres", "-h", "127.0.0.1", "-c", "ALTER SYSTEM SET listen_addresses = 'localhost'")
  # Reinicia o serviço desta instalação do PostgreSQL (o nome varia se já estava instalado) e confere a regra.
  $bin = Pg-Bin
  $pgSvc = Get-CimInstance Win32_Service | Where-Object { $_.PathName -and $_.PathName.ToLower().Contains($bin.ToLower()) } | Select-Object -First 1
  if (-not $pgSvc) { Fail "Não achei o serviço do PostgreSQL de $bin." }
  Restart-Service $pgSvc.Name -Force
  $listen = ""
  for ($i = 0; $i -lt 15; $i++) {
    Start-Sleep -Seconds 2
    $listen = & $psql -U postgres -h 127.0.0.1 -tAc "SHOW listen_addresses"
    if ($LASTEXITCODE -eq 0) { break }
  }
  Remove-Item env:PGPASSWORD
  if ("$listen".Trim() -ne "localhost") { Fail "O PostgreSQL não ficou restrito ao próprio servidor (listen_addresses = '$listen')." }
  Ok "Banco pronto (só acessível pelo próprio servidor)."
}

# ───────────────────────────────────────────── versão da aplicação

function Build-Release {
  Say "Baixando a versão mais nova do GitHub"
  New-Item -ItemType Directory -Force -Path $Releases | Out-Null
  $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
  $zip = Join-Path $env:TEMP "nexo-$stamp.zip"
  Download "https://codeload.github.com/$Repo/zip/refs/heads/$Branch" $zip
  $tmp = Join-Path $env:TEMP "nexo-$stamp"
  Expand-Archive $zip -DestinationPath $tmp -Force
  $src = Get-ChildItem $tmp -Directory | Select-Object -First 1
  $dest = Join-Path $Releases $stamp
  Move-Item $src.FullName $dest
  Remove-Item $zip, $tmp -Recurse -Force -ErrorAction SilentlyContinue

  Say "Instalando dependências e compilando (leva alguns minutos)"
  Import-EnvFile | Out-Null
  $env:NODE_ENV = ""   # precisa das dependências de compilação
  $env:NEXT_TELEMETRY_DISABLED = "1"
  Run "npm.cmd" @("ci", "--no-audit", "--no-fund") $dest
  Run "npx.cmd" @("prisma", "generate") $dest
  Run "npm.cmd" @("run", "build") $dest
  Copy-Item (Join-Path $dest ".next\static") (Join-Path $dest ".next\standalone\.next\static") -Recurse -Force
  Copy-Item (Join-Path $dest "public") (Join-Path $dest ".next\standalone\public") -Recurse -Force
  $env:NODE_ENV = "production"
  Ok "Versão $stamp compilada."
  return $dest
}

function Migrate($dir) {
  Say "Atualizando o banco (migrações)"
  Import-EnvFile | Out-Null
  Run "npx.cmd" @("prisma", "migrate", "deploy") $dir
}

function Switch-Release($dir) {
  Stop-NexoServices
  if (Test-Path $App) { cmd /c rmdir "$App" | Out-Null }
  cmd /c mklink /J "$App" "$dir" | Out-Null
  Start-NexoServices
  # Guarda só as 3 versões mais recentes (para voltar atrás se precisar).
  Get-ChildItem $Releases -Directory | Sort-Object Name -Descending | Select-Object -Skip 3 | ForEach-Object {
    if ($_.FullName -ne $dir) { Remove-Item $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }
  }
}

# ───────────────────────────────────────────── serviços

function Write-Caddyfile {
  $vars = Read-EnvFile
  $d = $vars["APP_DOMAIN"]
  $caddy = @"
{
	email $($vars["ACME_EMAIL"])
	on_demand_tls {
		ask http://127.0.0.1:3000/api/tls/permitir
	}
}

$d {
	encode zstd gzip
	reverse_proxy 127.0.0.1:3000
}

www.$d {
	redir https://$d{uri} permanent
}

# Domínios próprios verificados e subdomínios de empresas
https:// {
	tls {
		on_demand
	}
	encode zstd gzip
	reverse_proxy 127.0.0.1:3000
}
"@
  WriteText (Join-Path $Root "Caddyfile") $caddy
}

function Write-Service($id, $name, $exe, $arguments, $workdir, $extraEnv) {
  New-Item -ItemType Directory -Force -Path $Svc, $Logs | Out-Null
  $envXml = ""
  foreach ($k in $extraEnv.Keys) { $envXml += "  <env name=`"$k`" value=`"$($extraEnv[$k])`" />`r`n" }
  $xml = @"
<service>
  <id>$id</id>
  <name>$name</name>
  <description>$name</description>
  <executable>$exe</executable>
  <arguments>$arguments</arguments>
  <workingdirectory>$workdir</workingdirectory>
$envXml  <startmode>Automatic</startmode>

  <onfailure action="restart" delay="10 sec" />
  <onfailure action="restart" delay="30 sec" />
  <resetfailure>1 hour</resetfailure>
  <stoptimeout>20 sec</stoptimeout>
  <logpath>$Logs</logpath>
  <log mode="roll-by-size">
    <sizeThreshold>10240</sizeThreshold>
    <keepFiles>8</keepFiles>
  </log>
</service>
"@
  $wrapper = Join-Path $Svc "$id.exe"
  if (-not (Test-Path $wrapper)) { Copy-Item (Join-Path $Tools "WinSW-x64.exe") $wrapper }
  WriteText (Join-Path $Svc "$id.xml") $xml
  if (-not (Get-Service $id -ErrorAction SilentlyContinue)) { Run $wrapper @("install") }
}

function Register-Services {
  Say "Registrando os serviços do Windows"
  $node = (Get-Command node).Source
  $envArg = "--env-file=`"$EnvFile`""
  Write-Service "nexo-app" "Nexo Academy - site" $node "$envArg server.js" (Join-Path $App ".next\standalone") @{}
  Write-Service "nexo-worker" "Nexo Academy - tarefas em segundo plano" $node "$envArg node_modules\tsx\dist\cli.mjs --tsconfig tsconfig.json scripts\worker.ts" $App @{ "Path" = [Environment]::GetEnvironmentVariable("Path", "Machine") }
  Write-Caddyfile
  New-Item -ItemType Directory -Force -Path (Join-Path $Data "caddy") | Out-Null
  Write-Service "nexo-caddy" "Nexo Academy - HTTPS (Caddy)" (Join-Path $Tools "caddy.exe") "run --config `"$Root\Caddyfile`" --adapter caddyfile" $Root @{ "XDG_DATA_HOME" = "$Data\caddy"; "XDG_CONFIG_HOME" = "$Data\caddy" }
  Ok "Serviços nexo-app, nexo-worker e nexo-caddy registrados (iniciam com o Windows)."
}

function Stop-NexoServices { foreach ($s in $Services) { if (Get-Service $s -ErrorAction SilentlyContinue) { Stop-Service $s -Force -ErrorAction SilentlyContinue } } }
function Start-NexoServices {
  foreach ($s in $Services) { if (Get-Service $s -ErrorAction SilentlyContinue) { Start-Service $s } }
  # Espera o site responder
  for ($i = 0; $i -lt 30; $i++) {
    try { $r = Invoke-WebRequest -Uri "http://127.0.0.1:3000/api/saude" -UseBasicParsing -TimeoutSec 3; if ($r.StatusCode -eq 200) { Ok "Site no ar."; return } } catch { }
    Start-Sleep -Seconds 2
  }
  Warn "O site ainda não respondeu. Veja: C:\nexo\nexo.ps1 logs app"
}

function Open-Firewall {
  Say "Liberando as portas 80 e 443 no firewall"
  foreach ($p in @(@{ n = "Nexo HTTP"; port = 80; proto = "TCP" }, @{ n = "Nexo HTTPS"; port = 443; proto = "TCP" }, @{ n = "Nexo HTTPS (HTTP/3)"; port = 443; proto = "UDP" })) {
    if (-not (Get-NetFirewallRule -DisplayName $p.n -ErrorAction SilentlyContinue)) {
      New-NetFirewallRule -DisplayName $p.n -Direction Inbound -Protocol $p.proto -LocalPort $p.port -Action Allow | Out-Null
    }
  }
  Ok "Portas liberadas. O PostgreSQL (5432) continua fechado para fora."
}

# ───────────────────────────────────────────── tarefas

function Seed-Owner {
  Say "Proprietário da plataforma (sua conta de acesso)"
  $vars = Import-EnvFile
  $email = Read-Host "E-mail do Proprietário [$($vars["ACME_EMAIL"])]"
  if (-not $email) { $email = $vars["ACME_EMAIL"] }
  $name = Read-Host "Seu nome"
  do {
    $sec = Read-Host "Senha do Proprietário (mínimo 10 caracteres; não aparece enquanto digita)" -AsSecureString
    $pass = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
  } while ($pass.Length -lt 10)
  # A senha vai só para este processo, nunca para arquivo.
  $env:SEED_OWNER_EMAIL = $email.Trim(); $env:SEED_OWNER_NAME = $name.Trim(); $env:SEED_OWNER_PASSWORD = $pass
  try { Run "npx.cmd" @("tsx", "prisma/seed.ts") $App }
  finally { Remove-Item env:SEED_OWNER_PASSWORD -ErrorAction SilentlyContinue }
}

function Ensure-Vapid {
  $vars = Read-EnvFile
  if ($vars["VAPID_PUBLIC_KEY"]) { return }
  Say "Gerando as chaves das notificações no celular"
  Push-Location $App
  try { $out = & node scripts/vapid-keys.mjs } finally { Pop-Location }
  foreach ($l in $out) { if ($l -match '^(VAPID_PUBLIC_KEY|VAPID_PRIVATE_KEY)="(.+)"$') { Add-EnvLine $Matches[1] $Matches[2] } }
}

function Do-Backup {
  $vars = Import-EnvFile
  $dir = $vars["BACKUP_DIR"]; $storage = $vars["STORAGE_DIR"]
  $keep = 14; if ($vars["BACKUP_KEEP"]) { $keep = [int]$vars["BACKUP_KEEP"] }
  New-Item -ItemType Directory -Force -Path $dir, $storage | Out-Null
  Protect-Dir $dir
  $stamp = (Get-Date).ToUniversalTime().ToString("yyyyMMdd-HHmmss")
  $work = Join-Path $env:TEMP "nexo-backup-$stamp"
  New-Item -ItemType Directory -Force -Path $work | Out-Null
  try {
    $url = $vars["DATABASE_URL"] -replace '\?.*$', ''
    Run (Join-Path (Pg-Bin) "pg_dump.exe") @("--format=custom", "--no-owner", "--no-privileges", "--file=$work\banco.dump", $url)
    Run "tar.exe" @("-C", $storage, "-cf", "$work\arquivos.tar", ".")
    $sums = foreach ($f in @("banco.dump", "arquivos.tar")) { "$((Get-FileHash (Join-Path $work $f) -Algorithm SHA256).Hash.ToLower())  $f" }
    WriteText (Join-Path $work "SHA256SUMS") (($sums -join "`n") + "`n")
    WriteText (Join-Path $work "CRIADO_EM") "$stamp`n"
    $out = Join-Path $dir "nexo-$stamp.tar.gz"
    Run "tar.exe" @("-C", $work, "-czf", "$out.parcial", "banco.dump", "arquivos.tar", "SHA256SUMS", "CRIADO_EM")
    Move-Item "$out.parcial" $out
    Get-ChildItem $dir -Filter "nexo-*.tar.gz" | Sort-Object LastWriteTime -Descending | Select-Object -Skip $keep | Remove-Item -Force
    Ok "Backup criado: $out ($([math]::Round((Get-Item $out).Length / 1MB, 1)) MB)"
  } finally { Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue }
}

# Cursos prontos: vêm num .zip levado por fora do GitHub, porque trazem o gabarito das provas.
function Find-Zip($file, $name) {
  if ($file) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { Fail "Arquivo não encontrado: $file" }
    return (Resolve-Path -LiteralPath $file).Path
  }
  $places = @($Root)
  if ($env:USERPROFILE) { $places += (Join-Path $env:USERPROFILE "Downloads"), (Join-Path $env:USERPROFILE "Desktop") }
  $found = Get-ChildItem -Path $places -Filter "$name*.zip" -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $found) { Fail "Não achei o $name.zip. Coloque o arquivo em $Root, na Área de Trabalho ou em Downloads e rode de novo." }
  return $found.FullName
}

function Import-Courses($file) {
  $zip = Find-Zip $file "nexo-cursos"
  if (-not (Test-Path (Join-Path $App "scripts\importar-cursos.ts"))) { Fail "A versão instalada ainda não importa cursos. Rode antes: $Root\nexo.ps1 atualizar" }
  Say "Cursos: $zip"
  # Extrai dentro de dados, que só Administradores e o sistema leem, e apaga no fim.
  $work = Join-Path $Data ("cursos-" + (Get-Date -Format "yyyyMMddHHmmss"))
  New-Item -ItemType Directory -Force -Path $work | Out-Null
  try {
    Expand-Archive -LiteralPath $zip -DestinationPath $work -Force
    Import-EnvFile | Out-Null
    $tsx = @("tsx", "--tsconfig", "tsconfig.json", "scripts/importar-cursos.ts", "--pasta=$work")
    Say "Conferindo os arquivos"
    Run "npx.cmd" ($tsx + "--conferir") $App
    Say "Backup antes de importar"
    Do-Backup
    Say "Importando como rascunho"
    Run "npx.cmd" $tsx $App
  } finally { Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue }
  Ok "Pronto. Os cursos estão no painel, em Cursos, como rascunho. Nada foi publicado."
  Warn "Apague o $(Split-Path $zip -Leaf) do servidor: ele tem o gabarito das provas."
}

# Capas e banners dos cursos: vêm num .zip levado por fora do GitHub, porque são arquivos grandes.
function Set-Covers($mode) {
  if (-not (Test-Path (Join-Path $App "scripts\aplicar-capas.ts"))) { Fail "A versão instalada ainda não coloca capas. Rode antes: $Root\nexo.ps1 atualizar" }
  if (@("", "confirmar", "desfazer") -notcontains $mode) { Fail "Use: capas, capas confirmar ou capas desfazer" }
  $tsx = @("tsx", "--tsconfig", "tsconfig.json", "scripts/aplicar-capas.ts")
  Import-EnvFile | Out-Null
  if ($mode -eq "desfazer") {
    Say "Backup antes de desfazer"; Do-Backup
    Run "npx.cmd" ($tsx + "--desfazer") $App
    Ok "Pronto. As capas anteriores voltaram."
    return
  }
  $zip = Find-Zip "" "nexo-capas"
  Say "Imagens: $zip"
  $work = Join-Path $Data ("capas-" + (Get-Date -Format "yyyyMMddHHmmss"))
  New-Item -ItemType Directory -Force -Path $work | Out-Null
  try {
    Expand-Archive -LiteralPath $zip -DestinationPath $work -Force
    $tsx += "--pasta=$work"
    if ($mode -eq "") { Run "npx.cmd" $tsx $App; Say "Para colocar: $Root\nexo.ps1 capas confirmar" }
    else { Say "Backup antes de colocar"; Do-Backup; Run "npx.cmd" ($tsx + "--confirmar") $App; Ok "Pronto. Atualize a página do site. Para voltar: $Root\nexo.ps1 capas desfazer" }
  } finally { Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue }
}

function Set-Identity($mode) {
  if (-not (Test-Path (Join-Path $App "scripts\aplicar-identidade.ts"))) { Fail "A versão instalada ainda não tem a identidade visual. Rode antes: $Root\nexo.ps1 atualizar" }
  $tsx = @("tsx", "--tsconfig", "tsconfig.json", "scripts/aplicar-identidade.ts")
  Import-EnvFile | Out-Null
  switch ($mode) {
    "" { Run "npx.cmd" $tsx $App; Say "Para aplicar: $Root\nexo.ps1 identidade confirmar" }
    "confirmar" { Say "Backup antes de aplicar"; Do-Backup; Run "npx.cmd" ($tsx + "--confirmar") $App; Ok "Pronto. Atualize a página do site. Para voltar: $Root\nexo.ps1 identidade desfazer" }
    "desfazer" { Say "Backup antes de desfazer"; Do-Backup; Run "npx.cmd" ($tsx + "--desfazer") $App; Ok "Pronto. O visual anterior voltou." }
    default { Fail "Use: identidade, identidade confirmar ou identidade desfazer" }
  }
}

function Schedule-Backup {
  $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$Root\nexo.ps1`" backup"
  $trigger = New-ScheduledTaskTrigger -Daily -At 3am
  Register-ScheduledTask -TaskName "Nexo - backup diario" -Action $action -Trigger $trigger -User "SYSTEM" -RunLevel Highest -Force | Out-Null
  Ok "Backup agendado todo dia às 03:00 (horário do servidor)."
}

function Do-Restore($file) {
  $vars = Import-EnvFile
  if (-not $file) { Fail "Informe o arquivo. Veja os nomes com: C:\nexo\nexo.ps1 backups" }
  $path = Join-Path $vars["BACKUP_DIR"] (Split-Path $file -Leaf)
  if (-not (Test-Path $path)) { Fail "Backup não encontrado: $path" }
  $work = Join-Path $env:TEMP ("nexo-restaurar-" + (Get-Date -Format "yyyyMMddHHmmss"))
  New-Item -ItemType Directory -Force -Path $work | Out-Null
  Run "tar.exe" @("-C", $work, "-xzf", $path)
  foreach ($l in [IO.File]::ReadAllLines((Join-Path $work "SHA256SUMS"))) {
    if ($l -match '^([0-9a-f]{64})\s+\*?(.+)$') {
      if ((Get-FileHash (Join-Path $work $Matches[2]) -Algorithm SHA256).Hash.ToLower() -ne $Matches[1]) { Fail "Backup corrompido. Nada foi alterado." }
    }
  }
  $ok = Read-Host "Isto APAGA os dados atuais e volta para $(Split-Path $path -Leaf). Digite RESTAURAR para continuar"
  if ($ok -ne "RESTAURAR") { Fail "Cancelado." }
  Stop-NexoServices
  try {
    $url = $vars["DATABASE_URL"] -replace '\?.*$', ''
    Run (Join-Path (Pg-Bin) "pg_restore.exe") @("--clean", "--if-exists", "--no-owner", "--no-privileges", "--single-transaction", "--dbname=$url", "$work\banco.dump")
    $storage = $vars["STORAGE_DIR"]
    if (Test-Path $storage) { Get-ChildItem $storage -Force | Remove-Item -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $storage | Out-Null
    Run "tar.exe" @("-C", $storage, "-xf", "$work\arquivos.tar")
    Ok "Restaurado a partir de $((Get-Content (Join-Path $work 'CRIADO_EM')).Trim()) (UTC)."
  } finally {
    Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
    Start-NexoServices
  }
}

# ───────────────────────────────────────────── comandos

switch ($Comando) {
  "instalar" {
    Assert-Admin
    New-Item -ItemType Directory -Force -Path $Root, $Tools, $Data, (Join-Path $Data "storage"), (Join-Path $Data "backups"), $Logs | Out-Null
    Protect-Dir $Data
    # Mantém uma cópia deste script em C:\nexo para os próximos comandos.
    if ($PSCommandPath -and ((Resolve-Path $PSCommandPath).Path -ne (Join-Path $Root "nexo.ps1"))) { Copy-Item $PSCommandPath (Join-Path $Root "nexo.ps1") -Force }

    $dbPass = RandHex 24
    if (Test-Path $EnvFile) { $v = Read-EnvFile; if ($v["DATABASE_URL"] -match 'postgresql://nexo:([^@]+)@') { $dbPass = $Matches[1] } }
    New-EnvFile $dbPass

    Install-Node
    $superFile = Join-Path $Root ".postgres-superusuario"
    if (Test-Path $superFile) { $super = (Get-Content $superFile -Raw).Trim() } else { $super = RandHex 24 }
    if (Install-Postgres $super) {
      WriteText $superFile $super
      icacls $superFile /inheritance:r /grant:r "*S-1-5-32-544:(F)" "*S-1-5-18:(F)" | Out-Null
    }
    if (-not (Test-Path $superFile)) { $super = Read-Host "Senha do usuário 'postgres' (PostgreSQL já estava instalado)" }
    Add-MachinePath (Pg-Bin)
    Setup-Database $super
    Install-Caddy
    Install-WinSW
    Install-Converters

    $dir = Build-Release
    Migrate $dir
    if (-not (Test-Path $App)) { cmd /c mklink /J "$App" "$dir" | Out-Null }
    Ensure-Vapid
    Register-Services
    Switch-Release $dir
    Open-Firewall
    Schedule-Backup
    Seed-Owner
    Say "Conferindo a configuração"
    Import-EnvFile | Out-Null
    Push-Location $App; try { & npx.cmd tsx --tsconfig tsconfig.json scripts/check-config.ts } finally { Pop-Location }
    $d = (Read-EnvFile)["APP_DOMAIN"]
    Write-Host ""
    Write-Host "Pronto! Acesse https://$d (o certificado HTTPS sai no primeiro acesso, se o DNS já apontar para este servidor)." -ForegroundColor Green
    Write-Host "Guarde em local seguro uma cópia de C:\nexo\.env.producao (tem a chave de criptografia)." -ForegroundColor Yellow
  }
  "atualizar" {
    Assert-Admin; $dir = Build-Release; Migrate $dir; Switch-Release $dir; Ensure-Vapid
    # Os comandos novos deste script passam a valer na próxima vez.
    Copy-Item (Join-Path $dir "deploy\windows\nexo.ps1") (Join-Path $Root "nexo.ps1") -Force
  }
  "status" { Get-Service $Services -ErrorAction SilentlyContinue | Format-Table Name, Status, StartType -AutoSize }
  "logs" {
    $n = "nexo-app"; if ($Arg) { $n = "nexo-$Arg" }
    Get-ChildItem $Logs -Filter "$n*.log" | Sort-Object LastWriteTime -Descending | Select-Object -First 2 | ForEach-Object { Write-Host "--- $($_.Name)"; Get-Content $_.FullName -Tail 100 }
  }
  "reiniciar" { Assert-Admin; Stop-NexoServices; Start-NexoServices }
  "verificar" { Import-EnvFile | Out-Null; Push-Location $App; try { & npx.cmd tsx --tsconfig tsconfig.json scripts/check-config.ts } finally { Pop-Location } }
  "cursos" { Assert-Admin; Import-Courses $Arg }
  "identidade" { Assert-Admin; Set-Identity $Arg }
  "capas" { Assert-Admin; Set-Covers $Arg }
  "criar-dono" { Assert-Admin; Seed-Owner }
  "backup" { Do-Backup }
  "backups" { $v = Read-EnvFile; Get-ChildItem $v["BACKUP_DIR"] -Filter "nexo-*.tar.gz" | Sort-Object LastWriteTime -Descending | Format-Table Name, @{ n = "MB"; e = { [math]::Round($_.Length / 1MB, 1) } }, LastWriteTime -AutoSize }
  "restaurar" { Assert-Admin; Do-Restore $Arg }
  default { Get-Content $PSCommandPath -TotalCount 20 -Encoding UTF8 | Select-Object -Skip 1 | ForEach-Object { Write-Host $_ } }
}
