# Controle do PC

Control Windows apps from a terminal or a local MCP client. Setup, the action bar, command help and all four guides follow your Windows display language. Portuguese selects Brazilian Portuguese. Other languages default to English. Tool names, commands and JSON keys remain stable. Some dynamic errors may appear in Portuguese.

**[Download Controle do PC 5.7.1 for Windows x64](https://github.com/TaynanGT/Controle-do-PC/releases/download/v5.7.1/Controle-do-PC-5.7.1-Windows-x64.exe)** · [Release notes and checksum](https://github.com/TaynanGT/Controle-do-PC/releases/tag/v5.7.1)

## Performance compared with Codex Computer Use

On my Windows 11 PC, listing open windows took **0.51 ms** with Controle do PC 5.7.1, down from **0.85 ms** with 5.7.0. That’s a **40.4%** drop in median response time. Codex Computer Use took **16.44 ms** on the same desktop.

### Listing open windows

| Tool | Median | P90 | Windows returned |
| --- | ---: | ---: | ---: |
| Controle do PC 5.7.1 | 0.506 ms | 0.669 ms | 7 |
| Controle do PC 5.7.0 | 0.849 ms | 1.035 ms | 7 |
| Codex Computer Use | 16.439 ms | 19.737 ms | 4 |

Version 5.7.1 was faster than 5.7.0 in 119 of 120 rounds and faster than Computer Use in all 120. The two Controle do PC versions returned identical lists, including window order and metadata. Computer Use has its own rules for which windows it can target. All three clients found both test forms every time.

### Reading forms

| Task | Controle do PC 5.7.1 median / P90 (ms) | Computer Use median / P90 (ms) | Faster with Controle do PC |
| --- | ---: | ---: | ---: |
| Read 9 fields after switching forms | 3.39 / 4.84 | 140.47 / 172.28 | 40/40 |
| Read 153 fields after switching forms | 35.30 / 46.21 | 755.69 / 821.55 | 40/40 |
| Read 9 fields again, full list | 2.53 / 3.47 | 27.05 / 36.02 | 160/160 |
| Read 153 fields again, full list | 22.01 / 28.16 | 31.28 / 41.14 | 155/160 |
| Read 9 fields again, text fields only | 1.80 / 2.36 | 30.66 / 36.18 | 160/160 |
| Read 153 fields again, text fields only | 18.16 / 31.74 | 31.69 / 51.44 | 157/160 |

The closest result was a repeated read of the full 153-field form. It took 22.01 ms with Controle do PC and 31.28 ms with Computer Use. Across window listing and these six read tasks, 5.7.1 finished faster in **832 of 840 comparisons**. It had a lower median and P90 in all seven tasks. P90 is the time by which 90% of the calls finished.

To read just the text fields, call `controles` with `{"titulo":"Registration","campos":true,"valores":true,"limite":0}`. Leave out `campos` to include buttons and other controls. The two views return different amounts of metadata.

### Editing a field in the background

I also compared both Controle do PC versions by changing one field and reading back all nine values. Version 5.7.1 took **9.25 ms** at the median (18.35 ms at P90), down from **76.06 ms** (139.68 ms at P90) with 5.7.0. It won all 40 pairs. This separate test used `sem_foco:true` and covered only the two local builds. The [earlier 5.7.0 comparison with Computer Use](https://github.com/TaynanGT/Controle-do-PC/blob/2b2b7c05a24569a7415fe103df39f84e3642b120/README.md#performance-compared-with-codex-computer-use) includes editing.

<details>
<summary>How I measured the calls</summary>

I used two Windows Forms windows with 9 and 153 text boxes on Windows 11 Pro build 26300 with a Ryzen 9 9950X3D. All clients stayed connected. I used the same JavaScript clock from request to response, then checked the results outside the timed interval. The figures include the local connections and exclude setup, model reasoning and chat latency.

- **Controle do PC** used MCP over stdio. I called `contexto` without filters and `controles` with `valores:true` and `limite:0`. The text-only runs added `campos:true`. Edits used `fluxo` with `escrever`, then `controles`.
- **Codex Computer Use** used the bundled Windows plugin (26.1212.32238) through `@oai/sky`. I called `list_windows` and `get_window_state` with accessibility text on and screenshots off. The same window-state call served as the baseline for both form views.
- I rotated all six client orders for listing and excluded 12 warm-up rounds. For forms I alternated which client went first. I switched between forms for 40 pairs per size, then ran four blocks of 40 pairs per size and view on the same unchanged window. Each block started with a different task. I excluded four warm-up pairs per task in each block and four pairs per size when switching forms and four pairs for editing.
- I checked both test window IDs and titles in every listing, every field ID and value on each read, and all nine values after each edit. Password fields were excluded. The results describe these two forms on this PC. Other apps, window counts and system load can change the timings.

</details>

### Test real Windows apps

The [Windows 11 benchmarks](benchmarks/README.md) check window lists, field values, file names and edits in real apps. The scripts record warm-ups, failed reads and resource use separately. Run them with the Windows Computer Use plugin in Codex for paired results, or with PowerShell and Node.js for Controle alone.

## Get started

1. Download the installer and verify its SHA-256 against the release notes. This build is unsigned.
2. Run the installer on Windows 10 or 11 x64. It installs for your Windows account.
3. To use Codex, select **Connect to Codex** (Conectar ao Codex). Restart the local client and open a new chat.
4. Try “Use controle_pc to list the open windows without clicking anything.”

You can also run a quick check in PowerShell.

```powershell
$pc = "$env:LOCALAPPDATA\Programs\Controle do PC\controle-pc.exe"
& $pc --conferir
& $pc --ajuda
```

For another MCP client, set the command to the full path of `controle-pc.exe` and pass `--mcp` as its only argument. Use the stdio transport. Set `CONTROLE_PC_ELEVAR` to `nao` to disable elevation requests.

## What it can access

The tools can read windows, take screenshots, open files and apps, click, type and close windows. Your client may send results to its provider. Only connect clients you trust and review actions before approving them.

Press **Esc twice within one second** to interrupt Windows actions. Stopping an action leaves completed steps in place.

The optional Codex setup requests tool confirmations and disables elevation requests. It leaves an existing `controle_pc` entry alone. If you use a custom `CODEX_HOME`, use the same profile when uninstalling.

## Requirements and updates

Ordinary desktop actions work without Python. Text recognition uses installed Windows OCR languages. Isolated browser sessions require Microsoft Edge and the Playwright driver for Python. See **Controle do PC → Getting started** in the Start menu for setup.

Close connected clients before installing a newer release or uninstalling through Windows Settings. If you edited the Codex entry, review it after uninstalling.

This repository hosts the Windows installer, release notes and benchmark scripts. Third-party notices are installed with the program.
