#requires -Version 7.2
# Read-only process counters over stdin/stdout. No desktop or input APIs.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$hostId = (Get-CimInstance Win32_Process -Filter "ProcessId=$PID" -Property ParentProcessId).ParentProcessId
$known = @{ map='charmap'; zip='7zFM'; calc='CalculatorApp'; note='Notepad' }
$groups = @{}
$members = @()
$controllerId = 0
$start = $null
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class BenchmarkCounters {
    [DllImport("kernel32.dll", SetLastError=true)]
    private static extern bool QueryProcessCycleTime(IntPtr handle, out ulong count);
    public static ulong Cycles(IntPtr handle) {
        if (!QueryProcessCycleTime(handle, out ulong value)) {
            throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
        }
        return value;
    }
}
'@
function Get-Targets {
    $list = @{}
    foreach ($key in $known.Keys) {
        $list[$key] = @(Get-Process -Name $known[$key] -ErrorAction SilentlyContinue |
            ForEach-Object { $_.Id })
    }
    $list
}
function Get-ControllerTree([int]$root) {
    $nodes = Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId
    $ids = @($root)
    $front = @($root)
    while ($front.Count) {
        $front = @($nodes | Where-Object {
            $front -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId
        } | ForEach-Object { [int]$_.ProcessId })
        $ids += $front
    }
    $ids | Sort-Object
}
function Get-Snapshot {
    $results = @{}
    foreach ($name in $groups.Keys) {
        $v = @{ cpuTicks=0L; cycles=0L; workingBytes=0L; privateBytes=0L; handles=0; processes=$groups[$name].Count }
        foreach ($item in $groups[$name]) {
            $item.Refresh()
            if ($item.HasExited) { throw 'A monitored process exited' }
            $v.cpuTicks += $item.TotalProcessorTime.Ticks
            $v.cycles += [BenchmarkCounters]::Cycles($item.Handle)
            $v.workingBytes += $item.WorkingSet64
            $v.privateBytes += $item.PrivateMemorySize64
            $v.handles += $item.HandleCount
        }
        $results[$name] = $v
    }
    $results
}
function Set-Members($ids) {
    foreach ($item in $members) { $item.Dispose() }
    $script:members = @()
    $script:groups = @{}
    foreach ($g in $ids.Keys) {
        $script:groups[$g] = @(
            foreach ($procId in $ids[$g]) {
                $proc = [Diagnostics.Process]::GetProcessById([int]$procId)
                # Keep the process handle open so PID reuse cannot change an active sample.
                $null = $proc.Handle
                $script:members += $proc
                $proc
            }
        )
    }
}
function Send-Result($value) {
    [Console]::WriteLine(($value | ConvertTo-Json -Depth 6 -Compress))
}
while ($null -ne ($line = [Console]::ReadLine())) {
    try {
        $request = $line | ConvertFrom-Json -AsHashtable
        switch ($request.op) {
            'apps' { Send-Result @{ok=$true; ids=Get-Targets} }
            'bind' {
                $controllerId = [int]$request.controller
                $tree = @(Get-ControllerTree $controllerId)
                $ids = @{driver=@($hostId); controller=$tree}
                $live = Get-Targets
                foreach ($key in $request.apps.Keys) {
                    $n = [int]$request.apps[$key]
                    if ($live[$key] -notcontains $n) { throw 'Target changed' }
                    $ids[$key] = @($n)
                }
                Set-Members $ids
                $null = Get-Snapshot
                Send-Result @{ok=$true; controllerProcesses=$tree.Count}
            }
            'begin' {
                if (!$groups.Count -or $start) { throw 'Invalid counter state' }
                $start = Get-Snapshot
                $clock = [Diagnostics.Stopwatch]::StartNew()
                Send-Result @{ok=$true}
            }
            'end' {
                if (!$start) { throw 'Missing start counters' }
                $clock.Stop()
                $end = Get-Snapshot
                $values = @{}
                foreach ($g in $groups.Keys) {
                    $a = $start[$g]
                    $b = $end[$g]
                    $values[$g] = [ordered]@{
                        cpuMs=($b.cpuTicks-$a.cpuTicks)/10000.0
                        cycles=($b.cycles-$a.cycles)
                        workingBefore=$a.workingBytes; workingAfter=$b.workingBytes
                        privateBefore=$a.privateBytes; privateAfter=$b.privateBytes
                        handlesBefore=$a.handles; handlesAfter=$b.handles; processes=$b.processes
                    }
                }
                $start = $null
                $changed = [bool](Compare-Object $tree @(Get-ControllerTree $controllerId))
                Send-Result @{ok=$true; elapsedMs=$clock.Elapsed.TotalMilliseconds; groups=$values; treeChanged=$changed}
            }
            default { throw 'Unknown operation' }
        }
    } catch {
        $start = $null
        Send-Result @{ok=$false; code='counter_unavailable'; at=$_.InvocationInfo.ScriptLineNumber}
    }
}
foreach ($item in $members) { $item.Dispose() }
