$ErrorActionPreference="Stop"
Set-Location $PSScriptRoot
$kit='C:/Program Files (x86)/Windows Kits/10'
$sdk="$env:USERPROFILE\.nuget\packages"
$foundation="$sdk/microsoft.windowsappsdk.foundation/2.3.12"
$metadata=@("$sdk/microsoft.windowsappsdk.winui/2.3.9/metadata","$sdk/microsoft.windowsappsdk.interactiveexperiences/2.1.9/metadata/10.0.18362.0","$foundation/metadata","$sdk/microsoft.web.webview2/1.0.3719.77/lib/Microsoft.Web.WebView2.Core.winmd")
& "$kit/bin/10.0.26100.0/x64/cppwinrt.exe" -input sdk -input $metadata -output generated
if($LASTEXITCODE){exit $LASTEXITCODE}
$dest=New-Item -ItemType Directory -Force ../pcl-glass-launcher/release/WinUI3
$vs="C:\Program Files\Microsoft Visual Studio\18\Community"
$cmd='call "'+$vs+'\VC\Auxiliary\Build\vcvars64.bat" && cl /nologo /std:c++20 /EHsc /utf-8 /MT /I generated /I "'+$foundation+'/include" app.cpp core.c /link /SUBSYSTEM:WINDOWS /MANIFEST:EMBED /MANIFESTINPUT:app.manifest windowsapp.lib shell32.lib user32.lib "'+$foundation+'/lib/native/x64/Microsoft.WindowsAppRuntime.Bootstrap.lib" /OUT:"'+$dest.FullName+'\LeoLauncher-WinUI3-Glass-Stable.exe"'
& cmd /d /c $cmd
if($LASTEXITCODE){exit $LASTEXITCODE}
$bootstrap="$foundation/runtimes/win-x64/native/Microsoft.WindowsAppRuntime.Bootstrap.dll"
$installed=Join-Path $dest.FullName "Microsoft.WindowsAppRuntime.Bootstrap.dll"
if (!(Test-Path -LiteralPath $installed) -or (Get-FileHash $bootstrap).Hash -ne (Get-FileHash $installed).Hash) { Copy-Item $bootstrap $dest }










