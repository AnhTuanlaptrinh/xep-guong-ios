param(
  [Parameter(Mandatory = $false)]
  [string]$RepoUrl = ""
)

$ErrorActionPreference = "Stop"

Write-Host "=== Đẩy mã nguồn Xếp Gương lên GitHub để tự động xuất Xep-Guong-v1.0.ipa ===" -ForegroundColor Cyan

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  Write-Error "Không tìm thấy lệnh git. Vui lòng cài Git for Windows trước."
  exit 1
}

if (-not (Test-Path ".git")) {
  Write-Error "Thư mục hiện tại chưa được khởi tạo Git."
  exit 1
}

if ([string]::IsNullOrWhiteSpace($RepoUrl)) {
  $existingRemote = ""
  try {
    $existingRemote = (git remote get-url origin 2>$null)
  } catch {
    $existingRemote = ""
  }

  if (-not [string]::IsNullOrWhiteSpace($existingRemote)) {
    $RepoUrl = $existingRemote.Trim()
    Write-Host "Sử dụng remote origin hiện có: $RepoUrl" -ForegroundColor Green
  } else {
    $RepoUrl = Read-Host "Dán link kho GitHub của bạn (ví dụ https://github.com/tenban/xep-guong.git)"
  }
}

$RepoUrl = $RepoUrl.Trim()
if ([string]::IsNullOrWhiteSpace($RepoUrl)) {
  Write-Error "Bạn chưa nhập URL kho GitHub."
  exit 1
}

$hasOrigin = $false
try {
  $null = git remote get-url origin 2>$null
  if ($LASTEXITCODE -eq 0) { $hasOrigin = $true }
} catch {
  $hasOrigin = $false
}

if ($hasOrigin) {
  git remote set-url origin $RepoUrl
} else {
  git remote add origin $RepoUrl
}
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$pending = git status --porcelain
if (-not [string]::IsNullOrWhiteSpace($pending)) {
  Write-Host "Phát hiện thay đổi chưa commit — đang tạo commit mới..." -ForegroundColor Yellow
  git add .
  git commit -m "chore: update Xep Guong iOS release"
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

git branch -M main
Write-Host "Đang đẩy nhánh main lên GitHub..." -ForegroundColor Cyan
git push -u origin main
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$webUrl = $RepoUrl -replace '\.git$', ''
if ($webUrl -match '^git@github\.com:(.+)$') {
  $webUrl = "https://github.com/$($Matches[1])"
}

Write-Host ""
Write-Host "Đẩy thành công! GitHub Actions macOS đang tự động biên dịch file Xep-Guong-v1.0.ipa (mất khoảng 3-5 phút)." -ForegroundColor Green
Write-Host "1. Theo dõi tiến trình build tại: $webUrl/actions" -ForegroundColor White
Write-Host "2. Khi chạy xong, tải thẳng file Xep-Guong-v1.0.ipa tại: $webUrl/releases" -ForegroundColor White
