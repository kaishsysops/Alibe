# Monitoring for deploy.sh (sourced, not run): Uptime Kuma at status.<domain>
# and ntfy at ntfy.<domain> (docker-compose.monitor.yml).
#
# It's its own Compose project. A deploy starts or updates it at the end, and
# only touches it when its settings changed, so it keeps watching (and
# alerting) while Alibe is rebuilt, restarted or broken. If anything here
# fails, the deploy carries on: monitoring never stops Alibe from going out.
#
# Uses deploy.sh's helpers: step_soft, info, warn, env_get, env_set,
# root_domain, https_mode.

M="docker compose -f docker-compose.monitor.yml"
monitor_new_logins=0

# Run early, before Alibe's containers start: they join the shared network.
monitor_prepare() {
  docker network inspect alibe-monitor >/dev/null 2>&1 || docker network create alibe-monitor >/dev/null
  secret() { od -An -N18 -tx1 /dev/urandom | tr -d ' \n'; }
  [ -n "$(env_get KUMA_ADMIN_USER)" ] || env_set KUMA_ADMIN_USER admin
  [ -n "$(env_get KUMA_ADMIN_PASSWORD)" ] || { env_set KUMA_ADMIN_PASSWORD "$(secret)"; monitor_new_logins=1; }
  [ -n "$(env_get NTFY_USER)" ] || env_set NTFY_USER alibe
  [ -n "$(env_get NTFY_PASSWORD)" ] || { env_set NTFY_PASSWORD "$(secret)"; monitor_new_logins=1; }
  [ -n "$(env_get NTFY_TOPIC)" ] || env_set NTFY_TOPIC alibe
  [ -n "$(env_get BACKUP_PUSH_TOKEN)" ] || env_set BACKUP_PUSH_TOKEN "$(secret)"
  env_set BACKUP_PUSH_URL "http://alibe-kuma:3001/api/push/$(env_get BACKUP_PUSH_TOKEN)"
  env_set STATUS_SITE_URL "https://status.$root_domain"
  export MONITOR_DOMAIN=$root_domain
}

monitor_up() { $M up -d --wait kuma ntfy; }

monitor_provision() {
  # The ntfy login for your phone (and Kuma's alerts), kept in step with .env.
  local user
  user=$(env_get NTFY_USER)
  if docker exec alibe-ntfy ntfy user list 2>&1 | grep -q "^user $user "; then
    docker exec -e NTFY_PASSWORD="$(env_get NTFY_PASSWORD)" alibe-ntfy ntfy user change-pass "$user"
  else
    docker exec -e NTFY_PASSWORD="$(env_get NTFY_PASSWORD)" alibe-ntfy ntfy user add --role=admin "$user"
  fi
  $M build -q provision && $M run --rm -T provision
}

# Run after Alibe is up.
monitor_apply() {
  if [ "$https_mode" != traefik ]; then
    info "Monitoring (Uptime Kuma, ntfy) runs behind Traefik; this server uses nginx, so it's skipped."
    return 0
  fi
  step_soft "Starting monitoring (Uptime Kuma and ntfy, separate from Alibe)" monitor_up || return 0
  step_soft "Setting up checks and phone alerts" monitor_provision || true

  local missing=()
  for n in status ntfy; do getent ahosts "$n.$root_domain" >/dev/null 2>&1 || missing+=("$n"); done
  if [ ${#missing[@]} -gt 0 ]; then
    warn "No DNS record yet for: ${missing[*]/%/.$root_domain}"
    info "Cloudflare > $root_domain > DNS > Add record: CNAME, name ${missing[*]}, target $root_domain, Proxied (orange cloud)."
  fi
  if [ "$monitor_new_logins" = 1 ]; then
    cat <<MSG

  ${ORANGE}${B}New monitoring logins${R} (saved in .env)
    Uptime Kuma   https://status.$root_domain
                  user $(env_get KUMA_ADMIN_USER)   password $(env_get KUMA_ADMIN_PASSWORD)
    Phone alerts  install the ntfy app, add server https://ntfy.$root_domain,
                  sign in as $(env_get NTFY_USER) / $(env_get NTFY_PASSWORD), subscribe to "$(env_get NTFY_TOPIC)"

MSG
  fi
}
