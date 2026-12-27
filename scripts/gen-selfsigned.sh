#!/usr/bin/env bash
# Creates a private CA and a TLS certificate for Warthog.
#
# Usage: scripts/gen-selfsigned.sh [-o DIR] [-n NAME]... [-i IP]... [-D DAYS]
#   -o DIR   output directory         (default ./certs)
#   -n NAME  DNS name, repeatable     (default localhost and this host's name)
#   -i IP    IP address, repeatable   (default 127.0.0.1 and ::1)
#   -D DAYS  validity                 (default 397, the longest browsers accept)
#
# An existing CA in DIR is reused, so devices that trust it keep doing so.
set -euo pipefail
dir=./certs days=397 names=() ips=()
while getopts "o:n:i:D:h" o; do
  case "$o" in
    o) dir=$OPTARG ;; n) names+=("$OPTARG") ;; i) ips+=("$OPTARG") ;; D) days=$OPTARG ;;
    *) sed -n '2,11p' "$0"; exit 1 ;;
  esac
done
command -v openssl >/dev/null || { echo "openssl is required" >&2; exit 1; }
[[ $days =~ ^[0-9]+$ ]] || { echo "-D must be a number" >&2; exit 1; }
[ ${#names[@]} -gt 0 ] || names=(localhost "$(hostname)")
[ ${#ips[@]} -gt 0 ] || ips=(127.0.0.1 ::1)
san=
for n in "${names[@]}"; do [[ $n =~ ^(\*\.)?[A-Za-z0-9.-]+$ ]] || { echo "invalid name: $n" >&2; exit 1; }; san+="DNS:$n,"; done
for i in "${ips[@]}"; do [[ $i =~ ^[0-9A-Fa-f:.]+$ ]] || { echo "invalid address: $i" >&2; exit 1; }; san+="IP:$i,"; done

umask 077
mkdir -p "$dir"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
key() { openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$1"; }
if [ -s "$dir/ca.pem" ] && [ -s "$dir/ca.key" ]; then
  echo "Reusing the CA in $dir"
else
  key "$dir/ca.key"
  openssl req -x509 -new -key "$dir/ca.key" -sha256 -days 3650 -subj "/CN=Warthog local CA" \
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" -addext "keyUsage=critical,keyCertSign,cRLSign" -out "$dir/ca.pem"
fi
key "$tmp/key.pem"
openssl req -new -key "$tmp/key.pem" -subj "/CN=${names[0]}" -out "$tmp/req.csr"
cat > "$tmp/ext.cnf" <<EXT
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature
extendedKeyUsage=serverAuth
subjectAltName=${san%,}
EXT
openssl x509 -req -in "$tmp/req.csr" -CA "$dir/ca.pem" -CAkey "$dir/ca.key" -set_serial "0x$(openssl rand -hex 16)" \
  -days "$days" -sha256 -extfile "$tmp/ext.cnf" -out "$tmp/cert.pem" 2>/dev/null
cat "$tmp/cert.pem" "$dir/ca.pem" > "$dir/fullchain.pem.new"
cp "$tmp/key.pem" "$dir/privkey.pem.new"
chmod 644 "$dir/fullchain.pem.new" "$dir/ca.pem"; chmod 640 "$dir/privkey.pem.new"
if [ "$(id -u)" -eq 0 ] && getent group warthog >/dev/null 2>&1; then chgrp warthog "$dir" "$dir/privkey.pem.new"; chmod 750 "$dir"; fi
mv -f "$dir/fullchain.pem.new" "$dir/fullchain.pem"; mv -f "$dir/privkey.pem.new" "$dir/privkey.pem"
cat <<MSG
Created for ${san%,}
Start: warthog -tls-cert $dir/fullchain.pem -tls-key $dir/privkey.pem
Import $dir/ca.pem into the browser or phone to get rid of the warning. Keep $dir/ca.key to yourself.
MSG
