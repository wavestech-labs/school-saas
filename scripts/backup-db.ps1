# Automated Encrypted PostgreSQL Backup Script (Windows / Docker)
param (
  [string]$BackupDir = "backups",
  [string]$Passphrase = $env:BACKUP_PASSPHRASE
)

if (-not $Passphrase) {
  $Passphrase = "default_backup_encryption_passphrase_2026"
}

$RootDir = Split-Path -Parent $PSScriptRoot
$FullBackupDir = Join-Path $RootDir "backups"
if (-not (Test-Path $FullBackupDir)) {
  New-Item -ItemType Directory -Path $FullBackupDir -Force | Out-Null
}

$Timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$DumpFile = Join-Path $FullBackupDir "school_saas_$Timestamp.dump"
$EncryptedFile = "$DumpFile.enc"
$ChecksumFile = "$DumpFile.sha256"

Write-Host "[1/3] Generating custom-format PostgreSQL dump from container..." -ForegroundColor Cyan
docker exec school_saas_postgres pg_dump -U postgres -d school_saas --format=custom --file=/tmp/backup.dump
if ($LASTEXITCODE -ne 0) { throw "pg_dump failed in container" }

docker cp school_saas_postgres:/tmp/backup.dump $DumpFile
docker exec school_saas_postgres rm -f /tmp/backup.dump

Write-Host "[2/3] Encrypting dump using AES-256 (PBKDF2 SHA256)..." -ForegroundColor Cyan
$salt = [byte[]](0x41,0x6e,0x74,0x69,0x67,0x72,0x61,0x76,0x69,0x74,0x79,0x53,0x61,0x61,0x53,0x31)
$derive = New-Object System.Security.Cryptography.Rfc2898DeriveBytes($Passphrase, $salt, 50000, [System.Security.Cryptography.HashAlgorithmName]::SHA256)
$aes = [System.Security.Cryptography.Aes]::Create()
$aes.KeySize = 256
$aes.Key = $derive.GetBytes(32)
$aes.IV = $derive.GetBytes(16)

$inBytes = [System.IO.File]::ReadAllBytes((Resolve-Path $DumpFile))
$encryptor = $aes.CreateEncryptor()
$outBytes = $encryptor.TransformFinalBlock($inBytes, 0, $inBytes.Length)
[System.IO.File]::WriteAllBytes($EncryptedFile, $outBytes)

# Remove unencrypted dump immediately
Remove-Item -Path $DumpFile -Force

Write-Host "[3/3] Generating SHA-256 integrity checksum..." -ForegroundColor Cyan
$hash = (Get-FileHash -Path $EncryptedFile -Algorithm SHA256).Hash
"$hash  $(Split-Path $EncryptedFile -Leaf)" | Out-File -FilePath $ChecksumFile -Encoding utf8

# Manage Retention (Keep last 7 daily backups)
Get-ChildItem -Path $FullBackupDir -Filter "*.enc" | Sort-Object CreationTime -Descending | Select-Object -Skip 7 | ForEach-Object {
  Write-Host "Rotating old backup: $($_.Name)" -ForegroundColor Yellow
  Remove-Item $_.FullName -Force
  $oldChecksum = $_.FullName -replace '\.enc$', '.sha256'
  if (Test-Path $oldChecksum) { Remove-Item $oldChecksum -Force }
}

Write-Host "Encrypted Backup Created: $EncryptedFile (SHA256: $hash)" -ForegroundColor Green
