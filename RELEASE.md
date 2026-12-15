## Controle do PC 5.7.0 for Windows x64

This first public installer includes 11 MCP tools, four built-in guides in English and Brazilian Portuguese and a command-line interface. Select **Connect to Codex** (Conectar ao Codex) during setup to register the local server. You can leave it unchecked and connect another client later.

The installer is unsigned. Verify your download with PowerShell before running it.

```powershell
Get-FileHash .\Controle-do-PC-5.7.0-Windows-x64.exe -Algorithm SHA256
```

Expected SHA-256 is `0be8087d6d106e0845d17d95645a864186d19bb5f04d30d192de629d02af36f0`.

Windows 10 or 11 x64 is required. Isolated Edge sessions need the optional Playwright driver. For a first test, ask the client to list open windows. Press Esc twice within one second to interrupt Windows actions.
