param([string]$Name='Production',[string]$Desktop='DesktopFinal01',[string]$Dir='Windows',[string]$Subset='',[switch]$Ui)
$ErrorActionPreference='Stop'
foreach($app in 'RoomTone','RoomTone-Browser'){
  $p=Start-Process -FilePath "$Dir/$app.exe" -WindowStyle Hidden -ArgumentList '--check-files' -Wait -PassThru
  if($p.ExitCode){throw "$app components failed"}
}
$used=[Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port
$port=19105..19124 | Where-Object {$_ -notin $used} | Select-Object -First 1
if(!$port){throw 'No local port'}
$p=Start-Process -FilePath "$Dir/RoomTone-Browser.exe" -WindowStyle Hidden -ArgumentList '--no-open' -PassThru
try {
 $env:STUDIO_URL="http://127.0.0.1:$port/"
 $env:DESKTOP_RESULT=$Desktop
 $ok=$false
 for($k=0;$k -lt 50;$k++){
   Start-Sleep -Milliseconds 200
   if($p.HasExited){throw 'Host exited'}
   try{
    $response=Invoke-WebRequest ($env:STUDIO_URL+'studio/runtime') -Headers @{'X-RoomTone-Sample'='1'} -UseBasicParsing -TimeoutSec 2
    $body=$response.Content|ConvertFrom-Json
    if($body.engine.workingSet -gt 0 -and $body.host.threads -gt 0){$ok=$true;break}
   }catch{}
 }
 if(!$ok){throw 'Missing desktop process counters'}
 $response.Content
 if($Ui){node Test/studio.cjs msedge $Name}
 elseif($Subset){node Validation/Shapes1051/tools/suite.cjs $Name $Subset}
 else{node Validation/Shapes1051/tools/suite.cjs $Name}
 if($LASTEXITCODE){throw "Studio tests failed, see $Name"}
}finally{
 if(!$p.HasExited){$null=$p.CloseMainWindow();if(!$p.WaitForExit(3000)){$p.Kill()}}
}
