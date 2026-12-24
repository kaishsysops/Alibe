#!/bin/sh
# Runs inside the `backup` container (docker-compose.prod.yml): once at start,
# then every 24 hours. Database dumps are kept 14 days, photo archives 3 days.
# Restore a dump with:  ./scripts/restore.sh backups/db-YYYYMMDD-HHMM.dump
#
# Off-site copy: when BACKUP_S3_BUCKET is set in .env, each backup is also
# encrypted (gpg, AES-256, with BACKUP_PASSPHRASE) and copied to that bucket
# (any S3-compatible storage: Cloudflare R2, Backblaze B2, AWS S3), kept 30
# days there. If this server is lost, the backups aren't. Get one back with:
#   gpg --batch --passphrase 'BACKUP_PASSPHRASE' -d db-....dump.gpg > db.dump
set -u
KEEP_DB_DAYS=${KEEP_DB_DAYS:-14}
KEEP_FILES_DAYS=${KEEP_FILES_DAYS:-3}
mkdir -p /backups

# Tells Uptime Kuma how it went (docker-compose.monitor.yml); 25 hours of
# silence also counts as down there.
check_in() {
  [ -n "${BACKUP_PUSH_URL:-}" ] || return 0
  wget -q -T 10 -O /dev/null "$BACKUP_PUSH_URL?status=$1&msg=$2" 2>/dev/null || echo "$(date) couldn't reach Uptime Kuma"
}

# rclone settings from the environment: the remote is called "offsite".
export RCLONE_CONFIG=/dev/null
export RCLONE_CONFIG_OFFSITE_TYPE=s3
export RCLONE_CONFIG_OFFSITE_PROVIDER=Other
export RCLONE_CONFIG_OFFSITE_ENDPOINT="${BACKUP_S3_ENDPOINT:-}"
export RCLONE_CONFIG_OFFSITE_ACCESS_KEY_ID="${BACKUP_S3_ACCESS_KEY:-}"
export RCLONE_CONFIG_OFFSITE_SECRET_ACCESS_KEY="${BACKUP_S3_SECRET_KEY:-}"
export RCLONE_CONFIG_OFFSITE_REGION="${BACKUP_S3_REGION:-auto}"
export RCLONE_CONFIG_OFFSITE_NO_CHECK_BUCKET=true
OFFSITE="offsite:${BACKUP_S3_BUCKET:-}/alibe"

# Encrypts one finished backup and copies it off the server; the encrypted
# file never stays here.
send_offsite() {
  [ -n "${BACKUP_S3_BUCKET:-}" ] || return 0
  [ -n "${BACKUP_PASSPHRASE:-}" ] || { echo "$(date) OFF-SITE SKIPPED: no BACKUP_PASSPHRASE"; return 1; }
  enc="/tmp/$(basename "$1").gpg"
  printf '%s' "$BACKUP_PASSPHRASE" | gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 0 \
    --symmetric --cipher-algo AES256 -o "$enc" "$1" \
    && rclone copyto --s3-no-check-bucket "$enc" "$OFFSITE/$(basename "$enc")"
  rc=$?
  rm -f "$enc"
  [ "$rc" = 0 ] && echo "$(date) off-site copy ok: $(basename "$enc")" || echo "$(date) OFF-SITE COPY FAILED: $(basename "$1")"
  return "$rc"
}

while true; do
  ts=$(date +%Y%m%d-%H%M)
  ok=1
  if pg_dump -h postgres -U alibe -d alibe -Fc -f "/backups/db-$ts.dump.part"; then
    mv "/backups/db-$ts.dump.part" "/backups/db-$ts.dump"
    echo "$(date) database backup ok: db-$ts.dump"
  else
    rm -f "/backups/db-$ts.dump.part"
    echo "$(date) DATABASE BACKUP FAILED"
    ok=0
  fi
  if tar -czf "/backups/files-$ts.tar.gz.part" -C / uploads private; then
    mv "/backups/files-$ts.tar.gz.part" "/backups/files-$ts.tar.gz"
    echo "$(date) photo backup ok: files-$ts.tar.gz"
  else
    rm -f "/backups/files-$ts.tar.gz.part"
    echo "$(date) PHOTO BACKUP FAILED"
    ok=0
  fi
  where="this%20server%20only"
  if [ "$ok" = 1 ] && [ -n "${BACKUP_S3_BUCKET:-}" ]; then
    if send_offsite "/backups/db-$ts.dump" && send_offsite "/backups/files-$ts.tar.gz"; then
      where="this%20server%20and%20off-site"
      rclone delete --min-age 30d "$OFFSITE" 2>/dev/null || true
    else
      ok=0
    fi
  fi
  db_size=$(du -h "/backups/db-$ts.dump" 2>/dev/null | cut -f1)
  files_size=$(du -h "/backups/files-$ts.tar.gz" 2>/dev/null | cut -f1)
  if [ "$ok" = 1 ]; then
    check_in up "OK%3A%20database%20${db_size}%2C%20photos%20${files_size}%2C%20on%20${where}"
  else
    check_in down "Backup%20failed%2C%20see%20docker%20logs%20alibe-backup"
  fi
  find /backups -name 'db-*.dump' -mtime +"$KEEP_DB_DAYS" -delete
  find /backups -name 'files-*.tar.gz' -mtime +"$KEEP_FILES_DAYS" -delete
  sleep 86400
done
