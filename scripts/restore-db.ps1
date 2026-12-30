param (
  [string]$EncryptedFile,
  [string]$Passphrase = $env:BACKUP_PASSPHRASE,
  [string]$Database = "school_saas_restore_drill",
  [string]$ContainerName = "school_saas_postgres",
  [switch]$ReplaceTarget,
  [switch]$DropAfterTest
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
$FullBackupDir = Join-Path $RootDir "backups"
if (-not $Passphrase -or $Passphrase.Length -lt 20) {
  throw "Set BACKUP_PASSPHRASE to the backup key with at least 20 characters. No default key is used."
}
if ($Database -notmatch '^[a-z][a-z0-9_]{0,62}$') { throw "Target database name is invalid." }
if ($ContainerName -notmatch '^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$') { throw "Container name is invalid." }
if ($Database -ne "school_saas_restore_drill" -and -not $ReplaceTarget) {
  throw "Restoring over a non-drill database requires the explicit -ReplaceTarget switch."
}
if (-not $EncryptedFile) {
  $latest = Get-ChildItem -LiteralPath $FullBackupDir -Filter "*.dump.enc" | Sort-Object CreationTime -Descending | Select-Object -First 1
  if (-not $latest) { throw "No encrypted backup found in backups/ directory." }
  $EncryptedFile = $latest.FullName
}
$EncryptedFile = (Resolve-Path -LiteralPath $EncryptedFile).Path
$ChecksumFile = $EncryptedFile -replace '\.enc$', '.sha256'
$DecryptedFile = $EncryptedFile -replace '\.enc$', '.restored.dump'
$CipherFile = $EncryptedFile -replace '\.enc$', '.cipher.tmp'
$Magic = [System.Text.Encoding]::ASCII.GetBytes("SSASBKP2")
$HeaderSize = 8 + 4 + 16 + 16
$TagSize = 32
$KeyMaterial = $null
$Aes = $null

try {
  Write-Host "Verifying encrypted backup integrity..." -ForegroundColor Cyan
  if (-not (Test-Path -LiteralPath $ChecksumFile)) { throw "Backup checksum file is missing." }
  $ExpectedHash = (Get-Content -LiteralPath $ChecksumFile -Raw).Trim().Split(" ")[0].ToUpperInvariant()
  $HashAlgorithm = [System.Security.Cryptography.SHA256]::Create()
  $HashStream = [System.IO.File]::OpenRead($EncryptedFile)
  try { $ActualHash = [System.BitConverter]::ToString($HashAlgorithm.ComputeHash($HashStream)).Replace('-', '').ToUpperInvariant() }
  finally { $HashStream.Dispose(); $HashAlgorithm.Dispose() }
  if ($ExpectedHash -ne $ActualHash) { throw "Encrypted backup checksum mismatch." }

  $EncryptedLength = (Get-Item -LiteralPath $EncryptedFile).Length
  if ($EncryptedLength -le ($HeaderSize + $TagSize)) { throw "Encrypted backup is truncated." }
  $Input = [System.IO.File]::OpenRead($EncryptedFile)
  $Reader = [System.IO.BinaryReader]::new($Input)
  try {
    $FileMagic = $Reader.ReadBytes(8)
    if ([System.Convert]::ToBase64String($FileMagic) -ne [System.Convert]::ToBase64String($Magic)) {
      throw "Unsupported or invalid backup format."
    }
    $Iterations = $Reader.ReadInt32()
    if ($Iterations -lt 100000 -or $Iterations -gt 2000000) { throw "Backup key derivation parameters are invalid." }
    $Salt = $Reader.ReadBytes(16)
    $Iv = $Reader.ReadBytes(16)
    if ($Salt.Length -ne 16 -or $Iv.Length -ne 16) { throw "Encrypted backup header is truncated." }
    $CipherLength = $EncryptedLength - $HeaderSize - $TagSize

    $Derive = [System.Security.Cryptography.Rfc2898DeriveBytes]::new(
      $Passphrase, $Salt, $Iterations, [System.Security.Cryptography.HashAlgorithmName]::SHA256
    )
    $KeyMaterial = $Derive.GetBytes(64)
    $Mac = [System.Security.Cryptography.HMACSHA256]::new($KeyMaterial[32..63])
    $Input.Position = 0
    $Remaining = $EncryptedLength - $TagSize
    $Buffer = New-Object byte[] 65536
    while ($Remaining -gt 0) {
      $ToRead = [int][Math]::Min($Buffer.Length, $Remaining)
      $Read = $Input.Read($Buffer, 0, $ToRead)
      if ($Read -le 0) { throw "Encrypted backup ended unexpectedly." }
      [void]$Mac.TransformBlock($Buffer, 0, $Read, $Buffer, 0)
      $Remaining -= $Read
    }
    [void]$Mac.TransformFinalBlock((New-Object byte[] 0), 0, 0)
    $CalculatedTag = $Mac.Hash
    $Mac.Dispose()
    $Input.Position = $EncryptedLength - $TagSize
    $StoredTag = $Reader.ReadBytes($TagSize)
    $Difference = 0
    for ($Index = 0; $Index -lt $TagSize; $Index++) { $Difference = $Difference -bor ($CalculatedTag[$Index] -bxor $StoredTag[$Index]) }
    if ($Difference -ne 0) { throw "Backup authentication failed: wrong key or modified payload." }

    $Input.Position = $HeaderSize
    $CipherOutput = [System.IO.File]::Open($CipherFile, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
    try {
      $Remaining = $CipherLength
      while ($Remaining -gt 0) {
        $ToRead = [int][Math]::Min($Buffer.Length, $Remaining)
        $Read = $Input.Read($Buffer, 0, $ToRead)
        if ($Read -le 0) { throw "Encrypted payload ended unexpectedly." }
        $CipherOutput.Write($Buffer, 0, $Read)
        $Remaining -= $Read
      }
    } finally { $CipherOutput.Dispose() }
  } finally { $Reader.Dispose(); $Input.Dispose() }

  Write-Host "Decrypting backup into a temporary file..." -ForegroundColor Cyan
  $Aes = [System.Security.Cryptography.Aes]::Create()
  $Aes.KeySize = 256
  $Aes.Mode = [System.Security.Cryptography.CipherMode]::CBC
  $Aes.Padding = [System.Security.Cryptography.PaddingMode]::PKCS7
  $Aes.Key = $KeyMaterial[0..31]
  $Aes.IV = $Iv
  $Decryptor = $Aes.CreateDecryptor()
  $CipherInput = [System.IO.File]::OpenRead($CipherFile)
  $PlainOutput = [System.IO.File]::Open($DecryptedFile, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
  try {
    $Crypto = [System.Security.Cryptography.CryptoStream]::new($CipherInput, $Decryptor, [System.Security.Cryptography.CryptoStreamMode]::Read)
    try { $Crypto.CopyTo($PlainOutput) }
    finally { $Crypto.Dispose() }
  } finally { $PlainOutput.Dispose(); $CipherInput.Dispose(); $Decryptor.Dispose() }

  Write-Host "Restoring to isolated database '$Database'..." -ForegroundColor Yellow
  docker exec $ContainerName psql -U postgres -d postgres -c "DROP DATABASE IF EXISTS $Database;"
  if ($LASTEXITCODE -ne 0) { throw "Could not prepare restore database." }
  docker exec $ContainerName psql -U postgres -d postgres -c "CREATE DATABASE $Database;"
  if ($LASTEXITCODE -ne 0) { throw "Could not create restore database." }
  $ContainerRestore = "/tmp/school-saas-restore-$([guid]::NewGuid().ToString('N')).dump"
  docker cp $DecryptedFile "${ContainerName}:$ContainerRestore"
  if ($LASTEXITCODE -ne 0) { throw "Could not copy decrypted dump to PostgreSQL container." }
  docker exec $ContainerName pg_restore -U postgres -d $Database $ContainerRestore --clean --if-exists --no-owner --no-privileges
  if ($LASTEXITCODE -ne 0) { throw "pg_restore failed." }
  docker exec $ContainerName rm -f $ContainerRestore | Out-Null

  $TableCount = docker exec $ContainerName psql -U postgres -d $Database -t -A -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';"
  if ($LASTEXITCODE -ne 0 -or [int]$TableCount -lt 1) { throw "Restored database did not pass the schema audit." }
  Write-Host "Restore verified: $TableCount public tables are present." -ForegroundColor Green

  if ($DropAfterTest) {
    docker exec $ContainerName psql -U postgres -d postgres -c "DROP DATABASE $Database;"
    if ($LASTEXITCODE -ne 0) { throw "Could not drop the temporary restore database." }
  }
} finally {
  foreach ($Artifact in @($DecryptedFile, $CipherFile)) {
    if (Test-Path -LiteralPath $Artifact) { Remove-Item -LiteralPath $Artifact -Force -ErrorAction SilentlyContinue }
  }
  if ($KeyMaterial) { [Array]::Clear($KeyMaterial, 0, $KeyMaterial.Length) }
  if ($Aes) { $Aes.Dispose() }
}
