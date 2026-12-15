## Controle do PC 5.7.0 for Windows x64

This first public installer includes 11 MCP tools, four Portuguese guides and a command-line interface. Select **Conectar ao Codex** during setup to register the local server. You can leave it unchecked and connect another client later.

The installer is unsigned. Verify your download with PowerShell before running it.

```powershell
Get-FileHash .\Controle-do-PC-5.7.0-Windows-x64.exe -Algorithm SHA256
```

Expected SHA-256 is `b3689cd1d0804d7e847a76f87dc3b55083e7fd1746f5fc0025bdf7ec61514196`.

Windows 10 or 11 x64 is required. Isolated Edge sessions need the optional Playwright driver. For a first test, ask the client to list open windows. Press Esc twice within one second to interrupt Windows actions.
