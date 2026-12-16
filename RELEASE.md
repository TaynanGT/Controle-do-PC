## Controle do PC 5.7.7 for Windows x64

This release speeds up repeated reads of Character Map and 7-Zip File Manager. It checks the window layout before reusing accessibility connections and reads current values on each request.

On my PC, reading 7-Zip after Character Map took 17.81 ms at the median, compared with 36.99 ms for Codex Computer Use. Both clients found all five file names in every round. See the [measurements and limits](https://github.com/TaynanGT/Controle-do-PC/blob/v5.7.7/README.md#performance-compared-with-codex-computer-use) and [test instructions](https://github.com/TaynanGT/Controle-do-PC/tree/v5.7.7/benchmarks/alternating).

Download the Windows installer to use Controle do PC. The optional benchmark archive contains timing records and the run manifest.

Close connected clients before upgrading. On a new installation, select **Connect to Codex** (Conectar ao Codex) to register the local server. Reopen the client and start a new chat to load the updated tools.

The installer is unsigned. Check the download in PowerShell before running it.

```powershell
Get-FileHash .\Controle-do-PC-5.7.7-Windows-x64.exe -Algorithm SHA256
```

Expected SHA-256 is `d9f7817625f5cf6492e51892b43ce7e740b2d46bf26c808b56b338d56b9a91d0`.

Requires Windows 10 or 11 x64. Isolated Edge sessions use the optional Playwright driver. Press Esc twice within one second to interrupt a Windows action.
