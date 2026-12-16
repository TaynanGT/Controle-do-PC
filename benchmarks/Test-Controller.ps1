#requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$OutputDirectory,
    [string]$Controller = (Join-Path $env:LOCALAPPDATA 'Programs\Controle do PC\controle-pc.exe'),
    [string]$SetupController,
    [string]$ScratchRoot = [IO.Path]::GetTempPath(),
    [int]$Rounds = 40,
    [int]$Warmups = 4,
    [int]$ResourceCalls = 8,
    [int]$ResourceCycles = 2,
    [switch]$NoCharacterMap,
    [switch]$NoCalculator,
    [switch]$NoSevenZip,
    [switch]$Notepad
)
$ErrorActionPreference = 'Stop'
$node = (Get-Command node.exe -ErrorAction Stop).Source
$cfg = & "$PSScriptRoot\Prepare.ps1" @PSBoundParameters -ControlOnly
Write-Output "Local configuration saved to $cfg"
& $node "$PSScriptRoot\control-only.mjs" $cfg
$status = $LASTEXITCODE
if (Test-Path -LiteralPath (Join-Path $OutputDirectory 'events.jsonl')) {
    & $node "$PSScriptRoot\report.mjs" $OutputDirectory
    if ($LASTEXITCODE -ne 0) { throw "Report returned $LASTEXITCODE" }
}
if ($status -ne 0) { throw "Benchmark returned $status" }
