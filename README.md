# Controle do PC

Control Windows apps from a terminal or a local MCP client. Setup, the action bar, command help and all four guides follow your Windows display language. Portuguese selects Brazilian Portuguese. Other languages default to English. Tool names, commands and JSON keys remain stable. Some dynamic errors may appear in Portuguese.

**[Download Controle do PC 5.7.0 for Windows x64](https://github.com/TaynanGT/Controle-do-PC/releases/download/v5.7.0/Controle-do-PC-5.7.0-Windows-x64.exe)** · [Release notes and checksum](https://github.com/TaynanGT/Controle-do-PC/releases/tag/v5.7.0)

## Performance compared with Codex Computer Use

On this Windows 11 PC, Controle do PC 5.7.0 took **59 ms** to change one field and read back the nine-field form, compared with **290 ms** for Codex's built-in Computer Use. Those are median tool response times. They exclude startup, model reasoning and chat latency.

| Task | Pairs | Controle do PC median / P90 (ms) | Computer Use median / P90 (ms) | Median time saved | Pairs faster with Controle do PC |
| --- | ---: | ---: | ---: | ---: | ---: |
| List open windows | 40 | 1.09 / 1.40 | 23.64 / 32.81 | 95.4% | 40/40 |
| Read all 9 fields | 40 | 36.60 / 41.22 | 185.06 / 263.09 | 80.2% | 27/40 |
| Read all 153 fields | 40 | 481.43 / 541.67 | 794.16 / 875.30 | 39.4% | 27/40 |
| Change one field and read all 9 | 10 | 58.99 / 68.98 | 290.31 / 326.74 | 79.7% | 10/10 |

P90 is the time by which 90% of runs finished. **Computer Use was faster on repeated reads of the same unchanged form** in 26 of 27 pairs. When the previous form read was for the other window, Controle do PC was faster in all 53 pairs. This split is specific to these two test windows.

<details>
<summary>How I measured the 130 pairs</summary>

I used two Windows Forms windows with 9 and 153 text boxes on Windows 11 Pro build 26300. I rotated the order of the three read tasks and alternated which tool went first. I excluded four warm-up pairs per read task and two for editing. Both clients stayed connected. The same JavaScript clock timed each request through its response. The repeat count includes the first timed read if it followed a warm-up on the same form.

- **Controle do PC** used local MCP over stdio. I called `contexto` to list windows and `controles` with `valores: true` and `limite: 0` to read the form. For edits I used `fluxo` with `escrever` and then read the form again.
- **Computer Use** used the bundled Windows plugin (26.1212.32238) through `@oai/sky`. I called `list_windows` and `get_window_state` with accessibility text enabled and screenshots off. For edits I used `set_value` and then requested the window state again.

I checked both test windows in each listing, every field ID and value on static reads, and the changed value after each edit. All timed checks passed. Between timed edits, Computer Use sometimes returned the previous value after the other tool had changed it. I refreshed the window state before continuing. The two interfaces return different amounts of metadata, so the timings cover the complete tool calls, including their respective connections.

</details>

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

This repository hosts the Windows installer and release notes. Third-party notices are installed with the program.
