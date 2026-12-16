# Alternating window reads

Use Windows 11 x64, PowerShell 7.2 or later, Node.js 22 or later, the [5.7.7 installer](https://github.com/TaynanGT/Controle-do-PC/releases/tag/v5.7.7) and 7-Zip File Manager. Close Character Map and 7-Zip first. Keep both windows visible during the test. Run commands from this directory with a fresh output path.

I used Windows build 26300.10253, a Ryzen 9 9950X3D, Brazilian Portuguese, 7-Zip 26.06 and Windows Computer Use plugin 26.1212.32238. The suite creates five files, writes synthetic text in Character Map and closes its own windows. Keep run.local.json private. The [general suite](../) explains the app checks and resource counters.

## Check the published data

Extract Benchmarks-5.7.7.zip into recorded and run these commands.

    node --test suite.test.mjs
    node report.mjs ./recorded ./recalculated

Each of the four tasks has 40 measured pairs and five checks per read. Window enumeration after closing 7-Zip is a separate cleanup check. The controller used 5.86 ms of CPU per call and 7.23 MiB of private memory across 16 separate reads with values. The counters do not cover the full Computer Use service.

## Prepare a new run

    ./Prepare.ps1 -OutputDirectory ./runs/paired -NoCalculator -Rounds 40 -Warmups 4 -ResourceCalls 8 -ResourceCycles 1

Use the returned configuration path below. If several plugins are installed, pass the active version with `-PluginVersion`. The published run used a development build (5.7.5) for setup and untimed comparisons. By default, a new run uses a second 5.7.7 process for that work, so it checks repeatability within the current version. A separate two-round warm-up session preceded the published run.



In Codex, use the Windows Computer Use skill and its persistent `node_repl` session. Follow its targeting, interruption and recovery rules. Run the setup cell first.

```js
if (!globalThis.sky) {
  const { sky } = await import("@oai/sky");
  globalThis.sky = sky;
}
```

Load the runner once in a new cell. Substitute your two absolute Windows paths. Forward slashes work.

```js
globalThis.benchURL = (await import("node:url")).pathToFileURL("C:/path/to/benchmarks/alternating/run.mjs").href;
globalThis.bench = await (await import(benchURL)).open("C:/path/to/run.local.json", sky);
nodeRepl.write(bench.targets);
```

Run the following cell repeatedly in the **same session**. Each invocation advances up to six read pairs or a single resource block. Stopping at a cell boundary keeps the gap between cells out of the timer. The bridge limits the number of operations per cell. A loop over the whole run in one cell can exceed that limit.

```js
nodeRepl.write(await bench.next());
```

- To stop voluntarily, run `nodeRepl.write(await bench.stop())`. After an interruption inspect the log before doing anything else. The runner never overwrites or resumes an existing measurement file. Start a new run for a new session. Keep aborted recordings separate.

Back in PowerShell, generate the report. To reanalyse with another version of the reporter, pass a second, empty output directory.

```powershell
node report.mjs ./runs/paired
```

`manifest.json` records the platform, app versions, run settings and script hashes. `events.jsonl` is the source of truth. The reporter checks sequence numbers, client order, duplicate samples and score consistency. It writes `report.md`, `summary.json`, `calls.csv` and `resources.csv`. A missing end event or incomplete cleanup yields exit code 2. A report can finish with gaps. Check `gaps`, per-client outcomes, skipped work and acknowledgements before quoting timings.
