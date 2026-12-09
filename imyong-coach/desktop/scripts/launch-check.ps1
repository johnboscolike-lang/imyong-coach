# 설치본 실행 점검 (Windows): NSIS 설치 파일 조용히 설치(/S) → 임시 사용자 폴더로 실행 → 내장 서버가 200 + 앱 제목으로 답하는지
#  → 창 화면 사진 → 앱 끄기 → 조용히 제거. 하나라도 실패하면 오류로 끝남(CI 작업 실패).
# 사용: pwsh launch-check.ps1 -Installer <...-win-x64.exe> [-Out <결과 폴더>]
param(
  [Parameter(Mandatory = $true)][string]$Installer,
  [string]$Out = "launch-check"
)
$ErrorActionPreference = "Stop"
$Title = "임용 2차 AI 코치"
$Out = (New-Item -ItemType Directory -Force -Path $Out).FullName
$UserData = Join-Path ([IO.Path]::GetTempPath()) ("imyong-launch-" + [guid]::NewGuid())
$app = $null

function Get-Entry {
  # 사용자별 설치(기본)는 HKCU, 모든 사용자 설치는 HKLM
  Get-ItemProperty "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*", "HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*" -ErrorAction SilentlyContinue |
    Where-Object { $_.DisplayName -like "Imyong Coach*" } | Select-Object -First 1
}
function Stop-App {
  if ($app -and -not $app.HasExited) { taskkill /PID $app.Id /T /F | Out-Null }
  # 내장 서버는 같은 실행 파일(ELECTRON_RUN_AS_NODE)로 뜨므로 이름으로 한 번 더 정리
  Get-Process -Name "Imyong Coach" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
}

try {
  Write-Host "· 조용히 설치: $Installer"
  $p = Start-Process -FilePath (Resolve-Path $Installer) -ArgumentList "/S" -Wait -PassThru
  if ($p.ExitCode -ne 0) { throw "설치 프로그램 종료 코드 $($p.ExitCode)" }
  $entry = Get-Entry
  if (-not $entry) { throw "제거 목록(Uninstall 레지스트리)에 앱이 등록되지 않았어요" }
  $entry | Format-List DisplayName, DisplayVersion, InstallLocation, UninstallString, DisplayIcon | Out-String | Write-Host
  # UninstallString 예: "C:\...\Uninstall Imyong Coach.exe" /currentuser — 제거 프로그램은 설치 폴더 안에 있음
  $uninstall = if ($entry.UninstallString -match '^"([^"]+)"') { $Matches[1] } else { $entry.UninstallString }
  # electron-builder NSIS는 InstallLocation을 비워 둘 때가 있어, 제거 프로그램 폴더 → InstallLocation → %LOCALAPPDATA%\Programs 순서로 찾음
  $candidates = @(@((Split-Path $uninstall -Parent), $entry.InstallLocation) | Where-Object { $_ } | ForEach-Object { Join-Path $_ "Imyong Coach.exe" })
  $candidates += @(Get-ChildItem (Join-Path $env:LOCALAPPDATA "Programs") -Recurse -Filter "Imyong Coach.exe" -ErrorAction SilentlyContinue | ForEach-Object FullName)
  Write-Host "· 실행 파일 후보: $($candidates -join ' | ')"
  $exe = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $exe) { throw "설치된 실행 파일(Imyong Coach.exe)을 찾지 못했어요" }
  Write-Host "✓ 설치됨: $exe ($($entry.DisplayName) $($entry.DisplayVersion))"

  Write-Host "· 실행 (사용자 폴더 $UserData)"
  $app = Start-Process -FilePath $exe -ArgumentList "--user-data-dir=`"$UserData`"" -PassThru
  $log = Join-Path $UserData "server.log"
  $port = $null
  $ok = $false
  # 포트는 앱이 3210~3214 중 빈 곳을 고르고, 내장 서버 기록(server.log)에 적힘
  for ($i = 0; $i -lt 120 -and -not $ok; $i++) {
    Start-Sleep -Seconds 1
    if ($app.HasExited) { throw "앱이 바로 꺼졌어요 (종료 코드 $($app.ExitCode))" }
    if (-not $port -and (Test-Path $log)) {
      $m = Select-String -Path $log -Pattern "127\.0\.0\.1:(\d+)" | Select-Object -First 1
      if ($m) { $port = $m.Matches[0].Groups[1].Value }
    }
    if (-not $port) { continue }
    try {
      $res = Invoke-WebRequest -Uri "http://127.0.0.1:$port/" -UseBasicParsing -TimeoutSec 3
      $ok = $res.StatusCode -eq 200 -and $res.Content.Contains("<title>$Title</title>")
      if ($ok) { [IO.File]::WriteAllText((Join-Path $Out "page.html"), $res.Content) }
    } catch { }
  }
  if (-not $ok) { throw "120초 안에 http://127.0.0.1:$port/ 가 200 + '$Title'로 답하지 않았어요" }
  Write-Host "✓ http://127.0.0.1:$port/ → 200, <title>$Title</title>"

  # 화면 사진(선택): 실패해도 점검은 계속
  try {
    Start-Sleep -Seconds 5
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
    [System.Drawing.Graphics]::FromImage($bmp).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
    $bmp.Save((Join-Path $Out "window.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Host "· 화면 사진: window.png"
  } catch { Write-Host "· 화면 사진은 건너뜀: $_" }

  Stop-App
  Start-Sleep -Seconds 2
  if (Get-Process -Name "Imyong Coach" -ErrorAction SilentlyContinue) { throw "앱이 종료되지 않았어요" }
  Write-Host "✓ 앱 종료"

  # 제거 프로그램은 자기를 임시 폴더로 복사해 다시 실행하므로 -Wait 뒤에도 파일이 사라질 때까지 기다림
  $u = Start-Process -FilePath $uninstall -ArgumentList "/S" -Wait -PassThru
  if ($u.ExitCode -ne 0) { throw "제거 프로그램 종료 코드 $($u.ExitCode)" }
  for ($i = 0; $i -lt 60 -and ((Test-Path $exe) -or (Get-Entry)); $i++) { Start-Sleep -Seconds 1 }
  if (Test-Path $exe) { throw "제거 후에도 실행 파일이 남았어요: $exe" }
  if (Get-Entry) { throw "제거 후에도 제거 목록에 남았어요" }
  Write-Host "✓ 제거됨"
  Write-Host "✓ 실행 점검 통과"
} finally {
  Stop-App
  if (Test-Path $UserData) {
    Copy-Item (Join-Path $UserData "server.log") $Out -ErrorAction SilentlyContinue
    Remove-Item -Recurse -Force $UserData -ErrorAction SilentlyContinue
  }
}
