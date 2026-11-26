param([ValidateRange(1024,65535)][int]$Port = 8080)
$ErrorActionPreference = 'Stop'
$edgeCandidates = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe")
$edgePath = $edgeCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $edgePath) { throw 'Microsoft Edge was not found. Install/configure the approved kiosk browser first.' }
$kioskUrl = "http://127.0.0.1:$Port"
$ready = $false
for ($attempt = 0; $attempt -lt 12; $attempt++) {
    try { $response = Invoke-WebRequest -Uri $kioskUrl -UseBasicParsing -TimeoutSec 3; $ready = $response.StatusCode -eq 200 } catch { $ready = $false }
    if ($ready) { break }
    Start-Sleep -Seconds 5
}
if (-not $ready) { throw 'Local kiosk host is unavailable. Inspect the hosting service; no machine state was reset.' }
# A visible window is intentional: this launches the physical machine's fullscreen interface.
Start-Process -FilePath $edgePath -ArgumentList @('--kiosk', $kioskUrl, '--edge-kiosk-type=fullscreen', '--no-first-run')
