#requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$OutputDirectory,
    [string]$Controller = (Join-Path $env:LOCALAPPDATA 'Programs\Controle do PC\controle-pc.exe'),
    [string]$SetupController,
    [string]$ScratchRoot = [IO.Path]::GetTempPath(),
    [string]$PluginVersion,
    [ValidateRange(2,5000)][int]$Rounds = 40,
    [ValidateRange(0,50)][int]$Warmups = 4,
    [ValidateRange(0,50)][int]$EditPairs = 0,
    [ValidateRange(0,8)][int]$ResourceCalls = 8,
    [ValidateRange(1,100)][int]$ResourceCycles = 2,
    [ValidateRange(2,60)][int]$TimeoutSeconds = 12,
    [switch]$NoCharacterMap,
    [switch]$NoCalculator,
    [switch]$NoSevenZip,
    [switch]$Notepad,
    [switch]$ControlOnly
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if (!$IsWindows -or [Environment]::OSVersion.Version.Build -lt 22000 -or ![Environment]::Is64BitProcess) {
    throw 'Use a 64-bit PowerShell 7 session on Windows 11.'
}
if (!$ControlOnly -and (($Rounds % 2) -or ($EditPairs % 2))) { throw 'Use even counts for AB/BA pairs.' }
if ($ControlOnly -and $EditPairs) { throw 'The guided edits require both clients.' }
if ($NoCharacterMap -and $EditPairs) { throw 'Edit pairs require Character Map.' }
$exe = (Resolve-Path -LiteralPath $Controller).ProviderPath
$hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $exe).Hash.ToLowerInvariant()
if ($hash -ne 'e4e90ec6d7ab50a82000fa15c472b663fb2905075a7e5b08c10e4cc55ce24bcc') {
    throw 'Expected the 5.7.1 runtime from the release installer. Do not point this at the installer or a local build.'
}
if (!$SetupController) { $SetupController = $exe }
$launcher = (Resolve-Path -LiteralPath $SetupController).ProviderPath
if (!$ControlOnly) {
    $plugins = Join-Path $HOME '.codex\plugins\cache\openai-bundled\computer-use'
    if (!$PluginVersion -and (Test-Path -LiteralPath $plugins)) {
        $versions = @(Get-ChildItem -LiteralPath $plugins -Directory | Where-Object {
            Test-Path -LiteralPath (Join-Path $_.FullName 'skills\computer-use\SKILL.md')
        })
        if ($versions.Count -eq 1) { $PluginVersion = $versions[0].Name }
    }
    if ($PluginVersion -notmatch '^\d+\.\d+\.\d+([.-]\w+)*$') {
        throw 'Supply the version of the Windows Computer Use plugin active in Codex with -PluginVersion.'
    }
}
$root = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDirectory)
if (Test-Path -LiteralPath $root) { throw 'Choose a new output directory. Existing runs are never overwritten.' }
$token = 'PC571-' + [guid]::NewGuid().ToString('N').Substring(0,12)
$scratch = Join-Path ([IO.Path]::GetFullPath($ScratchRoot)) $token
New-Item -ItemType Directory -Path $root,$scratch | Out-Null
$map = Join-Path $env:SystemRoot 'System32\charmap.exe'
$fm = Join-Path $env:ProgramFiles '7-Zip\7zFM.exe'
$targets = [ordered]@{}
$skipped = [ordered]@{}
$apps = [ordered]@{}
if (!$NoCharacterMap -and (Test-Path -LiteralPath $map -PathType Leaf)) {
    $targets.map = $map
    $apps.map = [Diagnostics.FileVersionInfo]::GetVersionInfo($map).FileVersion
} else { $skipped.map = if ($NoCharacterMap) {'disabled'} else {'Character Map unavailable'} }
if (!$NoSevenZip -and (Test-Path -LiteralPath $fm -PathType Leaf)) {
    $folder = Join-Path $scratch "$token-folder"
    New-Item -ItemType Directory -Path $folder | Out-Null
    $names = @('01-alpha.txt','02-ação.txt','03-東京.txt','04-alpha.txt','05-alpha 2.txt')
    foreach ($item in $names) {
        [IO.File]::WriteAllText((Join-Path $folder "$token-$item"), 'Sample')
    }
    # Only the file manager gets the directory argument. No shell command is stored.
    $targets.zip = Join-Path $scratch "$token.lnk"
    $link = (New-Object -ComObject WScript.Shell).CreateShortcut($targets.zip)
    $link.TargetPath = $fm
    $link.Arguments = '"' + $folder + '"'
    $link.Save()
    $apps.zip = [Diagnostics.FileVersionInfo]::GetVersionInfo($fm).FileVersion
} else { $skipped.zip = if ($NoSevenZip) {'disabled'} else {'7-Zip not installed in Program Files'} }
if (!$NoCalculator) {
    $targets.calc = 'calculator:'
    $apps.calc = (Get-AppxPackage -Name Microsoft.WindowsCalculator | Select-Object -First 1 -ExpandProperty Version)
    if (!$apps.calc) { $targets.Remove('calc'); $skipped.calc = 'Calculator not installed' }
} else { $skipped.calc = 'disabled' }
if ($Notepad) {
    $apps.note = (Get-AppxPackage -Name Microsoft.WindowsNotepad | Select-Object -First 1 -ExpandProperty Version)
    if (!$apps.note) { throw 'Install Windows Notepad or omit -Notepad.' }
    $doc = Join-Path $scratch "$token-note.txt"
    [IO.File]::WriteAllText($doc, "$token | Windows 11 | Ação, café, 東京 | 0042")
    $targets.note = Join-Path $scratch "$token-note.lnk"
    $link = (New-Object -ComObject WScript.Shell).CreateShortcut($targets.note)
    $link.TargetPath = Join-Path $env:SystemRoot 'System32\notepad.exe'
    $link.Arguments = '"' + $doc + '"'
    $link.Save()
} else { $skipped.note = 'opt-in only, use an empty Notepad profile' }
if (!$targets.Count) { throw 'No installed apps were selected.' }
$cpu = Get-CimInstance Win32_Processor -Property Name | Select-Object -First 1
$machine = Get-CimInstance Win32_ComputerSystem -Property TotalPhysicalMemory,NumberOfLogicalProcessors
$os = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
$code = [ordered]@{}
Get-ChildItem -LiteralPath $PSScriptRoot -File | Where-Object Extension -In '.ps1','.mjs' | Sort-Object Name | ForEach-Object {
    $code[$_.Name] = (Get-FileHash -Algorithm SHA256 -LiteralPath $_.FullName).Hash.ToLowerInvariant()
}
$metadata = [ordered]@{
    schema=1; id=$token; prepared=[datetime]::UtcNow.ToString('o')
    os="Windows $($os.DisplayVersion) $($os.CurrentBuild).$($os.UBR)"
    cpu=$cpu.Name.Trim(); threads=$machine.NumberOfLogicalProcessors; ramBytes=$machine.TotalPhysicalMemory
    locale=[cultureinfo]::CurrentUICulture.Name; powershell=$PSVersionTable.PSVersion.ToString()
    pcVersion='5.7.1'; pcSha256=$hash; setupSha256=(Get-FileHash -LiteralPath $launcher).Hash.ToLowerInvariant()
    plugin=if ($ControlOnly) {$null} else {$PluginVersion}
    apps=$apps; skipped=$skipped; rounds=$Rounds; warmups=$Warmups; editPairs=$EditPairs
    resourceCalls=$ResourceCalls; resourceCycles=$ResourceCycles; timeoutMs=$TimeoutSeconds*1000; code=$code
}
$cfg = [ordered]@{
    exe=$exe; launcher=$launcher; targets=$targets; directory=$root
    pwsh=Join-Path $PSHOME 'pwsh.exe'; manifest=$metadata
}
$local = Join-Path $scratch 'run.local.json'
$cfg | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $local -Encoding utf8NoBOM
$metadata | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $root 'manifest.json') -Encoding utf8NoBOM
Write-Output $local
