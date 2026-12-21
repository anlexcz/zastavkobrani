param([string]$BaseUrl = "http://zastavkobrani.local")
$ErrorActionPreference = "Stop"
$health = Invoke-RestMethod "$BaseUrl/api/health" -TimeoutSec 10
if ($health.status -ne "ok" -or $health.database -ne "ok") { throw "API health failed" }
$times = @()
for ($i=0; $i -lt 3; $i++) {
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $response = Invoke-WebRequest "$BaseUrl/api/map" -UseBasicParsing -TimeoutSec 45
    $clock.Stop()
    $times += [math]::Round($clock.Elapsed.TotalMilliseconds)
}
$map = $response.Content | ConvertFrom-Json
$areas = @{}; $territories = @{}; $points = @{}
foreach ($a in $map.areas) {
    if ($areas.ContainsKey($a.id) -or $a.geometry.type -notin @("Polygon","MultiPolygon")) { throw "Invalid district $($a.id)" }
    $areas[$a.id] = $true
}
$missingModes = @()
foreach ($t in $map.territories) {
    if ($territories.ContainsKey($t.id) -or -not $areas.ContainsKey($t.areaId) -or $t.points.Count -eq 0) { throw "Invalid territory $($t.id)" }
    $territories[$t.id] = $true
    if ($t.cats.Count -eq 0) { $missingModes += $t.name }
    foreach ($p in $t.points) {
        if ($points.ContainsKey($p.id) -or $p.captureEnabled -ne $false) { throw "Invalid GPS point $($p.id)" }
        $points[$p.id] = $true
    }
}
[pscustomobject]@{
    health = $health.status
    version = $map.version
    state = $map.state
    areas = $areas.Count
    territories = $territories.Count
    points = $points.Count
    missingCategories = $missingModes.Count
    missingCategoryNames = $missingModes
    responseBytes = [Text.Encoding]::UTF8.GetByteCount($response.Content)
    mapMs = $times
} | ConvertTo-Json -Depth 4
