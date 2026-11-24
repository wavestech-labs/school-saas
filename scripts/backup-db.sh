#!/usr/bin/env bash
# Automated Encrypted PostgreSQL Backup Script (Linux / POSIX)
set -euo pipefail

BACKUP_DIR="${1:-backups}"
PASSPHRASE="${BACKUP_PASSPHRASE:-default_backup_encryption_passphrase_2026}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
DUMP_FILE="${BACKUP_DIR}/school_saas_${TIMESTAMP}.dump"
ENCRYPTED_FILE="${DUMP_FILE}.enc"
CHECKSUM_FILE="${DUMP_FILE}.sha256"

mkdir -p "${BACKUP_DIR}"

echo "[1/3] Generating custom-format PostgreSQL dump from container..."
docker exec school_saas_postgres pg_dump -U postgres -d school_saas --format=custom --file=/tmp/backup.dump
docker cp school_saas_postgres:/tmp/backup.dump "${DUMP_FILE}"
docker exec school_saas_postgres rm -f /tmp/backup.dump

echo "[2/3] Encrypting dump using AES-256-CBC..."
openssl enc -aes-256-cbc -salt -pbkdf2 -iter 100000 -in "${DUMP_FILE}" -out "${ENCRYPTED_FILE}" -k "${PASSPHRASE}"
rm -f "${DUMP_FILE}"

echo "[3/3] Generating SHA-256 checksum..."
sha256sum "${ENCRYPTED_FILE}" > "${CHECKSUM_FILE}"

# Rotate backups: retain latest 7
find "${BACKUP_DIR}" -name "*.enc" -type f | sort -r | tail -n +8 | xargs -r rm -f
find "${BACKUP_DIR}" -name "*.sha256" -type f | sort -r | tail -n +8 | xargs -r rm -f

echo "Backup created successfully: ${ENCRYPTED_FILE}"
