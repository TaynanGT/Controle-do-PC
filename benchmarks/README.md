# Measuring Windows apps

This suite compares the released Controle do PC 5.7.7 executable with the Windows Computer Use plugin in Codex. It tests actual windows and checks the answers against known inputs. There is no simulated Computer Use client. The standalone mode measures Controle only.

## Before a run

Use an unlocked Windows 11 x64 desktop, PowerShell 7.2 or later and Node.js 22 or later. Use a quiet test profile, the same display settings and power mode for both clients, and a fresh output folder for each run. Keep the apps visible. Avoid other input during a run.

1. Verify the [5.7.7 installer and checksum](https://github.com/TaynanGT/Controle-do-PC/releases/tag/v5.7.7) and install it. The runtime SHA-256 is `92155bf76b26169547f5ebc622f33bc859322a16e7fd67a8b672494ce7e5b05e`. Setup checks the runtime hash and the MCP version. It refuses other builds.
2. The suite skips running targets. Close Character Map, Calculator and 7-Zip File Manager before the run if you want to include them. Calculator comes from Windows. [7-Zip](https://www.7-zip.org/) is optional and is detected under `Program Files\7-Zip`. Use `-NoCharacterMap`, `-NoCalculator` or `-NoSevenZip` to omit individual apps. For Calculator, start from standard mode with a zero display.
3. Run the commands from this directory. Use the full path to `controle-pc.exe` with `-Controller` if yours is elsewhere. The optional `-SetupController` selects a separate trusted local executable for opening and closing windows and setting up input. Even with the default executable, setup uses a different MCP connection. Never open a local configuration file supplied by someone else.

The suite opens apps, can briefly change focus, writes synthetic text to Character Map and closes the windows it owns when their identity still matches. The scripts request no screenshots or clipboard operations. For an optional Notepad read use `-Notepad` **only in an empty test profile**. Notepad can restore previous tabs. If another tab appears, the suite skips the read and leaves that window alone. Check the end record for any windows left open. Stop a Controle action with Esc twice within a second.

## Run from PowerShell

```powershell
node --test .\suite.test.mjs
.\Test-Controller.ps1 -OutputDirectory .\runs\local-01 -Rounds 40 -Warmups 4
```

This checks the harness and the local client. It never fills in missing Computer Use results. The checks in `suite.test.mjs` use invented inputs strictly as unit tests, excluded from all measurements.

## Compare with Computer Use

Prepare a fresh run from PowerShell. This prints a private configuration path. Use a separate scratch directory with `-ScratchRoot` if needed.

```powershell
.\Prepare.ps1 -OutputDirectory .\runs\pair-01 -Rounds 40 -Warmups 4 -EditPairs 8
```

The plugin version comes from the installed Windows skill directory if there is exactly one candidate. Otherwise pass the active version using `-PluginVersion`. The plugin runs inside Codex.

In Codex, use the Windows Computer Use skill and its persistent `node_repl` session. Follow its targeting, interruption and recovery rules. Run the setup cell first.

```js
if (!globalThis.sky) {
  const { sky } = await import("@oai/sky");
  globalThis.sky = sky;
}
```

Load the runner once in a new cell. Substitute your two absolute Windows paths. Forward slashes work.

```js
globalThis.benchURL = (await import("node:url")).pathToFileURL("C:/path/to/benchmarks/run.mjs").href;
globalThis.bench = await (await import(benchURL)).open("C:/path/to/run.local.json", sky);
nodeRepl.write(bench.targets);
```

Run the following cell repeatedly in the **same session**. Each invocation advances up to six read pairs or a single resource block. Stopping at a cell boundary keeps the gap between cells out of the timer. The bridge limits the number of operations per cell. A loop over the whole run in one cell can exceed that limit.

```js
nodeRepl.write(await bench.next());
```

- At `stage: "edits"`, use the two cells below. Otherwise continue until `event: "end"`. The default `-EditPairs 0` needs no interactive edits.
- In a new cell run `nodeRepl.write(await bench.observeEdit())`. Inspect the current editable row for Character Map ID 104 and the expected `Base` text. If the stage is `resources`, return to `bench.next()`.
- In the next cell run `nodeRepl.write(await bench.edit(index))` with the **current** displayed index. This sends exactly one Computer Use action and immediately reads back the field. Inspect it before the next observation. Never reuse an old index. A changed field, failed input or stale observation stops the run.
- To stop voluntarily, run `nodeRepl.write(await bench.stop())`. After an interruption inspect the log before doing anything else. The runner never overwrites or resumes an existing measurement file. Start a new run for a new session. Keep aborted recordings separate.

Back in PowerShell, generate the report. To reanalyse with another version of the reporter, pass a second, empty output directory.

```powershell
node .\report.mjs .\runs\pair-01
```

`manifest.json` records the platform, app versions, run settings and script hashes. `events.jsonl` is the source of truth. The reporter checks sequence numbers, client order, duplicate samples and score consistency. It writes `report.md`, `summary.json`, `calls.csv` and `resources.csv`. A missing end event or incomplete cleanup yields exit code 2. A report can finish with gaps. Check `gaps`, per-client outcomes, skipped work and acknowledgements before quoting timings.

## What counts

| Task | Required facts |
|---|---|
| `windows` | Each owned title and its client-specific ID occurs exactly once. Other windows affect the count only. |
| `windows-after-close` | The remaining targets still exist and the retired 7-Zip ID and title have disappeared. |
| `map` | Four controls have their expected types and the edit field has the expected ID, type and value. |
| `map-field` | Read just ID 104 and its value. Controle requests `ler` with `detalhes:true`. Computer Use reads the window state. |
| `map-live` | A separate setup client writes a new Unicode value before every pair and checks it outside the timer. Both measured clients must see the new value. |
| `zip` and `zip-names` | Exactly five generated file names, including accented and Japanese text. Only list items count. Controle toggles `valores`. The Computer Use request is identical for both tasks. |
| `switch-map` and `switch-zip` | Read alternating windows. A valid comparison also requires a correct read of the preceding window by both clients. |
| `calc` | All ten digit buttons, six arithmetic or command buttons and the initial zero display. |
| `note` | The whole generated line in the document. A matching title is insufficient. |
| `edit-map` | Replace the same baseline value by a new one and read back the field and four other controls. One client uses `escrever` with `sem_foco:true`, the other `set_value`. Focus behaviour can differ. |

`contexto` and `list_windows` can return different inventories. Per-fact precision is TP/(TP+FP) and recall is TP/(TP+FN) **within the specified facts**. A missing accessibility tree has no score and still counts as an unsuccessful attempt. A failed capture triggers one fresh binding. Two consecutive unusable observations suspend further Computer Use reads of that target. Unrun calls, warm-up failures and failed timed calls are distinct.

The expected text is generated independently of both responses. For the single-line Character Map fixture, the task check allows one final carriage return. The literal score retains it. No whitespace stripping, accent folding or substring match is applied to the payload. A correct readback can coexist with an explicit `confirmado:false` warning. Absence of a warning is not a positive acknowledgement.

## Timing and counters

- The JavaScript monotonic clock covers a request through the response, including client transport. The edit timer covers the write and follow-up read. The parser, score, logging, setup, manual decisions and model time are outside the timer. One MCP stdio connection stays open for the measured client. Desktop snapshots request text with screenshots off.
- AB/BA order alternates by round. For both pairs of read variants, the variant order reverses every two rounds. Use a multiple of four for both counts to balance both factors. Negative rounds are warm-ups. Resource samples have a separate phase. No outlier trimming is applied.
- Paired latency includes only two correct results for the same task and round. P50 averages the middle two values for even counts. P90 and P95 use nearest rank. The median of paired differences can have a different sign from the difference between medians. Keep tasks and runs separate.
- `-ResourceCalls 8 -ResourceCycles 2` uses two ABBA cycles, eight calls per block, 32 calls per client per eligible task. Set calls to zero to opt out. Failed blocks and changes to the measured Controle process tree invalidate the block. CPU time and cycles are deltas per call. Private bytes and working sets are median block endpoints, not peaks. Small CPU deltas can round to zero. Do not convert cycles to elapsed time.
- The same target processes and JavaScript driver are observed in both arms. The Controle worker tree is measured separately by parent PID. The Windows Computer Use API does not identify its internal service PID. Its total CPU and memory remain **unknown**. Never subtract the two driver working sets to estimate a backend. The targets can also do unrelated work.

## Investigating a trailing carriage return

Only run this diagnostic with the isolated Character Map fixture. Both trials reset to the same baseline. They deliberately send different strings and time only the write. A separate read checks the field and records the exact match, terminal CR and explicit warnings. No real input should be modified based on this experiment.

```powershell
$cfg = .\Prepare.ps1 -OutputDirectory .\runs\paragraph-01 -ControlOnly -NoCalculator -NoSevenZip -Warmups 2 -Rounds 8 -ResourceCalls 0
node .\paragraph.mjs $cfg
```

## Testing an optimisation

Use `map-field` to test a targeted value read when the other controls are irrelevant. Use `zip-names` when file names suffice. Compare exact results, failures and P90 alongside the medians. Both variants have a narrower output contract. Keep the original call when the task needs the rest of the metadata.

For work inside an accessibility client, profile cross-process property reads before changing the cache. Microsoft describes [batching UI Automation properties](https://learn.microsoft.com/en-us/windows/win32/winauto/uiauto-cachingforclients) and [event subscriptions](https://learn.microsoft.com/en-us/windows/win32/winauto/uiauto-eventsforclients). Some providers miss events. Keep a fresh read after each mutation. A separate [Windows Performance Recorder](https://learn.microsoft.com/en-us/windows-hardware/test/wpt/introduction-to-wpr) trace can help distinguish CPU work from waiting. Do not merge traced runs with untraced timings.

## Files and privacy

Run in a trusted local folder. Keep results outside version control. The raw event log stores durations, outcomes, counts and resource deltas, without desktop titles, UI text, images, user names, PIDs or executable paths. The manifest contains machine specifications and a random run ID. The scratch folder contains the private configuration, generated files and any launch shortcuts. After checking cleanup, inspect that exact folder and remove only the generated files. Keep the original log and manifest together.

The optional `audit.mjs` requires the original timing files (`listings.json`, `alternating.json`, `repeats-0.json` through `repeats-3.json`, and `edits.json`) and the [5.7.1 README](https://github.com/TaynanGT/Controle-do-PC/blob/207e2eb72d308090c9a048c865830b71d7e95d3a/README.md). It checks the recorded schedules and recomputes the historical tables. The published medians alone are insufficient for this check. No historical files are needed to run the new tests.

```powershell
node .\audit.mjs .\historical .\README-5.7.1.md
```
