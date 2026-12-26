#!/usr/bin/env bash
# Sets up nginx and one Let's Encrypt certificate for nosnitch.xyz and app.nosnitch.xyz.
# Run it as root on the server: bash deploy/nginx.sh
#
# Other sites run on the same nginx, so this touches only its own site file and certificate. It is
# safe to run again, for example to load new Cloudflare address ranges. See docs/DEPLOYMENT.md.
set -euo pipefail

DOMAIN=nosnitch.xyz
APP=app.nosnitch.xyz
UPSTREAM=127.0.0.1:4190 # published by compose.yaml
SITE=/etc/nginx/sites-available/$DOMAIN
LINK=/etc/nginx/sites-enabled/$DOMAIN
WEBROOT=/var/www/acme
LETSENCRYPT=/etc/letsencrypt/live/$DOMAIN
# The self-signed certificate that the server uses for unknown host names.
CATCHALL=/etc/nginx/ssl/catch-all

fetched=$(curl -fsS --fail-early --max-time 10 -w '\n' \
  https://www.cloudflare.com/ips-v4 https://www.cloudflare.com/ips-v6)
# Only lines that are an address range may end up in the configuration.
mapfile -t ranges < <(grep -E '^[0-9a-f:.]+/[0-9]+$' <<<"$fetched")
[ "${#ranges[@]}" -ge 10 ] || {
  echo "Cloudflare sent too few address ranges" >&2
  exit 1
}

# Prints the site file. Arguments: certificate, key.
site() {
  cat <<EOF
# Written by deploy/nginx.sh of NoSnitch. Edit the script, not this file.

# 1 when Cloudflare is the one connecting. All sites on this server share these names.
geo \$realip_remote_addr \$nosnitch_from_cloudflare {
    default 0;
$(printf '    %s 1;\n' "${ranges[@]}")
}

server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN $APP;
    server_tokens off;
    access_log off;

    location /.well-known/acme-challenge/ { root $WEBROOT; }
    location / { return 301 https://\$host\$request_uri; }
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name $DOMAIN $APP;
    server_tokens off;
    ssl_certificate     $1;
    ssl_certificate_key $2;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_session_tickets off;

    # No record of visitors. The visitor's address is not read from Cloudflare's headers either, so
    # the error log only ever shows an address of Cloudflare.
    access_log off;

    if (\$nosnitch_from_cloudflare = 0) { return 403; }
    client_max_body_size 1k;

    # Cloudflare may ask for the challenge over HTTPS.
    location /.well-known/acme-challenge/ { root $WEBROOT; }

    location / {
        proxy_pass http://$UPSTREAM;
        proxy_http_version 1.1; # the container compresses only from 1.1
        proxy_set_header Host \$host;
    }
}
EOF
}

# Installs the site file and reloads nginx. The current file stays untouched until nginx accepts the
# new one. If anything fails before that, even an interruption, the previous state comes back.
install_site() {
  previous=$(readlink "$LINK" || true)
  trap restore EXIT
  site "$1" "$2" >"$SITE.new"
  ln -sfn "$SITE.new" "$LINK"
  nginx -t
  mv "$SITE.new" "$SITE"
  ln -sfn "$SITE" "$LINK"
  trap - EXIT
  systemctl reload nginx
}

restore() {
  if [ -n "$previous" ]; then ln -sfn "$previous" "$LINK"; else rm -f "$LINK"; fi
  rm -f "$SITE.new"
  echo "Failed. The previous nginx configuration is back in place." >&2
}

[ -L "$LINK" ] || [ ! -e "$LINK" ] || {
  echo "$LINK is a file that this script did not make" >&2
  exit 1
}

mkdir -p "$WEBROOT"
if [ ! -f "$LETSENCRYPT/fullchain.pem" ]; then
  echo "== First certificate, with the catch-all certificate until it is there"
  install_site "$CATCHALL.crt" "$CATCHALL.key"
  # certbot stores the hook with this certificate and runs it after every renewal.
  certbot certonly --webroot -w "$WEBROOT" --cert-name "$DOMAIN" -d "$DOMAIN" -d "$APP" \
    --non-interactive --agree-tos --register-unsafely-without-email \
    --deploy-hook "nginx -t && systemctl reload nginx"
fi

echo "== Site on the Let's Encrypt certificate"
install_site "$LETSENCRYPT/fullchain.pem" "$LETSENCRYPT/privkey.pem"

echo "== Checks"
sleep 1 # until the old workers are gone
for host in "$DOMAIN" "$APP"; do
  curl -s --max-time 10 -o /dev/null -w "$host through Cloudflare: %{http_code} (expected 200)\n" \
    "https://$host/" || true
  curl -s --max-time 10 -o /dev/null -w "$host directly: %{http_code} (expected 403)\n" \
    --resolve "$host:443:127.0.0.1" "https://$host/" || true
done
