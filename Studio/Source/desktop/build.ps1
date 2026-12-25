param([Parameter(Mandatory=$true)][string]$Engine,[Parameter(Mandatory=$true)][string]$Destination,[switch]$Harness)
$ErrorActionPreference='Stop'
if([IntPtr]::Size -ne 8){throw 'Requires x64'}
$compiler="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if(!(Test-Path -LiteralPath $compiler)){throw 'Missing Framework64 csc.exe'}
$null=New-Item -Path $Destination -ItemType Directory -Force
$dest=(Resolve-Path -LiteralPath $Destination).Path
Copy-Item -LiteralPath $Engine -Destination "$dest\roomtone-engine.exe"
Get-ChildItem -LiteralPath "$PSScriptRoot\webview2" -File -Filter '*.dll'|Copy-Item -Destination $dest
Copy-Item -LiteralPath "$PSScriptRoot\webview2\LICENSE.txt" -Destination "$dest\WebView2-LICENSE.txt"
$flags=@('/nologo','/optimize+','/codepage:65001','/platform:x64','/target:winexe','/r:System.dll','/r:System.Core.dll','/r:System.Drawing.dll','/r:System.Windows.Forms.dll',
"/r:$dest\Microsoft.Web.WebView2.Core.dll","/r:$dest\Microsoft.Web.WebView2.WinForms.dll")
if($Harness){$flags+='/define:HARNESS';$name='WorkflowHarness'}else{$name='RoomTone'}
$integrity=Join-Path $dest 'components.sha256'
$items=foreach($namePart in 'roomtone-engine.exe','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll'){
  (Get-FileHash -LiteralPath (Join-Path $dest $namePart) -Algorithm SHA256).Hash+'  '+$namePart
}
[IO.File]::WriteAllLines($integrity,[string[]]$items,[Text.Encoding]::ASCII)
$flags+="/resource:$integrity,components.sha256"
Get-ChildItem "$PSScriptRoot/../web" -File | ForEach-Object { $flags+="/resource:$($_.FullName),web.$($_.Name)" }
& $compiler @flags "/win32icon:$PSScriptRoot\RT.ico" "/out:$dest\$name.exe" "$PSScriptRoot\RoomTone.cs" "$PSScriptRoot\StudioHost.cs"
if ($LASTEXITCODE) {throw "Build $name failed"}
if(!$Harness){Copy-Item -LiteralPath "$dest\$name.exe" -Destination "$dest\RoomTone-Browser.exe"}
Get-FileHash -LiteralPath "$dest\$name.exe"




