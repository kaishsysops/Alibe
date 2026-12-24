# The backup container (docker-compose.prod.yml): Postgres's tools, plus gpg to
# encrypt and rclone to copy each backup off this server (scripts/backup.sh).
FROM postgres:16-alpine
RUN apk add --no-cache gnupg rclone
