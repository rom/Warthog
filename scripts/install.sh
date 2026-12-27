#!/usr/bin/env bash
# Installs Warthog as a hardened systemd service.
# Usage: sudo scripts/install.sh [--uninstall]     (after "make build")
set -euo pipefail
cd "$(dirname "$0")/.."
[ "$(id -u)" -eq 0 ] || { echo "run as root" >&2; exit 1; }
if [ "${1:-}" = --uninstall ]; then
  systemctl disable --now warthog.service 2>/dev/null || true
  rm -f /etc/systemd/system/warthog.service /usr/local/bin/warthog
  systemctl daemon-reload
  echo "Removed. Kept: /etc/warthog and the high scores in /var/lib/warthog."
  exit 0
fi
[ -x bin/warthog ] || { echo "bin/warthog is missing: run make build first" >&2; exit 1; }
getent passwd warthog >/dev/null || useradd --system --home-dir /var/lib/warthog --no-create-home --shell /usr/sbin/nologin warthog
install -m 0755 bin/warthog /usr/local/bin/warthog
install -d -m 0750 -g warthog /etc/warthog
[ -e /etc/warthog/warthog.json ] || install -m 0640 -g warthog deploy/warthog.json /etc/warthog/warthog.json
install -m 0644 deploy/systemd/warthog.service /etc/systemd/system/warthog.service
command -v restorecon >/dev/null 2>&1 && restorecon -R /usr/local/bin/warthog /etc/warthog || true
systemctl daemon-reload
systemctl enable --now warthog.service
systemctl --no-pager --lines=5 status warthog.service
