param([string]$BaseUrl = "http://zastavkobrani.local", [string]$DirectUrl = "http://127.0.0.1:3000")
$ErrorActionPreference = 'Stop'
foreach ($endpoint in @($DirectUrl,$BaseUrl)) {
    foreach ($encoding in @('identity','gzip')) {
        foreach ($attempt in 1..2) {
            Write-Host "$endpoint encoding=$encoding attempt=$attempt"
            curl.exe --noproxy '*' -sS --max-time 30 -o NUL -H "Accept-Encoding: $encoding" --write-out "http=%{http_code} bytes=%{size_download} connect=%{time_connect}s first=%{time_starttransfer}s total=%{time_total}s`n" "$endpoint/api/map"
            if ($LASTEXITCODE -ne 0) { Write-Warning "curl failed: $LASTEXITCODE" }
        }
    }
}
