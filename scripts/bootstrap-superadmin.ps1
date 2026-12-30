$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot

function ConvertFrom-SecureInput([Security.SecureString]$Value) {
  $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Value)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}

$dbPasswordSecure = Read-Host 'Enter the Waves production database password (input hidden)' -AsSecureString
$adminPasswordSecure = $null

try {
  $dbPassword = ConvertFrom-SecureInput $dbPasswordSecure
  $encodedDbPassword = [Uri]::EscapeDataString($dbPassword)
  $dbUrl = "postgresql://postgres.glnpzsbtjuyswwnpksmn:$encodedDbPassword@aws-0-ap-south-1.pooler.supabase.com:5432/postgres"
  $parsedUrl = $null
  if (-not [Uri]::TryCreate($dbUrl, [UriKind]::Absolute, [ref]$parsedUrl) -or
      $parsedUrl.Scheme -notin @('postgres', 'postgresql') -or
      $parsedUrl.Host -ne 'aws-0-ap-south-1.pooler.supabase.com' -or
      [Uri]::UnescapeDataString($parsedUrl.UserInfo).Split(':', 2)[0] -ne 'postgres.glnpzsbtjuyswwnpksmn') {
    throw 'The Waves school-saas-production IPv4 session-pooler URL is invalid.'
  }

  $env:DATABASE_URL = $dbUrl
  $env:SUPERADMIN_EMAIL = 'rsaransh.72@gmail.com'
  Push-Location $repoRoot
  try {
    pnpm --filter @school-saas/api exec tsx ../../scripts/bootstrap-superadmin.ts --check-connection
    if ($LASTEXITCODE -ne 0) {
      throw 'Database authentication check failed. Use the current database password shown in the Supabase project connection settings. No admin password was requested.'
    }

    $adminPasswordSecure = Read-Host 'Enter a new one-time Main Admin password (input hidden)' -AsSecureString
    $adminPassword = ConvertFrom-SecureInput $adminPasswordSecure
    $env:SUPERADMIN_PASSWORD = $adminPassword
    pnpm --filter @school-saas/api exec tsx ../../scripts/bootstrap-superadmin.ts
  } finally {
    Pop-Location
  }
} finally {
  Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
  Remove-Item Env:SUPERADMIN_EMAIL -ErrorAction SilentlyContinue
  Remove-Item Env:SUPERADMIN_PASSWORD -ErrorAction SilentlyContinue
  $dbUrl = $null
  $adminPassword = $null
  $dbPassword = $null
  $encodedDbPassword = $null
  $dbPasswordSecure.Dispose()
  if ($adminPasswordSecure) { $adminPasswordSecure.Dispose() }
}
