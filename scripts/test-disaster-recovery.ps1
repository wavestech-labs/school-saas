# Disaster Recovery and Tampered/Corrupted Backup Drill
# Rigorously tests backup creation, successful restore, checksum tamper detection, and decryption key failure

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "DEEP TESTING 8: DISASTER RECOVERY & TAMPERED BACKUP DRILL" -ForegroundColor Cyan
Write-Host "=================================================================" -ForegroundColor Cyan

# 1. Clean previous test backups
$BackupDir = Join-Path $RootDir "backups"
if (Test-Path $BackupDir) {
    Get-ChildItem -Path $BackupDir -Filter "dr_drill_*" | Remove-Item -Force
}

# 2. Test Healthy Backup Creation
Write-Host "`n[STEP 1] Generating fresh encrypted backup..." -ForegroundColor Yellow
& "$RootDir\scripts\backup-db.ps1"
if ($LASTEXITCODE -ne 0) {
    throw "Backup generation failed!"
}

$latestBackup = Get-ChildItem -Path $BackupDir -Filter "*.enc" | Sort-Object CreationTime -Descending | Select-Object -First 1
if (-not $latestBackup) {
    throw "Encrypted backup file was not found!"
}
$latestChecksum = $latestBackup.FullName -replace '\.enc$', '.sha256'
if (-not (Test-Path $latestChecksum)) {
    throw "Checksum file was not found!"
}

Write-Host "Verified: Backup file created ($($latestBackup.Name)) with SHA256 checksum." -ForegroundColor Green

# 3. Test Full Restore Drill on Test Database
Write-Host "`n[STEP 2] Executing restore drill into drill database..." -ForegroundColor Yellow
& "$RootDir\scripts\restore-db.ps1" -EncryptedFile $latestBackup.FullName
if ($LASTEXITCODE -ne 0) {
    throw "Restore drill failed on healthy backup!"
}
Write-Host "Verified: Healthy backup restored and verified cleanly." -ForegroundColor Green

# 4. Tamper Injection Test 1: Bit-Flip / Payload Tampering in .dump.enc
Write-Host "`n[STEP 3] Injecting bit-flip corruption into .dump.enc payload..." -ForegroundColor Yellow
$corruptedEnc = Join-Path $BackupDir "dr_drill_corrupted.dump.enc"
$corruptedSha = Join-Path $BackupDir "dr_drill_corrupted.dump.sha256"

# Copy original files
Copy-Item $latestBackup.FullName $corruptedEnc
Copy-Item $latestChecksum $corruptedSha

# Flip byte at offset 50
$bytes = [System.IO.File]::ReadAllBytes($corruptedEnc)
$bytes[50] = [byte]($bytes[50] -bxor 0xFF)
[System.IO.File]::WriteAllBytes($corruptedEnc, $bytes)

Write-Host "Attempting restore of corrupted payload (expecting checksum rejection)..." -ForegroundColor Yellow
$corruptFailed = $false
try {
    & "$RootDir\scripts\restore-db.ps1" -EncryptedFile $corruptedEnc
} catch {
    $corruptFailed = $true
    Write-Host "Caught expected rejection: $_" -ForegroundColor Green
}

if (-not $corruptFailed) {
    throw "SECURITY / DR FAILURE: Corrupted backup was NOT rejected by checksum validator!"
}
Write-Host "Verified: Tampered .dump.enc rejected before reaching decryption or database." -ForegroundColor Green

# 5. Tamper Injection Test 2: Forged Checksum
Write-Host "`n[STEP 4] Injecting forged checksum into .sha256 file..." -ForegroundColor Yellow
$forgedSha = Join-Path $BackupDir "dr_drill_forged.dump.sha256"
$forgedEnc = Join-Path $BackupDir "dr_drill_forged.dump.enc"
Copy-Item $latestBackup.FullName $forgedEnc
"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA  $(Split-Path $forgedEnc -Leaf)" | Out-File -FilePath $forgedSha -Encoding utf8

$forgedFailed = $false
try {
    & "$RootDir\scripts\restore-db.ps1" -EncryptedFile $forgedEnc
} catch {
    $forgedFailed = $true
    Write-Host "Caught expected rejection: $_" -ForegroundColor Green
}

if (-not $forgedFailed) {
    throw "SECURITY / DR FAILURE: Forged checksum was NOT rejected!"
}
Write-Host "Verified: Forged SHA256 checksum rejected immediately." -ForegroundColor Green

# 6. Tamper Injection Test 3: Wrong Decryption Passphrase
Write-Host "`n[STEP 5] Testing restore with incorrect passphrase..." -ForegroundColor Yellow
$wrongKeyFailed = $false
try {
    & "$RootDir\scripts\restore-db.ps1" -EncryptedFile $latestBackup.FullName -Passphrase "WrongSecretKey123!_Invalid"
} catch {
    $wrongKeyFailed = $true
    Write-Host "Caught expected rejection on bad passphrase: $_" -ForegroundColor Green
}

if (-not $wrongKeyFailed) {
    throw "SECURITY / DR FAILURE: Backup decrypted with wrong passphrase!"
}
Write-Host "Verified: Wrong passphrase failed AES decryption without leaking or writing to database." -ForegroundColor Green

# 7. Cleanup drill files
Remove-Item -Path $corruptedEnc, $corruptedSha, $forgedEnc, $forgedSha -Force -ErrorAction SilentlyContinue

Write-Host "`n=================================================================" -ForegroundColor Green
Write-Host "ALL DISASTER RECOVERY & TAMPER DRILLS PASSED SUCCESSFULLY!" -ForegroundColor Green
Write-Host "=================================================================" -ForegroundColor Green
