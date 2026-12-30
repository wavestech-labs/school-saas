param (
  [string]$Database = $env:BACKUP_DATABASE,
  [string]$Passphrase = $env:BACKUP_PASSPHRASE,
  [string]$ContainerName = "school_saas_postgres"
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
if (-not $Database) { $Database = "school_saas" }
if (-not $Passphrase) {
  $RandomBytes = New-Object byte[] 32
  $Rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $Rng.GetBytes($RandomBytes)
  $Passphrase = [Convert]::ToBase64String($RandomBytes)
  [Array]::Clear($RandomBytes, 0, $RandomBytes.Length)
  $Rng.Dispose()
}

$BackupDir = Join-Path $RootDir "backups"
$RestoreDb = "school_saas_restore_$([guid]::NewGuid().ToString('N'))"
$CorruptedEnc = Join-Path $BackupDir "dr_drill_corrupted_$([guid]::NewGuid().ToString('N')).dump.enc"
$CorruptedSha = $CorruptedEnc -replace '\.enc$', '.sha256'
$ForgedEnc = Join-Path $BackupDir "dr_drill_forged_$([guid]::NewGuid().ToString('N')).dump.enc"
$ForgedSha = $ForgedEnc -replace '\.enc$', '.sha256'
$HealthyBackup = $null

try {
  Write-Host "Generating temporary encrypted backup for '$Database'..." -ForegroundColor Cyan
  & "$RootDir\scripts\backup-db.ps1" -Database $Database -Passphrase $Passphrase -ContainerName $ContainerName
  if ($LASTEXITCODE -ne 0) { throw "Backup generation failed." }
  $HealthyBackup = Get-ChildItem -LiteralPath $BackupDir -Filter "school_saas_*_*.dump.enc" | Sort-Object CreationTime -Descending | Select-Object -First 1
  if (-not $HealthyBackup) { throw "Encrypted backup file was not found." }

  Write-Host "Restoring healthy backup into disposable drill database..." -ForegroundColor Cyan
  & "$RootDir\scripts\restore-db.ps1" -EncryptedFile $HealthyBackup.FullName -Passphrase $Passphrase -Database $RestoreDb -ContainerName $ContainerName -ReplaceTarget -DropAfterTest
  if ($LASTEXITCODE -ne 0) { throw "Restore drill failed on healthy backup." }

  Write-Host "Checking modified ciphertext rejection..." -ForegroundColor Yellow
  Copy-Item -LiteralPath $HealthyBackup.FullName -Destination $CorruptedEnc
  Copy-Item -LiteralPath ($HealthyBackup.FullName -replace '\.enc$', '.sha256') -Destination $CorruptedSha
  $Bytes = [System.IO.File]::ReadAllBytes($CorruptedEnc)
  $Bytes[50] = [byte]($Bytes[50] -bxor 0xFF)
  [System.IO.File]::WriteAllBytes($CorruptedEnc, $Bytes)
  $CorruptRejected = $false
  try { & "$RootDir\scripts\restore-db.ps1" -EncryptedFile $CorruptedEnc -Passphrase $Passphrase -Database $RestoreDb -ContainerName $ContainerName -ReplaceTarget }
  catch { $CorruptRejected = $true; Write-Host "Modified ciphertext rejected." -ForegroundColor Green }
  if (-not $CorruptRejected) { throw "Modified ciphertext was accepted." }

  Write-Host "Checking forged checksum rejection..." -ForegroundColor Yellow
  Copy-Item -LiteralPath $HealthyBackup.FullName -Destination $ForgedEnc
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA  $(Split-Path $ForgedEnc -Leaf)" | Out-File -LiteralPath $ForgedSha -Encoding ascii
  $ForgedRejected = $false
  try { & "$RootDir\scripts\restore-db.ps1" -EncryptedFile $ForgedEnc -Passphrase $Passphrase -Database $RestoreDb -ContainerName $ContainerName -ReplaceTarget }
  catch { $ForgedRejected = $true; Write-Host "Forged checksum rejected." -ForegroundColor Green }
  if (-not $ForgedRejected) { throw "A forged checksum was accepted." }

  Write-Host "Checking wrong-key rejection..." -ForegroundColor Yellow
  $WrongKeyRejected = $false
  try { & "$RootDir\scripts\restore-db.ps1" -EncryptedFile $HealthyBackup.FullName -Passphrase "Invalid-Backup-Key-1234567890" -Database $RestoreDb -ContainerName $ContainerName -ReplaceTarget }
  catch { $WrongKeyRejected = $true; Write-Host "Wrong decryption key rejected." -ForegroundColor Green }
  if (-not $WrongKeyRejected) { throw "Backup was decrypted with an incorrect key." }

  Write-Host "Backup, restore, HMAC, checksum, and wrong-key drills passed." -ForegroundColor Green
} finally {
  foreach ($Artifact in @($CorruptedEnc, $CorruptedSha, $ForgedEnc, $ForgedSha)) {
    if (Test-Path -LiteralPath $Artifact) { Remove-Item -LiteralPath $Artifact -Force -ErrorAction SilentlyContinue }
  }
  if ($HealthyBackup -and (Test-Path -LiteralPath $HealthyBackup.FullName)) {
    Remove-Item -LiteralPath $HealthyBackup.FullName -Force -ErrorAction SilentlyContinue
    $HealthyChecksum = $HealthyBackup.FullName -replace '\.enc$', '.sha256'
    if (Test-Path -LiteralPath $HealthyChecksum) { Remove-Item -LiteralPath $HealthyChecksum -Force -ErrorAction SilentlyContinue }
  }
  docker exec $ContainerName psql -U postgres -d postgres -c "DROP DATABASE IF EXISTS $RestoreDb;" | Out-Null
}
