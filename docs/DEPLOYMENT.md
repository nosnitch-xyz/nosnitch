# Deployment

[ARCHITECTURE.md](ARCHITECTURE.md#hosting) explains the setup. This page explains how to install it,
run it, and check it.

| File                                                            | Purpose                                                 |
| --------------------------------------------------------------- | ------------------------------------------------------- |
| [`compose.yaml`](../compose.yaml)                               | Both containers, their volume, and the port on the host |
| [`Dockerfile`](../Dockerfile)                                   | Builds both images. Each one has its own health check   |
| [`deploy/container-nginx.conf`](../deploy/container-nginx.conf) | Host names, routes, security headers, and caching       |
| [`deploy/nginx.sh`](../deploy/nginx.sh)                         | nginx and the certificate on the server                 |

## Install

Do these steps in order.

1. **Cloudflare:** set everything in [the section below](#cloudflare), with the encryption mode on
   **Full**.
2. **Coolify:** create the application with [the settings below](#coolify) and deploy it. On the
   server, `curl http://127.0.0.1:4190/healthz` answers `ok`.
3. **nginx:** run `bash deploy/nginx.sh` as root, from a checkout of this repository on the server.
   It ends with four checks and the results they should have.
4. **Cloudflare:** change the encryption mode to **Full (strict)**.

The sites work right away. Snitch Check says that it could not load the past payouts until the first
run of `history` ends, which takes 5 to 20 minutes, depending on the processor.

### Coolify

Create an application from the Git repository. Leave settings that are not listed at their default.

| Setting                 | Value           | Reason                                                       |
| ----------------------- | --------------- | ------------------------------------------------------------ |
| Branch                  | `main`          |                                                              |
| Build strategy          | Compose         |                                                              |
| Base Directory          | `/`             |                                                              |
| Docker Compose Location | `/compose.yaml` | Coolify looks for `/docker-compose.yaml` by default          |
| Domains                 | empty           | nginx on the server handles the domains, not Coolify's proxy |
| Environment Variables   | none            |                                                              |
| Auto deploy             | on              | Every merge to `main` goes live                              |
| Preview deployments     | off             | A preview would need the same port on the server             |

Coolify handles a Compose application differently from its other build strategies:

- It keeps `127.0.0.1:4190:8080` as written. Without the address, the port would be open to the
  internet and bypass Cloudflare.
- It puts the application's ID in front of the volume name. The volume survives deployments.
- It ignores its own health check page and uses the checks in the images.
- It has no rolling updates for Compose. It stops the old containers and then starts the new ones,
  so the sites are down for a few seconds.

### Cloudflare

| Setting                                                                                   | Value                            | Reason                                                                            |
| ----------------------------------------------------------------------------------------- | -------------------------------- | --------------------------------------------------------------------------------- |
| DNS records `@` and `app`                                                                 | A records to the server, proxied | Hides the server. There is no `www` record                                        |
| SSL/TLS encryption mode                                                                   | Full, then Full (strict)         | The first certificate check runs before the server has a valid certificate        |
| Browser Cache TTL                                                                         | Respect Existing Headers         | The default of 4 hours would replace the 5 minutes of `history.bin`               |
| Rocket Loader, Email Address Obfuscation, Web Analytics, Cloudflare Fonts, Bot Fight Mode | off                              | They add scripts or styles to the pages, which the Content Security Policy blocks |

#### Country rule

The [1Click terms](https://docs.near-intents.org/security-compliance/restricted-jurisdictions.md)
exclude some countries and regions. A custom rule under **Security rules** blocks the two pages that
start a swap there, with the action **Block**. Snitch Check, new invoices, and receipts stay open.

```text
(http.host eq "app.nosnitch.xyz" and http.request.uri.path in {"/pay" "/cash-out"} and (ip.src.country in {"BY" "CF" "CU" "CD" "HT" "IR" "IQ" "KW" "LB" "LY" "ML" "MM" "KP" "PG" "RU" "SO" "SS" "SD" "SY" "VE" "YE"} or (ip.src.country eq "UA" and ip.src.region_code in {"43" "14" "65" "09" "40" "23"})))
```

- **The list changes.** Compare it with the page above before every release that touches payments.
- **A new page that starts a swap** needs its path in the rule.
- **To check it,** open **Rules → Rule simulator**, and enter the address of the page and a country. A
  blocked page ends with `403 Access Denied`.

### nginx on the server

The server needs nginx with a `sites-enabled` folder, certbot, and a self-signed certificate at
`/etc/nginx/ssl/catch-all.crt` and `.key`.

[`deploy/nginx.sh`](../deploy/nginx.sh) writes one site file for both host names and requests one
certificate for them. HTTPS answers only to Cloudflare's addresses, and HTTP redirects to HTTPS.

- **Other sites are safe.** The script changes no file of another site. It runs `nginx -t` before
  every reload. If that fails, the previous configuration comes back.
- **First certificate:** Let's Encrypt checks the domain through Cloudflare, which may use HTTPS.
  Until the certificate exists, the site uses the self-signed one.
- **Renewal:** certbot renews the certificate and then reloads nginx.
- **Run it again** when Cloudflare changes its [address ranges](https://www.cloudflare.com/ips/), or
  after a failure. It keeps an existing certificate.

Change the script, not the site file. The next run overwrites the file.

## Deploy and roll back

With Coolify, every merge to `main` deploys. To roll back, open **Rollback** in the Coolify application and pick
the image of an earlier commit. If it is no longer listed, revert the change on `main`. No data has
to be undone.

A deployment also starts `history` again. It continues from the file in the volume, which takes
seconds.

### Without Coolify

This is how nosnitch.xyz runs today. The same files work with Docker alone. From a checkout, with `server` as the SSH name:

```sh
git archive main | ssh server 'mkdir -p /srv/nosnitch && tar x -C /srv/nosnitch'
ssh server 'cd /srv/nosnitch && docker compose up -d --build'
```

Before Coolify takes over, stop this one with `docker compose down`, because both use the same port.
Its volume starts empty.

## The history job

`history` runs the job, waits an hour, and repeats. After a failed run it waits 5 minutes. The last
good file stays online either way.

The container turns unhealthy when `history.bin` is more than three hours old. It keeps trying, and
its log shows the reason:

- `No Zcash light server gave a complete answer`: both servers failed. The lines below it say why.
- `Unsupported transaction version`: Zcash has a new format, and `packages/zcash` needs an update.

To rebuild the file from the chain, delete it in the container and restart the container.

The landing page shows a snapshot of the same data. To update it, run `pnpm history` and then
`pnpm --filter @nosnitch/history snapshot`. That draws the chart again and prints the figures for the
text in `apps/landing/index.html`.

## Check

On the server:

```sh
curl http://127.0.0.1:4190/healthz                # ok
docker ps --filter name=history                   # healthy
certbot renew --dry-run --cert-name nosnitch.xyz  # succeeds, as root
```

From anywhere:

```sh
curl -sI https://nosnitch.xyz/no-such-page        # 404
curl -sI https://app.nosnitch.xyz/invoice         # 200, and the Content Security Policy of the app
curl -sI https://app.nosnitch.xyz/history.bin     # 200, max-age=300, modified about an hour ago at most
```

Then open <https://app.nosnitch.xyz> in a browser. The latest payouts appear, and the console shows
no Content Security Policy errors.

## Change the Content Security Policy

`deploy/container-nginx.conf` lists every service the app may contact. A new service needs an entry
in `connect-src` there, and a row in [Who sees what](ARCHITECTURE.md#who-sees-what).

`pnpm dev` does not send these headers. Test a change with `docker compose up --build`.
