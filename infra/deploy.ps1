<#
  Bebe Depot - local deployment on Docker Desktop's Kubernetes.

  Run from the " infra " folder, in PowerShell:
      powershell -ExecutionPolicy Bypass -File .\deploy.ps1          (asks before applying)
      powershell -ExecutionPolicy Bypass -File .\deploy.ps1 -Yes     (no question)

  1. checks Docker Desktop, its Kubernetes, kubectl, Helm, Terraform and the free disk space
  2. builds the 3 images of the app (API, boutique, backoffice) for the current version of the code
  3. terraform apply: Traefik, metrics-server, Prometheus + Grafana, then the app (Helm chart)
#>
param([switch]$Yes)

# 'Continue': with 'Stop', Windows PowerShell 5.1 turns any message a tool writes on stderr
# (e.g. "No such image" when checking if an image exists) into a fatal error. Exit codes are checked instead.
$ErrorActionPreference = 'Continue'
$infra = $PSScriptRoot
$root = Split-Path $infra -Parent

function Step($text) { Write-Host ""; Write-Host "==> $text" -ForegroundColor Cyan }
function Ok($text) { Write-Host "    OK  $text" -ForegroundColor Green }
function Fail($text) { Write-Host ""; Write-Host "    ERROR: $text" -ForegroundColor Red; exit 1 }
function Has($cmd) { return [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }

# -- 1. Checks --
Step "Checking the tools"
foreach ($tool in @('git', 'docker', 'kubectl', 'helm', 'terraform')) {
  if (-not (Has $tool)) { Fail "$tool not found. Install it (GUIDE-PRESENTATION.md, phase 1), then open a NEW PowerShell window." }
  Ok $tool
}

docker info --format '{{.ServerVersion}}' *> $null
if ($LASTEXITCODE -ne 0) { Fail "Docker Desktop is not running. Start Docker Desktop and wait for 'Engine running'." }
Ok "Docker Desktop is running"

$ctx = (kubectl config current-context 2>$null)
if ($ctx -ne 'docker-desktop') {
  kubectl config use-context docker-desktop *> $null
  if ($LASTEXITCODE -ne 0) { Fail "Kubernetes is not enabled in Docker Desktop (Settings > Kubernetes > Enable Kubernetes)." }
}
$nodes = (kubectl get nodes --no-headers 2>$null)
if ($LASTEXITCODE -ne 0 -or -not ($nodes -match ' Ready ')) { Fail "Docker Desktop's Kubernetes is not ready yet (is the Kubernetes icon green?)." }
Ok "Kubernetes (docker-desktop) is ready"

$freeGb = [math]::Round((Get-PSDrive C).Free / 1GB, 1)
if ($freeGb -lt 8) { Fail "Only $freeGb GB free on C: (at least 8 GB needed). Free some space (see the guide)." }
Ok "$freeGb GB free on C:"

# -- 2. Images --
Step "Building the images (first time: 10 to 15 minutes)"
Push-Location $root
$tag = (git rev-parse --short HEAD).Trim()
$dirty = (git status --porcelain -- server web client)
if ($dirty) { $tag = "$tag-" + (Get-Date -Format 'MMddHHmm') }   # uncommitted changes: new tag so Kubernetes updates
Pop-Location
Write-Host "    Image version: $tag"

$images = @(
  @{ Name = 'api';   Dir = 'server'; Args = @() },
  @{ Name = 'web';   Dir = 'web';    Args = @('--build-arg', 'NEXT_PUBLIC_API_URL=http://api.localhost', '--build-arg', 'NEXT_PUBLIC_SITE_URL=http://shop.localhost') },
  @{ Name = 'admin'; Dir = 'client'; Args = @('--build-arg', 'VITE_API_URL=http://api.localhost', '--build-arg', 'VITE_SITE_URL=http://shop.localhost') }
)
foreach ($img in $images) {
  $ref = "bebedepot/$($img.Name):$tag"
  docker image inspect $ref *> $null
  if ($LASTEXITCODE -eq 0) { Ok "$ref already exists"; continue }
  Write-Host "    -> docker build $ref" -ForegroundColor Yellow
  $buildArgs = @('build', '-t', $ref) + $img.Args + @((Join-Path $root $img.Dir))
  & docker @buildArgs
  if ($LASTEXITCODE -ne 0) { Fail "Building $ref failed (read the red lines above)." }
  Ok "$ref built"
}

# -- 3. Terraform --
Step "Terraform: installing into Kubernetes"
Push-Location (Join-Path $infra 'terraform')
try {
  if (-not (Test-Path '.terraform')) {
    terraform init -input=false
    if ($LASTEXITCODE -ne 0) { Fail "terraform init failed (internet connection?)." }
  }
  $applyArgs = @('apply', '-input=false', "-var=image_tag=$tag")
  if ($Yes) { $applyArgs += '-auto-approve' }
  & terraform @applyArgs
  if ($LASTEXITCODE -ne 0) { Fail "terraform apply failed (read the message above, or send it to Claude)." }

  Step "Ready!"
  Write-Host "    Boutique    : http://shop.localhost"
  Write-Host "    Backoffice  : http://admin.localhost   ->  $(terraform output -raw admin_email) / $(terraform output -raw admin_password)"
  Write-Host "    API         : http://api.localhost/health"
  Write-Host "    Grafana     : http://grafana.localhost  ->  admin / $(terraform output -raw grafana_password)"
  Write-Host ""
  Write-Host "    See the pods: kubectl get pods -A"
} finally {
  Pop-Location
}
