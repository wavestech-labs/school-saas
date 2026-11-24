# Automated Encrypted PostgreSQL Restore Drill Script (Windows / Docker)
param (
  [string]$EncryptedFile,
  [string]$Passphrase = $env:BACKUP_PASSPHRASE
)

if (-not $Passphrase) {
  $Passphrase = "default_backup_encryption_passphrase_2026"
}

$RootDir = Split-Path -Parent $PSScriptRoot
$FullBackupDir = Join-Path $RootDir "backups"

if (-not $EncryptedFile) {
  # Pick the latest backup
  $latest = Get-ChildItem -Path $FullBackupDir -Filter "*.enc" | Sort-Object CreationTime -Descending | Select-Object -First 1
  if (-not $latest) {
    throw "No encrypted backup found in backups/ directory."
  }
  $EncryptedFile = $latest.FullName
}

Write-Host "Starting Restore Verification Drill for: $EncryptedFile" -ForegroundColor Cyan

$ChecksumFile = $EncryptedFile -replace '\.enc$', '.sha256'
if (Test-Path $ChecksumFile) {
  Write-Host "[1/3] Verifying SHA-256 integrity checksum..." -ForegroundColor Yellow
  $expectedHash = (Get-Content $ChecksumFile).Split(" ")[0].Trim().ToUpper()
  $actualHash = (Get-FileHash -Path $EncryptedFile -Algorithm SHA256).Hash.ToUpper()

  if ($expectedHash -ne $actualHash) {
    throw "INTEGRITY CORRUPTED: Checksum mismatch! Expected $expectedHash, got $actualHash"
  }
  Write-Host "Integrity Check Passed!" -ForegroundColor Green
}

$DecryptedFile = $EncryptedFile -replace '\.enc$', '.restored.dump'

Write-Host "[2/3] Decrypting AES-256 backup..." -ForegroundColor Yellow
$salt = [byte[]](0x41,0x6e,0x74,0x69,0x67,0x72,0x61,0x76,0x69,0x74,0x79,0x53,0x61,0x61,0x53,0x31)
$derive = New-Object System.Security.Cryptography.Rfc2898DeriveBytes($Passphrase, $salt, 50000, [System.Security.Cryptography.HashAlgorithmName]::SHA256)
$aes = [System.Security.Cryptography.Aes]::Create()
$aes.KeySize = 256
$aes.Key = $derive.GetBytes(32)
$aes.IV = $derive.GetBytes(16)

$inBytes = [System.IO.File]::ReadAllBytes((Resolve-Path $EncryptedFile))
$decryptor = $aes.CreateDecryptor()
$outBytes = $decryptor.TransformFinalBlock($inBytes, 0, $inBytes.Length)
[System.IO.File]::WriteAllBytes($DecryptedFile, $outBytes)

Write-Host "[3/3] Testing restore integrity in PostgreSQL test database..." -ForegroundColor Yellow
docker exec -i school_saas_postgres psql -U postgres -c "DROP DATABASE IF EXISTS school_saas_restore_drill;"
docker exec -i school_saas_postgres psql -U postgres -c "CREATE DATABASE school_saas_restore_drill;"
docker cp $DecryptedFile school_saas_postgres:/tmp/restore.dump
docker exec -i school_saas_postgres pg_restore -U postgres -d school_saas_restore_drill /tmp/restore.dump --clean --if-exists --no-owner --no-privileges
docker exec -i school_saas_postgres rm -f /tmp/restore.dump

# Cleanup decrypted dump on disk
Remove-Item -Path $DecryptedFile -Force

# Audit restore database
$tableCount = docker exec -i school_saas_postgres psql -U postgres -d school_saas_restore_drill -t -A -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';"
Write-Host "Restore Drill Verified: $tableCount tables successfully restored in 'school_saas_restore_drill'." -ForegroundColor Green

# Drop drill database
docker exec -i school_saas_postgres psql -U postgres -c "DROP DATABASE school_saas_restore_drill;"
Write-Host "Restore Drill Completed Successfully!" -ForegroundColor Green
