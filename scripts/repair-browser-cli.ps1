$ErrorActionPreference = 'Stop'

$codexRoot = Join-Path $env:USERPROFILE '.codex'
$oldCli = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links\codex.exe'
$candidates = Get-ChildItem -LiteralPath (Join-Path $codexRoot 'packages\app-server-daemon\releases') -Filter codex.exe -Recurse -File |
    Where-Object { $_.DirectoryName -match '[\\/]bin$' } |
    Sort-Object LastWriteTime -Descending
$newCli = $candidates | Select-Object -First 1 -ExpandProperty FullName
if (-not $newCli) { throw 'Could not find a usable codex.exe in app-server-daemon releases.' }
& $newCli --version
if ($LASTEXITCODE -ne 0) { throw "Codex CLI failed to start: $newCli" }

$files = @((Join-Path $codexRoot 'config.toml'))
$files += Get-ChildItem -LiteralPath (Join-Path $codexRoot 'plugins\cache\openai-bundled\unified-computer-use') -Filter .mcp.json -Recurse -File |
    Select-Object -ExpandProperty FullName
foreach ($file in $files) {
    $original = [System.IO.File]::ReadAllText($file)
    if ($file.EndsWith('.json')) {
        $before = ConvertTo-Json -InputObject $oldCli -Compress
        $after = ConvertTo-Json -InputObject $newCli -Compress
    } else {
        $before = "CODEX_CLI_PATH = '$oldCli'"
        $after = "CODEX_CLI_PATH = '$newCli'"
    }
    if (-not $original.Contains($before)) {
        if ($original.Contains($after)) { Write-Host "Already repaired: $file"; continue }
        throw "Expected CLI path missing from $file. No change was made to this file."
    }
    Copy-Item -LiteralPath $file -Destination "$file.bak-browser-cli" -Force
    [System.IO.File]::WriteAllText($file, $original.Replace($before, $after), [System.Text.UTF8Encoding]::new($false))
    Write-Host "Repaired: $file"
}

[Environment]::SetEnvironmentVariable('CODEX_CLI_PATH', $newCli, 'User')
$env:CODEX_CLI_PATH = $newCli
Write-Host "User CODEX_CLI_PATH: $newCli"
Write-Host 'Fully quit and reopen ChatGPT Work Mode, then test the browser connection.'
