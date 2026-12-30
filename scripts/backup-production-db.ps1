$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$backupDir = Join-Path $repoRoot 'backups'
if (-not (Test-Path -LiteralPath $backupDir)) {
  New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
}

function ConvertFrom-SecureInput([Security.SecureString]$Value) {
  $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Value)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}

$dbPasswordSecure = Read-Host 'Enter the Waves production database password (input hidden)' -AsSecureString
$backupPassphraseSecure = Read-Host 'Enter a unique backup passphrase (20+ characters, input hidden)' -AsSecureString
$dbUrl = $null
$dbPassword = $null
$backupPassphrase = $null
$keyMaterial = $null
$aes = $null
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()

try {
  $dbPassword = ConvertFrom-SecureInput $dbPasswordSecure
  $encodedDbPassword = [Uri]::EscapeDataString($dbPassword)
  $dbUrl = "postgresql://postgres.glnpzsbtjuyswwnpksmn:$encodedDbPassword@aws-0-ap-south-1.pooler.supabase.com:5432/postgres"
  $backupPassphrase = ConvertFrom-SecureInput $backupPassphraseSecure
  if ($backupPassphrase.Length -lt 20) { throw 'Backup passphrase must be at least 20 characters.' }

  $uri = $null
  if (-not [Uri]::TryCreate($dbUrl, [UriKind]::Absolute, [ref]$uri) -or
      $uri.Scheme -notin @('postgres', 'postgresql') -or
      $uri.Host -ne 'aws-0-ap-south-1.pooler.supabase.com' -or
      [Uri]::UnescapeDataString($uri.UserInfo).Split(':', 2)[0] -ne 'postgres.glnpzsbtjuyswwnpksmn') {
    throw 'The Waves school-saas-production IPv4 session-pooler URL is invalid.'
  }
  $pgUserInfo = [Uri]::UnescapeDataString($uri.UserInfo).Split(':', 2)
  if ($pgUserInfo.Count -ne 2) { throw 'The PostgreSQL URL is missing its username or password.' }
  $dbName = [Uri]::UnescapeDataString($uri.AbsolutePath.TrimStart('/'))
  if (-not $dbName) { throw 'The PostgreSQL URL is missing its database name.' }
  if (-not (Get-Command pg_dump -ErrorAction SilentlyContinue)) {
    throw 'PostgreSQL command-line tools (pg_dump) are required. Install them from the official PostgreSQL distribution.'
  }

  $timestamp = Get-Date -Format 'yyyyMMdd_HHmmss'
  $dumpFile = Join-Path $backupDir "school_saas_prod_$timestamp.dump"
  $encryptedFile = "$dumpFile.enc"
  $checksumFile = "$dumpFile.sha256"
  $temporaryArtifacts = @($dumpFile, $encryptedFile, $checksumFile)

  $env:PGHOST = $uri.Host
  $env:PGPORT = if ($uri.Port -gt 0) { [string]$uri.Port } else { '5432' }
  $env:PGUSER = $pgUserInfo[0]
  $env:PGPASSWORD = $pgUserInfo[1]
  $env:PGDATABASE = $dbName
  $env:PGSSLMODE = 'require'

  try {
    Write-Host '[1/3] Creating a production database dump...' -ForegroundColor Cyan
    & pg_dump --format=custom --no-owner --no-privileges --file=$dumpFile
    if ($LASTEXITCODE -ne 0) { throw 'pg_dump failed; no backup was retained.' }

    Write-Host '[2/3] Encrypting the dump and writing a checksum...' -ForegroundColor Cyan
    $salt = New-Object byte[] 16
    $iv = New-Object byte[] 16
    $rng.GetBytes($salt)
    $rng.GetBytes($iv)
    $iterations = 600000
    $magic = [Text.Encoding]::ASCII.GetBytes('SSASBKP2')
    $derive = [Security.Cryptography.Rfc2898DeriveBytes]::new(
      $backupPassphrase, $salt, $iterations, [Security.Cryptography.HashAlgorithmName]::SHA256
    )
    $keyMaterial = $derive.GetBytes(64)
    $aes = [Security.Cryptography.Aes]::Create()
    $aes.KeySize = 256
    $aes.Mode = [Security.Cryptography.CipherMode]::CBC
    $aes.Padding = [Security.Cryptography.PaddingMode]::PKCS7
    $aes.Key = $keyMaterial[0..31]
    $aes.IV = $iv

    $output = [IO.File]::Open($encryptedFile, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
    try {
      $output.Write($magic, 0, $magic.Length)
      $iterationBytes = [BitConverter]::GetBytes([int]$iterations)
      $output.Write($iterationBytes, 0, $iterationBytes.Length)
      $output.Write($salt, 0, $salt.Length)
      $output.Write($iv, 0, $iv.Length)
      $encryptor = $aes.CreateEncryptor()
      $crypto = [Security.Cryptography.CryptoStream]::new($output, $encryptor, [Security.Cryptography.CryptoStreamMode]::Write, $true)
      $input = [IO.File]::OpenRead($dumpFile)
      try { $input.CopyTo($crypto); $crypto.FlushFinalBlock() }
      finally { $input.Dispose(); $crypto.Dispose(); $encryptor.Dispose() }
    } finally { $output.Dispose() }

    $mac = [Security.Cryptography.HMACSHA256]::new($keyMaterial[32..63])
    $encryptedInput = [IO.File]::OpenRead($encryptedFile)
    try { $tag = $mac.ComputeHash($encryptedInput) }
    finally { $encryptedInput.Dispose(); $mac.Dispose() }
    $appendTag = [IO.File]::Open($encryptedFile, [IO.FileMode]::Append, [IO.FileAccess]::Write, [IO.FileShare]::None)
    try { $appendTag.Write($tag, 0, $tag.Length) }
    finally { $appendTag.Dispose() }

    Remove-Item -LiteralPath $dumpFile -Force
    $sha = [Security.Cryptography.SHA256]::Create()
    $stream = [IO.File]::OpenRead($encryptedFile)
    try { $hash = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '') }
    finally { $stream.Dispose(); $sha.Dispose() }
    [IO.File]::WriteAllText($checksumFile, "$hash  $(Split-Path $encryptedFile -Leaf)`n", [Text.Encoding]::ASCII)

    Write-Host "[3/3] Encrypted production backup saved to: $encryptedFile" -ForegroundColor Green
    Get-ChildItem -LiteralPath $backupDir -Filter 'school_saas_prod_*.dump.enc' |
      Sort-Object CreationTime -Descending | Select-Object -Skip 7 | ForEach-Object {
        Remove-Item -LiteralPath $_.FullName -Force
        $oldChecksum = $_.FullName -replace '\.enc$', '.sha256'
        if (Test-Path -LiteralPath $oldChecksum) { Remove-Item -LiteralPath $oldChecksum -Force }
      }
    Write-Host 'Keep the passphrase separately. Restore drills use scripts/restore-db.ps1 against the local Docker PostgreSQL container.' -ForegroundColor Cyan
  } catch {
    foreach ($artifact in $temporaryArtifacts) {
      if (Test-Path -LiteralPath $artifact) { Remove-Item -LiteralPath $artifact -Force -ErrorAction SilentlyContinue }
    }
    throw
  }
} finally {
  foreach ($name in @('PGHOST', 'PGPORT', 'PGUSER', 'PGPASSWORD', 'PGDATABASE', 'PGSSLMODE')) {
    Remove-Item "Env:$name" -ErrorAction SilentlyContinue
  }
  $dbUrl = $null
  $dbPassword = $null
  $encodedDbPassword = $null
  $backupPassphrase = $null
  if ($keyMaterial) { [Array]::Clear($keyMaterial, 0, $keyMaterial.Length) }
  if ($aes) { $aes.Dispose() }
  $rng.Dispose()
  $dbPasswordSecure.Dispose()
  $backupPassphraseSecure.Dispose()
}
