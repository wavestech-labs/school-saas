#!/usr/bin/env bash
# Automated Encrypted PostgreSQL Restore Drill Script (Linux / POSIX)
set -euo pipefail

BACKUP_DIR="${1:-backups}"
PASSPHRASE="${BACKUP_PASSPHRASE:-default_backup_encryption_passphrase_2026}"

LATEST_ENC=$(find "${BACKUP_DIR}" -name "*.enc" -type f | sort -r | head -n 1)
if [[ -z "${LATEST_ENC}" ]]; then
  echo "No encrypted backup found in ${BACKUP_DIR}"
  exit 1
fi

echo "Verifying backup: ${LATEST_ENC}"
CHECKSUM_FILE="${LATEST_ENC%.enc}.sha256"
if [[ -f "${CHECKSUM_FILE}" ]]; then
  echo "[1/3] Verifying SHA-256 checksum..."
  sha256sum -c "${CHECKSUM_FILE}"
fi

DECRYPTED_FILE="${LATEST_ENC%.enc}.restored.dump"
echo "[2/3] Decrypting backup..."
openssl enc -d -aes-256-cbc -salt -pbkdf2 -iter 100000 -in "${LATEST_ENC}" -out "${DECRYPTED_FILE}" -k "${PASSPHRASE}"

echo "[3/3] Performing test restore drill..."
docker exec -i school_saas_postgres psql -U postgres -c "DROP DATABASE IF EXISTS school_saas_restore_drill;"
docker exec -i school_saas_postgres psql -U postgres -c "CREATE DATABASE school_saas_restore_drill;"
docker cp "${DECRYPTED_FILE}" school_saas_postgres:/tmp/restore.dump
docker exec -i school_saas_postgres pg_restore -U postgres -d school_saas_restore_drill /tmp/restore.dump --clean --if-exists --no-owner --no-privileges
docker exec -i school_saas_postgres rm -f /tmp/restore.dump
rm -f "${DECRYPTED_FILE}"

TABLE_COUNT=$(docker exec -i school_saas_postgres psql -U postgres -d school_saas_restore_drill -t -A -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';")
echo "Restore Drill Verified: ${TABLE_COUNT} tables verified."
docker exec -i school_saas_postgres psql -U postgres -c "DROP DATABASE school_saas_restore_drill;"
echo "Restore Drill Passed Successfully!"
