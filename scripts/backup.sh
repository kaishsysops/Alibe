#!/bin/sh
# Runs inside the `backup` container (docker-compose.prod.yml): once at start,
# then every 24 hours. Database dumps are kept 14 days, photo archives 3 days.
# Restore a dump with:  ./scripts/restore.sh backups/db-YYYYMMDD-HHMM.dump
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
  if [ "$ok" = 1 ]; then check_in up OK; else check_in down "Backup%20failed%2C%20see%20docker%20logs%20alibe-backup"; fi
  find /backups -name 'db-*.dump' -mtime +"$KEEP_DB_DAYS" -delete
  find /backups -name 'files-*.tar.gz' -mtime +"$KEEP_FILES_DAYS" -delete
  sleep 86400
done
