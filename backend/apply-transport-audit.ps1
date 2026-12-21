param(
    [Parameter(Mandatory=$true)][string]$AuditPath,
    [string]$PasswordFile,
    [switch]$Apply,
    [switch]$CategoryReview
)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $AuditPath -PathType Leaf)) { throw "Audit file not found" }
$AuditPath = (Resolve-Path -LiteralPath $AuditPath).Path
$original = $env:PGPASSWORD
$pointer = [IntPtr]::Zero
try {
    if (-not $env:PGPASSWORD -or $PasswordFile) {
        if ($PasswordFile) {
            $encrypted = Get-Content -LiteralPath $PasswordFile -Raw
            $secure = ConvertTo-SecureString ($encrypted.Trim())
        } else {
            $secure = Read-Host "PostgreSQL password for zastavkobrani_app" -AsSecureString
        }
        $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        $env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
        $pointer = [IntPtr]::Zero
    }
    Push-Location $PSScriptRoot
    try {
        $script = if ($CategoryReview) { 'src/apply-category-review.mjs' } else { 'src/apply-transport-audit.mjs' }
        $nodeArgs = @($script, $AuditPath)
        if ($Apply) { $nodeArgs += '--apply' }
        & node.exe @nodeArgs
        if ($LASTEXITCODE -ne 0) { throw "Audit repair failed ($LASTEXITCODE)" }
    } finally { Pop-Location }
} finally {
    if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
    if ($null -eq $original) { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue }
    else { $env:PGPASSWORD = $original }
}
