# Controle do PC

By [TayTech Studios](https://sites.google.com/view/taytechstudios)

Control Windows apps from a terminal or a local MCP client. Find a field by name, change its value and check the result. Supported controls can work in the background while you keep typing in another app.

**[Download 5.7.7 for Windows x64](https://github.com/TaynanGT/Controle-do-PC/releases/download/v5.7.7/Controle-do-PC-5.7.7-Windows-x64.exe)** · [Release notes and SHA-256](https://github.com/TaynanGT/Controle-do-PC/releases/tag/v5.7.7)

Setup, help and guides use Brazilian Portuguese on Portuguese displays and English elsewhere. Commands and JSON keys stay the same. Some errors may appear in Portuguese.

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

## Performance compared with Codex Computer Use

On my Windows 11 PC, reading 7-Zip File Manager after Character Map took **17.81 ms** with Controle do PC and **36.99 ms** with Computer Use at the median. Both clients found all five file names in every round.

| Window read | Controle do PC 5.7.7 | Codex Computer Use | Faster with Controle do PC |
|---|---:|---:|---:|
| 7-Zip after Character Map | 17.81 ms | 36.99 ms | 40/40 |
| Character Map after 7-Zip | 3.79 ms | 35.35 ms | 40/40 |
| 7-Zip with values | 21.99 ms | 39.78 ms | 39/40 |
| 7-Zip without values | 17.83 ms | 37.62 ms | 40/40 |

These are median local call times. I alternated which client went first and excluded four warm-up rounds. Both clients passed all 800 checks each. The apps stayed open. The alternating reads measure access to a different window while keeping focus in place. App launch, Alt+Tab and model response time are outside the timer.

I also checked the full lists against Controle do PC 5.7.5 after each pair. All 76 controls in 7-Zip and 24 in Character Map matched. This extra check compares two versions of Controle do PC. Each product exposes its own accessibility tree.

The faster path reads current file details in the standard seven-column English or Portuguese layout. If the layout or values are ambiguous, the program uses the full accessibility scan. Larger folders and other layouts can give different results.

[Reproduce these measurements](benchmarks/alternating/) · [Download recorded timings](https://github.com/TaynanGT/Controle-do-PC/releases/download/v5.7.7/Benchmarks-5.7.7.zip) · [Test other Windows apps](benchmarks/)

## What it can access

The tools can read windows, take screenshots, open files and apps, click, type and close windows. Your client may send results to its provider. Only connect clients you trust and review actions before approving them.

Press **Esc twice within one second** to interrupt Windows actions. Stopping an action leaves completed steps in place.

The optional Codex setup requests tool confirmations and disables elevation requests. It leaves an existing `controle_pc` entry alone. If you use a custom `CODEX_HOME`, use the same profile when uninstalling.

## Requirements and updates

Ordinary desktop actions work without Python. Text recognition uses installed Windows OCR languages. Isolated browser sessions require Microsoft Edge and the Playwright driver for Python. See **Controle do PC → Getting started** in the Start menu for setup.

Close connected clients before installing a newer release or uninstalling through Windows Settings. If you edited the Codex entry, review it after uninstalling.

This repository hosts the Windows installer, release notes and benchmark scripts. Third-party notices are installed with the program.
