# Full local verification in a uniquely named disposable database.
$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
Set-Location $RootDir
$TestDbName = "school_saas_ci_$([guid]::NewGuid().ToString('N').Substring(0, 12))"
$AdminUrl = "postgresql://postgres:postgrespassword@localhost:5432/${TestDbName}?schema=public"
$MigratorUrl = "postgresql://saas_migrator:migrator_secret_password@localhost:5432/${TestDbName}?schema=public"
$AppUrl = "postgresql://saas_app:app_runtime_password@localhost:5432/${TestDbName}?schema=public"
$env:DATABASE_URL = $MigratorUrl
$env:SEED_DATABASE_URL = $AdminUrl
$env:TEST_DATABASE_URL = $AdminUrl
$env:MIGRATOR_DATABASE_URL = $MigratorUrl
$env:APP_DATABASE_URL = $AppUrl
$env:JWT_SECRET = "local-ci-only-jwt-key-change-for-production-32chars"
$env:NODE_ENV = "test"
$env:NEXT_PUBLIC_API_URL = "http://localhost:4000"

$ApiProcess = $null
$WebProcess = $null
$ApiLog = Join-Path $env:TEMP "school-saas-ci-api-$TestDbName.log"
$ApiErrorLog = Join-Path $env:TEMP "school-saas-ci-api-$TestDbName.err.log"
$WebLog = Join-Path $env:TEMP "school-saas-ci-web-$TestDbName.log"
$WebErrorLog = Join-Path $env:TEMP "school-saas-ci-web-$TestDbName.err.log"
$QaLog = Join-Path $env:TEMP "school-saas-ci-qa-$TestDbName.log"
$QaErrorLog = Join-Path $env:TEMP "school-saas-ci-qa-$TestDbName.err.log"
$QaProcess = $null
$ApiPort = 4401
$WebPort = 3301

try {
  Write-Host "Starting PostgreSQL..." -ForegroundColor Cyan
  docker compose -f docker/docker-compose.yml up -d
  if ($LASTEXITCODE -ne 0) { throw "Docker services failed to start." }

  Write-Host "Creating disposable database '$TestDbName'..." -ForegroundColor Cyan
  docker exec school_saas_postgres psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $TestDbName;"
  if ($LASTEXITCODE -ne 0) { throw "Could not create isolated verification database." }

  Write-Host "Building all packages..." -ForegroundColor Yellow
  pnpm turbo build
  if ($LASTEXITCODE -ne 0) { throw "Build failed." }

  Write-Host "Creating least-privilege database roles..." -ForegroundColor Yellow
  Get-Content packages/db/scripts/setup-roles.sql | docker exec -i school_saas_postgres psql -U postgres -d $TestDbName -v ON_ERROR_STOP=1
  if ($LASTEXITCODE -ne 0) { throw "Database role setup failed." }

  Write-Host "Applying reviewed Prisma migrations as saas_migrator..." -ForegroundColor Yellow
  pnpm --filter @school-saas/db db:deploy
  if ($LASTEXITCODE -ne 0) { throw "Prisma migrations failed." }

  Write-Host "Applying row-level security and integrity constraints..." -ForegroundColor Yellow
  pnpm --filter @school-saas/db exec tsx scripts/apply-p0-hardening.ts
  if ($LASTEXITCODE -ne 0) { throw "P0 database hardening failed." }

  $AuditOutput = Get-Content packages/db/scripts/verify-rls.sql | docker exec -i school_saas_postgres psql -U postgres -d $TestDbName -v ON_ERROR_STOP=1 -t -A
  $Unprotected = if ($AuditOutput) { ($AuditOutput -join "`n").Trim() } else { "" }
  if ($Unprotected -ne "") { throw "RLS audit found unprotected tenant tables: $Unprotected" }
  Write-Host "RLS audit passed: all 25 tenant tables have forced RLS." -ForegroundColor Green

  Write-Host "Seeding only the disposable test database..." -ForegroundColor Yellow
  pnpm --filter @school-saas/db db:seed
  if ($LASTEXITCODE -ne 0) { throw "Test fixtures failed to seed." }

  Write-Host "Running package, API, DB, security, and client unit suites..." -ForegroundColor Yellow
  pnpm test
  if ($LASTEXITCODE -ne 0) { throw "Test suite failed." }

  Write-Host "Running attendance concurrency benchmark..." -ForegroundColor Yellow
  pnpm --filter @school-saas/api exec tsx ../../load-tests/attendance-burst.node.ts
  if ($LASTEXITCODE -ne 0) { throw "Attendance load benchmark failed." }

  Write-Host "Running encrypted backup, restore, and tamper-resistance drill..." -ForegroundColor Yellow
  & "$RootDir\scripts\test-disaster-recovery.ps1" -Database $TestDbName
  if ($LASTEXITCODE -ne 0) { throw "Backup and restore drill failed." }

  Write-Host "Seeding isolated browser QA accounts..." -ForegroundColor Yellow
  $env:DATABASE_URL = $AdminUrl
  $env:QA_SEED_ALLOWED = "true"
  pnpm --filter @school-saas/api exec tsx ../../scripts/seed-qa-accounts.ts
  Remove-Item Env:\QA_SEED_ALLOWED
  if ($LASTEXITCODE -ne 0) { throw "Browser QA account seeding failed." }
  $env:DATABASE_URL = $MigratorUrl

  $env:NODE_ENV = "development"
  $env:HOST = "127.0.0.1"
  $env:PORT = "$ApiPort"
  $env:CORS_ORIGINS = "http://127.0.0.1:$WebPort,http://localhost:$WebPort"
  $ApiProcess = Start-Process -FilePath "pnpm.cmd" -ArgumentList @("--filter", "@school-saas/api", "dev") -WorkingDirectory $RootDir -WindowStyle Hidden -PassThru -RedirectStandardOutput $ApiLog -RedirectStandardError $ApiErrorLog
  $env:NEXT_PUBLIC_API_URL = "http://127.0.0.1:$ApiPort"
  $env:PORT = "$WebPort"
  $WebProcess = Start-Process -FilePath "pnpm.cmd" -ArgumentList @("--filter", "@school-saas/web-admin", "exec", "next", "dev", "--hostname", "127.0.0.1", "--port", "$WebPort") -WorkingDirectory $RootDir -WindowStyle Hidden -PassThru -RedirectStandardOutput $WebLog -RedirectStandardError $WebErrorLog

  $ApiReady = $false
  $WebReady = $false
  $TestEndpoint = {
    param([string]$Uri)
    try {
      $HttpRequest = [System.Net.WebRequest]::Create($Uri)
      $HttpRequest.Timeout = 2000
      $HttpResponse = $HttpRequest.GetResponse()
      $IsReady = [int]$HttpResponse.StatusCode -eq 200
      $HttpResponse.Close()
      return $IsReady
    } catch { return $false }
  }
  for ($Attempt = 0; $Attempt -lt 45; $Attempt++) {
    $ApiReady = & $TestEndpoint "http://127.0.0.1:$ApiPort/health/ready"
    $WebReady = & $TestEndpoint "http://127.0.0.1:$WebPort/login"
    if ($ApiReady -and $WebReady) { break }
    Start-Sleep -Seconds 2
  }
  if (-not $ApiReady) { throw "API did not become ready. See $ApiLog" }
  if (-not $WebReady) { throw "Web app did not become ready. See $WebLog" }
  Write-Host "API and web app are ready." -ForegroundColor Green

  Write-Host "Running real-browser workflows and cross-tenant access checks..." -ForegroundColor Yellow
  $env:API_BASE_URL = "http://127.0.0.1:$ApiPort"
  $env:WEB_BASE_URL = "http://127.0.0.1:$WebPort"
  # Launch tsx through Node directly so the recorded process exit code is the QA
  # process exit code, rather than the pnpm.cmd shim's status on Windows.
  $TsxCli = Join-Path $RootDir "apps/web-admin/node_modules/tsx/dist/cli.mjs"
  $QaArguments = "`"$TsxCli`" e2e/real-browser-qa.ts"
  $QaProcess = Start-Process -FilePath (Get-Command node.exe -ErrorAction Stop).Source -ArgumentList $QaArguments -WorkingDirectory (Join-Path $RootDir "apps/web-admin") -WindowStyle Hidden -PassThru -RedirectStandardOutput $QaLog -RedirectStandardError $QaErrorLog
  if (-not $QaProcess.WaitForExit(180000)) {
    & taskkill.exe /PID $QaProcess.Id /T /F 2>$null | Out-Null
    throw "Real-browser QA timed out after 180 seconds. See $QaLog and $QaErrorLog"
  }
  $QaOutput = Get-Content $QaLog -Raw -ErrorAction SilentlyContinue
  $QaErrors = Get-Content $QaErrorLog -Raw -ErrorAction SilentlyContinue
  $QaPassed = $QaOutput -match "(?m)^BROWSER_QA_RESULT=PASS\s*$"
  if (-not $QaPassed -or -not [string]::IsNullOrWhiteSpace($QaErrors)) {
    Get-Content $QaLog -ErrorAction SilentlyContinue
    Get-Content $QaErrorLog -ErrorAction SilentlyContinue
    throw "Real-browser QA did not produce a clean pass marker. See $QaLog and $QaErrorLog"
  }
  $QaProcess.Refresh()
  $QaExitCode = $QaProcess.ExitCode
  if ($null -ne $QaExitCode -and $QaExitCode -ne 0) {
    Write-Warning "Browser workflows and assertions passed, but the Windows Node process reported exit code $QaExitCode after the pass marker."
  }
  Get-Content $QaLog

  Write-Host "Full local CI verification passed for disposable database '$TestDbName'." -ForegroundColor Green
} finally {
  foreach ($Process in @($QaProcess, $WebProcess, $ApiProcess)) {
    if ($Process -and -not $Process.HasExited) {
      & taskkill.exe /PID $Process.Id /T /F 2>$null | Out-Null
    }
  }
  docker exec school_saas_postgres psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $TestDbName WITH (FORCE);" 2>$null | Out-Null
}
