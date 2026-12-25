param([string]$Channel='chrome',[switch]$Desktop)
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
$tag=Get-Date -Format 'yyyyMMdd-HHmmss-fff'
Push-Location "$root/Studio"
try{
  node Test/run.cjs $Channel
  if($LASTEXITCODE){throw 'Studio v1 projects failed'}
  node Test/studio.cjs $Channel "browser-$tag"
  if($LASTEXITCODE){throw 'Studio v2 workflows failed'}
  if($Desktop){
    $name="webview-$tag"
    $dir=(New-Item -ItemType Directory -Path "Validation/Shapes1051/evidence/$name").FullName
    Copy-Item 'Validation/Shapes1051/tools/desktop-test.js' $dir
    & ./Source/desktop/build.ps1 -Engine ./Engine/roomtone-engine.exe -Destination ./Harness -Harness
    $p=Start-Process -FilePath ./Harness/WorkflowHarness.exe -ArgumentList ('"'+$dir+'"') -WindowStyle Hidden -PassThru
    if(!$p.WaitForExit(100000)){$p.Kill();throw 'WebView2 timeout'}
    $result=Get-Content "$dir/desktop.json" -Raw -Encoding UTF8|ConvertFrom-Json
    if($result.error -or $result.failures.Count -or $result.frames.Count -ne 6){throw 'WebView2 harness failed'}
    & ./Test/production.ps1 -Name "desktop-$tag" -Desktop $name -Dir ../build/Windows
    & ./Test/production.ps1 -Name "host-$tag" -Desktop $name -Dir ../build/Windows -Ui
  }
}finally{Pop-Location}
