# Build CiXia APK without Gradle: aapt2 -> javac -> d8 -> zip -> zipalign -> apksigner
# 用法（在仓库任意位置执行均可）：
#   powershell -ExecutionPolicy Bypass -File android\build.ps1
# 依赖：JDK 21、Android SDK（build-tools;36.0.0 + platforms;android-34）
#   可用参数或环境变量指定：-Sdk/-Jdk、ANDROID_SDK_ROOT / JAVA_HOME
param(
  [string]$Sdk = '',
  [string]$Jdk = ''
)
$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot          # android/.. = 仓库根目录
$Proj = Join-Path $Root 'android'
if (-not $Sdk) { $Sdk = $env:ANDROID_SDK_ROOT; if (-not $Sdk) { $Sdk = $env:ANDROID_HOME } }
if (-not $Sdk) { $Sdk = 'E:\DevTools\android-sdk' }   # 本机默认位置，别人构建请设 ANDROID_SDK_ROOT
if (-not $Jdk) { $Jdk = $env:JAVA_HOME }
if (-not $Jdk) { $Jdk = 'E:\DevTools\jdk21' }
$Bt   = Join-Path $Sdk 'build-tools\36.0.0'
$Plat = Join-Path $Sdk 'platforms\android-34\android.jar'
$Out  = Join-Path $Proj 'build'
$Dist = Join-Path $Root 'dist'

if (-not (Test-Path (Join-Path $Bt 'aapt2.exe'))) { throw "找不到 aapt2：$Bt（请安装 build-tools;36.0.0，或用 -Sdk 指定 SDK）" }
if (-not (Test-Path (Join-Path $Jdk 'bin\javac.exe'))) { throw "找不到 javac：$Jdk（请安装 JDK 21，或用 -Jdk 指定）" }
if (-not (Test-Path $Plat)) { throw "找不到 android.jar：$Plat（请安装 platforms;android-34）" }

$env:JAVA_HOME = $Jdk
$env:Path = "$Jdk\bin;$Sdk\platform-tools;$env:Path"

Write-Host '[1/7] clean'
if (Test-Path $Out) { Remove-Item $Out -Recurse -Force }
New-Item -ItemType Directory -Force -Path (Join-Path $Out 'gen') | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $Out 'classes') | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $Out 'dex') | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $Out 'assets\www') | Out-Null

Write-Host '[2/7] copy web assets'
Copy-Item (Join-Path $Root 'public\index.html') (Join-Path $Out 'assets\www') -Force
Copy-Item (Join-Path $Root 'public\css') (Join-Path $Out 'assets\www\css') -Recurse -Force
Copy-Item (Join-Path $Root 'public\js') (Join-Path $Out 'assets\www\js') -Recurse -Force

Write-Host '[3/7] aapt2 compile + link'
& (Join-Path $Bt 'aapt2.exe') compile --dir (Join-Path $Proj 'res') -o (Join-Path $Out 'res.zip')
if ($LASTEXITCODE -ne 0) { throw 'aapt2 compile failed' }
& (Join-Path $Bt 'aapt2.exe') link -o (Join-Path $Out 'base.apk') -I $Plat --manifest (Join-Path $Proj 'AndroidManifest.xml') -R (Join-Path $Out 'res.zip') --java (Join-Path $Out 'gen') --auto-add-overlay
if ($LASTEXITCODE -ne 0) { throw 'aapt2 link failed' }

Write-Host '[4/7] javac'
$srcs = @(Get-ChildItem (Join-Path $Proj 'src') -Recurse -Filter *.java | ForEach-Object { $_.FullName })
$rsrc = @(Get-ChildItem (Join-Path $Out 'gen') -Recurse -Filter *.java | ForEach-Object { $_.FullName })
& (Join-Path $Jdk 'bin\javac.exe') -encoding UTF-8 -source 8 -target 8 -bootclasspath $Plat -Xlint:-options -d (Join-Path $Out 'classes') ($srcs + $rsrc)
if ($LASTEXITCODE -ne 0) { throw 'javac failed' }

Write-Host '[5/7] d8'
$cls = @(Get-ChildItem (Join-Path $Out 'classes') -Recurse -Filter *.class | ForEach-Object { $_.FullName })
& (Join-Path $Bt 'd8.bat') --lib $Plat --min-api 24 --output (Join-Path $Out 'dex') $cls
if ($LASTEXITCODE -ne 0) { throw 'd8 failed' }

Write-Host '[6/7] pack apk'
Copy-Item (Join-Path $Out 'base.apk') (Join-Path $Out 'app.unsigned.apk') -Force
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open((Join-Path $Out 'app.unsigned.apk'), 'Update')
$assetsRoot = (Join-Path $Out 'assets')
foreach ($f in Get-ChildItem $assetsRoot -Recurse -File) {
    $rel = $f.FullName.Substring($assetsRoot.Length + 1).Replace('\', '/')
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f.FullName, 'assets/' + $rel, 'Optimal') | Out-Null
}
[System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $Out 'dex\classes.dex'), 'classes.dex', 'Optimal') | Out-Null
$zip.Dispose()

Write-Host '[7/7] align + sign'
& (Join-Path $Bt 'zipalign.exe') -f 4 (Join-Path $Out 'app.unsigned.apk') (Join-Path $Out 'app.aligned.apk')
if ($LASTEXITCODE -ne 0) { throw 'zipalign failed' }

$ks = Join-Path $Proj 'cihexia.keystore'
if (-not $env:CIXIA_KS_PASS) {
    $localPass = 'D:\Codex\secrets\Cixia\signing.dpapi'
    if (-not (Test-Path -LiteralPath $localPass)) { throw 'Set CIXIA_KS_PASS before signing.' }
    $securePass = Get-Content -LiteralPath $localPass | ConvertTo-SecureString
    $env:CIXIA_KS_PASS = [Net.NetworkCredential]::new('', $securePass).Password
}
$ksAlias = if ($env:CIXIA_KS_ALIAS) { $env:CIXIA_KS_ALIAS } else { 'cihexia' }
if (-not (Test-Path $ks)) {
    & (Join-Path $Jdk 'bin\keytool.exe') -genkeypair -keystore $ks -alias $ksAlias -keyalg RSA -keysize 2048 -validity 10000 -storepass:env CIXIA_KS_PASS -keypass:env CIXIA_KS_PASS -dname 'CN=CiXia,OU=Personal,O=CiXia,L=Local,ST=Local,C=CN'
    if ($LASTEXITCODE -ne 0) { throw 'keytool failed' }
    Write-Host '说明：已生成新的签名密钥（android\cihexia.keystore）。请备份它，别提交到仓库；丢了就无法覆盖升级已安装的 App。'
}

New-Item -ItemType Directory -Force -Path $Dist | Out-Null
$apkName = 'CiXia-0.1.1.apk'
$mf = [xml](Get-Content (Join-Path $Proj 'AndroidManifest.xml') -Raw)
$ver = $mf.manifest.GetAttribute('android:versionName')
if ($ver) { $apkName = 'CiXia-' + $ver + '.apk' }
$apk = Join-Path $Dist $apkName
if (Test-Path $apk) { Remove-Item $apk -Force }
& (Join-Path $Bt 'apksigner.bat') sign --ks $ks --ks-pass env:CIXIA_KS_PASS --key-pass env:CIXIA_KS_PASS --out $apk (Join-Path $Out 'app.aligned.apk')
if ($LASTEXITCODE -ne 0) { throw 'apksigner failed' }

& (Join-Path $Bt 'apksigner.bat') verify --verbose $apk
Write-Host ('APK: ' + $apk + '  ' + [math]::Round((Get-Item $apk).Length / 1MB, 2) + ' MB')
