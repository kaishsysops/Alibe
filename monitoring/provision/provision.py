"""Sets up Uptime Kuma for Alibe (run by deploy.sh; safe to run again).

Makes Kuma's login on first run, the phone alert through ntfy (and an email
alert when ALERT_EMAIL is set), every monitor, and the private status page
that Alibe's admin site reads. Monitors are matched by name: a name in
MONITORS is created or brought back in step, anything else you add in Kuma
yourself is left alone.
"""

import inspect
import os
import sys
import time

from uptime_kuma_api import MonitorType, NotificationType, UptimeKumaApi

env = os.environ.get
DOMAIN = env("DOMAIN", "alibe.online")
SITE = f"https://{DOMAIN}"
SLUG = "alibe"

# Retries before an alert, so one slow answer doesn't wake anyone up.
HTTP = dict(interval=60, retryInterval=30, maxretries=2, timeout=20)

MONITORS = [
    dict(type=MonitorType.HTTP, name="Website", url=f"{SITE}/", **HTTP),
    # /status answers 503 when the database is down.
    dict(type=MonitorType.HTTP, name="API and database", url=f"{SITE}/api/status", **HTTP),
    dict(type=MonitorType.JSON_QUERY, name="Sign-in emails", url=f"{SITE}/api/status",
         jsonPath="signInEmail.ok", expectedValue="true", **HTTP),
    dict(type=MonitorType.HTTP, name="Admin site", url=f"https://admin.{DOMAIN}/", **HTTP),
    dict(type=MonitorType.HTTP, name="Staff portal", url=f"https://portal.{DOMAIN}/", **HTTP),
    # Straight to the app container, skipping Cloudflare: when "Website" is
    # down but this is up, the problem is Cloudflare or Traefik, not Alibe.
    dict(type=MonitorType.HTTP, name="App server (direct)", url="http://alibe-web/api/health", **HTTP),
    dict(type=MonitorType.HTTP, name="Phone alerts (ntfy)", url="http://alibe-ntfy/v1/health", **HTTP),
]

if env("BACKUP_PUSH_TOKEN"):
    # The backup container checks in after each daily backup; silence for 25
    # hours, or a check-in saying it failed, means backups have stopped.
    MONITORS.append(dict(type=MonitorType.PUSH, name="Daily backup", pushToken=env("BACKUP_PUSH_TOKEN"),
                         interval=25 * 3600, retryInterval=3600, maxretries=0))


def connect():
    # Kuma takes a few seconds to start answering after its container starts.
    for attempt in range(30):
        try:
            return UptimeKumaApi(env("KUMA_URL"), timeout=30, wait_events=0.5)
        except Exception as e:  # noqa: BLE001
            if attempt == 29:
                raise SystemExit(f"Couldn't reach Uptime Kuma at {env('KUMA_URL')}: {e}")
            time.sleep(2)


def upsert_notification(api, name, fields):
    existing = next((n for n in api.get_notifications() if n["name"] == name), None)
    fields = dict(name=name, isDefault=True, applyExisting=True, **fields)
    if existing:
        api.edit_notification(existing["id"], **fields)
        return existing["id"]
    return api.add_notification(**fields)["id"]


def main():
    api = connect()
    user, password = env("KUMA_USER"), env("KUMA_PASSWORD")
    if api.need_setup():
        api.setup(user, password)
        print(f"Created Kuma's login: {user}")
    try:
        api.login(user, password)
    except Exception:  # noqa: BLE001
        raise SystemExit(
            "Kuma rejected the login in .env (KUMA_ADMIN_USER / KUMA_ADMIN_PASSWORD). If you changed "
            "the password in Kuma, put the new one in .env too."
        )

    # Links in alerts point at the right address.
    settings = api.get_settings()
    if settings.get("primaryBaseURL") != f"https://status.{DOMAIN}":
        settings["primaryBaseURL"] = f"https://status.{DOMAIN}"
        allowed = inspect.signature(api.set_settings).parameters
        api.set_settings(**{k: v for k, v in settings.items() if k in allowed})

    alerts = [upsert_notification(api, "Phone (ntfy)", dict(
        type=NotificationType.NTFY,
        ntfyserverurl=env("NTFY_URL"),
        ntfytopic=env("NTFY_TOPIC"),
        ntfyPriority=5,
        ntfyAuthenticationMethod="usernamePassword",
        ntfyusername=env("NTFY_USER"),
        ntfypassword=env("NTFY_PASSWORD"),
    ))]
    if env("ALERT_EMAIL") and env("RESEND_API_KEY"):
        alerts.append(upsert_notification(api, "Email", dict(
            type=NotificationType.SMTP,
            smtpHost="smtp.resend.com",
            smtpPort=465,
            smtpSecure=True,
            smtpUsername="resend",
            smtpPassword=env("RESEND_API_KEY"),
            smtpFrom=env("MAIL_FROM"),
            smtpTo=env("ALERT_EMAIL"),
        )))

    have = {m["name"]: m for m in api.get_monitors()}
    ids = []
    for spec in MONITORS:
        spec = dict(spec, notificationIDList=alerts)
        if spec["name"] in have:
            mid = have[spec["name"]]["id"]
            api.edit_monitor(mid, **spec)
        else:
            # The library makes up its own push token on add: set ours after.
            token = spec.pop("pushToken", None)
            mid = api.add_monitor(**spec)["monitorID"]
            if token:
                api.edit_monitor(mid, pushToken=token)
            print(f"Added monitor: {spec['name']}")
        ids.append(mid)

    # The status page Alibe's admin site reads. Kept off the internet by
    # Traefik (docker-compose.monitor.yml), so it isn't public.
    if not any(p["slug"] == SLUG for p in api.get_status_pages()):
        api.add_status_page(SLUG, "Alibe")
    api.save_status_page(
        slug=SLUG,
        title="Alibe",
        published=True,
        showPoweredBy=False,
        publicGroupList=[{"name": "Alibe", "monitorList": [{"id": i} for i in ids]}],
    )
    api.disconnect()
    print(f"Monitoring ready: {len(ids)} monitors, alerts to ntfy topic '{env('NTFY_TOPIC')}'"
          + (" and email" if len(alerts) > 1 else ""))


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception as e:  # noqa: BLE001
        print(f"Monitoring setup failed: {e}", file=sys.stderr)
        sys.exit(1)
