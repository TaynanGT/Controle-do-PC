## Controle do PC 5.7.1 for Windows x64

Listing windows took **0.51 ms** on my Windows 11 PC, down from **0.85 ms** in 5.7.0. Both builds returned the same seven windows in all 120 rounds. The [README](https://github.com/TaynanGT/Controle-do-PC/blob/v5.7.1/README.md#performance-compared-with-codex-computer-use) includes the comparison with Codex Computer Use, the test setup and the results for repeated reads.

- Window lists reuse executable paths while a process is still running. Each request checks the current titles, order and focus.
- Repeated reads of Windows Forms text boxes are faster. Use `campos:true` with `controles` for a list of text fields, or `--campos` on the command line. Add `valores:true` or `--valores` to include their contents.
- Upgrading after a display language change removes duplicate Start menu shortcuts. Setup and the guides still follow the Windows display language, with Brazilian Portuguese and English included.

Close connected clients before upgrading. On a new installation, select **Connect to Codex** (Conectar ao Codex) to register the local server. Reopen the client and start a new chat to load the updated tools.

The installer is unsigned. Check the download in PowerShell before running it.

```powershell
Get-FileHash .\Controle-do-PC-5.7.1-Windows-x64.exe -Algorithm SHA256
```

Expected SHA-256 is `634b6cc898c00ea1f7e0778ff7f497049ccf02d553ea326d7c670b0ae2e18a79`.

Requires Windows 10 or 11 x64. Isolated Edge sessions use the optional Playwright driver. Press Esc twice within one second to interrupt a Windows action.
