# ValetFlow customer app: start the app for your phone (Expo Go).
# - Uses your PERSONAL Expo token so the laptop and Expo Go are the same user
# - Rejects the organization "robot" token automatically
# - Remembers the token, so next time you just run this file again
$ErrorActionPreference = "Continue"
Set-Location $PSScriptRoot

function Get-ExpoUser([string]$token) {
    $env:EXPO_TOKEN = $token
    return ((npx expo whoami 2>&1) | Out-String).Trim()
}

function Test-Personal([string]$who) {
    return $who -and ($who -notmatch "robot") -and ($who -notmatch "Not logged in") -and ($who -notmatch "rror")
}

$token = [Environment]::GetEnvironmentVariable("EXPO_TOKEN", "User")
$who = ""
if ($token) {
    Write-Host "Checking saved Expo token..." -ForegroundColor Gray
    $who = Get-ExpoUser $token
}

while (-not (Test-Personal $who)) {
    if ($who) {
        Write-Host ""
        Write-Host "That token signs in as: $who" -ForegroundColor Yellow
        Write-Host "It must be your PERSONAL token (emile123-cell), not the organization's." -ForegroundColor Yellow
    }
    Write-Host ""
    Write-Host "1. Open: https://expo.dev/accounts/emile123-cell/settings/access-tokens" -ForegroundColor Cyan
    Write-Host "2. Create token -> copy it" -ForegroundColor Cyan
    Write-Host "3. Paste it here (it stays hidden) and press Enter:" -ForegroundColor Cyan
    $secure = Read-Host -AsSecureString
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    $token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    $token = $token.Trim().Trim('"')
    Write-Host "Checking..." -ForegroundColor Gray
    $who = Get-ExpoUser $token
}

[Environment]::SetEnvironmentVariable("EXPO_TOKEN", $token, "User")
Write-Host ""
Write-Host "Signed in to Expo as: $who  (saved for next time)" -ForegroundColor Green
Write-Host "Scan the QR code below with your iPhone Camera -> Open in Expo Go." -ForegroundColor Green
Write-Host ""
npx expo start
