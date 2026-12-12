$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$Processes = @(
  @{ Name = "TalentFlow API"; Arguments = "npm.cmd run dev:api" },
  @{ Name = "TalentFlow web"; Arguments = "npm.cmd run dev:web" },
  @{ Name = "TalentFlow worker"; Arguments = "npm.cmd run worker -w @talentflow/api" }
)
foreach ($ProcessSpec in $Processes) {
  $Process = Start-Process -FilePath "cmd.exe" -ArgumentList @("/c", $ProcessSpec.Arguments) -WorkingDirectory $Root -PassThru -WindowStyle Hidden
  Write-Host "$($ProcessSpec.Name) started (PID $($Process.Id)). Configure the API environment before launch."
}
