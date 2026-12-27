#!/usr/bin/env bash
# Builds and installs the SELinux module. Needs selinux-policy-devel and
# policycoreutils-python-utils. Usage: sudo deploy/selinux/build.sh [PORT]
set -euo pipefail
cd "$(dirname "$0")"
port=${1:-8080}
[[ $port =~ ^[0-9]+$ ]] || { echo "invalid port" >&2; exit 1; }
make -f /usr/share/selinux/devel/Makefile warthog.pp
semodule -i warthog.pp
# 8080 already has a type that the module accepts; other ports get our own
semanage port -l | grep -Eq "\\b$port\\b" || semanage port -a -t warthog_port_t -p tcp "$port"
restorecon -Rv /usr/local/bin/warthog /etc/warthog /var/lib/warthog
echo "Done. Restart with: systemctl restart warthog"
