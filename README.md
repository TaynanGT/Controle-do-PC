# Controle do PC

Control Windows apps from a terminal or a local MCP client. Setup, the action bar, command help and all four guides follow your Windows display language. Portuguese selects Brazilian Portuguese. Other languages default to English. Tool names, commands and JSON keys remain stable. Some dynamic errors may appear in Portuguese.

**[Download Controle do PC 5.7.0 for Windows x64](https://github.com/TaynanGT/Controle-do-PC/releases/download/v5.7.0/Controle-do-PC-5.7.0-Windows-x64.exe)** · [Release notes and checksum](https://github.com/TaynanGT/Controle-do-PC/releases/tag/v5.7.0)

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
