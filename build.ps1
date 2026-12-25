param([switch]$Test,[switch]$EngineOnly)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
if([IntPtr]::Size -ne 8){throw 'Use a 64-bit PowerShell'}
$target=Join-Path $PSScriptRoot 'build/cargo'
$exe=Join-Path $target 'release/roomtone-engine.exe'
# Replace machine-specific vendor locations embedded in Rust panic diagnostics.
$oldFlags=$env:CARGO_ENCODED_RUSTFLAGS
$unit=[char]31
$extend=if($oldFlags){$oldFlags+$unit}elseif($env:RUSTFLAGS){(($env:RUSTFLAGS -split '\s+') -join $unit)+$unit}else{''}
Push-Location (Join-Path $PSScriptRoot 'Engine/Source')
try{
  $env:CARGO_ENCODED_RUSTFLAGS=$extend+"--remap-path-prefix=$PSScriptRoot=roomtone"
  cargo build --release --frozen --target-dir $target
  if($LASTEXITCODE -ne 0){throw 'Engine build failed'}
  if($Test){
    cargo test --release --all-targets --frozen --target-dir $target
    if($LASTEXITCODE -ne 0){throw 'CPU tests failed'}
  }
}finally{$env:CARGO_ENCODED_RUSTFLAGS=$oldFlags;Pop-Location}
if($EngineOnly){Get-FileHash -LiteralPath $exe;return}
$dir=Join-Path $PSScriptRoot 'Studio/Engine'
$dist=Join-Path $PSScriptRoot 'build/Windows'
$null=New-Item -ItemType Directory -Force -Path $dir
Copy-Item -LiteralPath $exe -Destination $dir -Force
[IO.File]::WriteAllText((Join-Path $dir 'engine.sha256'),(Get-FileHash $exe).Hash.ToLowerInvariant(),[Text.Encoding]::ASCII)
& "$PSScriptRoot/Studio/Source/desktop/build.ps1" -Engine $exe -Destination $dist
foreach($name in 'LICENSE','NOTICE.txt','THIRD_PARTY.md'){
  Copy-Item -LiteralPath "$PSScriptRoot/$name" -Destination $dist -Force
}
$sysroot=rustc --print sysroot
$library=Join-Path $sysroot 'share/doc/rust/COPYRIGHT-library.html'
if(Test-Path -LiteralPath $library){Copy-Item -LiteralPath $library -Destination $dist -Force}
foreach($name in 'RoomTone','RoomTone-Browser'){
  $p=Start-Process -FilePath "$dist/$name.exe" -WindowStyle Hidden -ArgumentList '--check-files' -Wait -PassThru
  if($p.ExitCode -ne 0){throw "$name component check failed"}
}
Write-Output "Launch $dist/RoomTone.exe or $dist/RoomTone-Browser.exe"
