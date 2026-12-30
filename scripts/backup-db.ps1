param (
  [string]$Database = $env:BACKUP_DATABASE,
  [string]$BackupDir = "backups",
  [string]$Passphrase = $env:BACKUP_PASSPHRASE,
  [string]$ContainerName = "school_saas_postgres"
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
if (-not $Database) { $Database = "school_saas" }
if ($Database -notmatch '^[a-z][a-z0-9_]{0,62}$') { throw "Database name is invalid." }
if ($ContainerName -notmatch '^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$') { throw "Container name is invalid." }
if (-not $Passphrase -or $Passphrase.Length -lt 20) {
  throw "Set BACKUP_PASSPHRASE to a unique secret with at least 20 characters. No default key is used."
}

$FullBackupDir = if ([System.IO.Path]::IsPathRooted($BackupDir)) { $BackupDir } else { Join-Path $RootDir $BackupDir }
if (-not (Test-Path -LiteralPath $FullBackupDir)) {
  New-Item -ItemType Directory -Path $FullBackupDir -Force | Out-Null
}
$Timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$DumpFile = Join-Path $FullBackupDir "school_saas_${Database}_${Timestamp}.dump"
$EncryptedFile = "$DumpFile.enc"
$ChecksumFile = "$DumpFile.sha256"
$ContainerDump = "/tmp/school-saas-backup-$([guid]::NewGuid().ToString('N')).dump"
$Salt = New-Object byte[] 16
$Iv = New-Object byte[] 16
$Rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$Rng.GetBytes($Salt)
$Rng.GetBytes($Iv)
$Iterations = 600000
$Magic = [System.Text.Encoding]::ASCII.GetBytes("SSASBKP2")
$TemporaryArtifacts = @($DumpFile, $EncryptedFile, $ChecksumFile)

try {
  Write-Host "[1/3] Dumping PostgreSQL database '$Database'..." -ForegroundColor Cyan
  docker exec $ContainerName pg_dump -U postgres -d $Database --format=custom --file=$ContainerDump
  if ($LASTEXITCODE -ne 0) { throw "pg_dump failed in container" }
  docker cp "${ContainerName}:$ContainerDump" $DumpFile
  if ($LASTEXITCODE -ne 0) { throw "Could not copy database dump from PostgreSQL container" }

  Write-Host "[2/3] Encrypting with AES-256-CBC and an authenticated HMAC-SHA256 envelope..." -ForegroundColor Cyan
  $Derive = [System.Security.Cryptography.Rfc2898DeriveBytes]::new(
    $Passphrase, $Salt, $Iterations, [System.Security.Cryptography.HashAlgorithmName]::SHA256
  )
  $KeyMaterial = $Derive.GetBytes(64)
  $Aes = [System.Security.Cryptography.Aes]::Create()
  $Aes.KeySize = 256
  $Aes.Mode = [System.Security.Cryptography.CipherMode]::CBC
  $Aes.Padding = [System.Security.Cryptography.PaddingMode]::PKCS7
  $Aes.Key = $KeyMaterial[0..31]
  $Aes.IV = $Iv

  $Output = [System.IO.File]::Open($EncryptedFile, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
  try {
    $Output.Write($Magic, 0, $Magic.Length)
    $IterationBytes = [System.BitConverter]::GetBytes([int]$Iterations)
    $Output.Write($IterationBytes, 0, $IterationBytes.Length)
    $Output.Write($Salt, 0, $Salt.Length)
    $Output.Write($Iv, 0, $Iv.Length)
    $Encryptor = $Aes.CreateEncryptor()
    $Crypto = [System.Security.Cryptography.CryptoStream]::new($Output, $Encryptor, [System.Security.Cryptography.CryptoStreamMode]::Write, $true)
    $Input = [System.IO.File]::OpenRead($DumpFile)
    try { $Input.CopyTo($Crypto); $Crypto.FlushFinalBlock() }
    finally { $Input.Dispose(); $Crypto.Dispose(); $Encryptor.Dispose() }
  } finally { $Output.Dispose() }

  $Mac = [System.Security.Cryptography.HMACSHA256]::new($KeyMaterial[32..63])
  $AuthenticatedInput = [System.IO.File]::OpenRead($EncryptedFile)
  try { $Tag = $Mac.ComputeHash($AuthenticatedInput) }
  finally { $AuthenticatedInput.Dispose(); $Mac.Dispose() }
  $AppendTag = [System.IO.File]::Open($EncryptedFile, [System.IO.FileMode]::Append, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
  try { $AppendTag.Write($Tag, 0, $Tag.Length) }
  finally { $AppendTag.Dispose() }

  Remove-Item -LiteralPath $DumpFile -Force
  $HashAlgorithm = [System.Security.Cryptography.SHA256]::Create()
  $HashStream = [System.IO.File]::OpenRead($EncryptedFile)
  try { $Hash = [System.BitConverter]::ToString($HashAlgorithm.ComputeHash($HashStream)).Replace('-', '') }
  finally { $HashStream.Dispose(); $HashAlgorithm.Dispose() }
  [System.IO.File]::WriteAllText($ChecksumFile, "$Hash  $(Split-Path $EncryptedFile -Leaf)`n", [System.Text.Encoding]::ASCII)

  Write-Host "[3/3] Encrypted backup and checksum written to '$EncryptedFile'." -ForegroundColor Green
  Get-ChildItem -LiteralPath $FullBackupDir -Filter "school_saas_*_*.dump.enc" |
    Sort-Object CreationTime -Descending | Select-Object -Skip 7 | ForEach-Object {
      Remove-Item -LiteralPath $_.FullName -Force
      $OldChecksum = $_.FullName -replace '\.enc$', '.sha256'
      if (Test-Path -LiteralPath $OldChecksum) { Remove-Item -LiteralPath $OldChecksum -Force }
    }
  Write-Host "Encrypted backup completed (AES-256-CBC, PBKDF2-SHA256/$Iterations, random salt/IV, HMAC-SHA256)." -ForegroundColor Green
} catch {
  foreach ($Artifact in $TemporaryArtifacts) {
    if (Test-Path -LiteralPath $Artifact) { Remove-Item -LiteralPath $Artifact -Force -ErrorAction SilentlyContinue }
  }
  throw
} finally {
  docker exec $ContainerName rm -f $ContainerDump | Out-Null
  $Rng.Dispose()
  if ($KeyMaterial) { [Array]::Clear($KeyMaterial, 0, $KeyMaterial.Length) }
  if ($Aes) { $Aes.Dispose() }
}
