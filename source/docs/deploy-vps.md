# Deploying Sambhal on the Hostinger VPS

For the developer doing the deployment. Allow about two hours. You need root over SSH,
and someone who can edit DNS for `sambhal.app` at BigRock.

> **This server already runs a live website: citiinfo.co.uk (Laravel, nginx, PHP).**
> Sambhal is added beside it and must not disturb it. Do not reinstall the operating
> system, do not use a Hostinger template, and do not edit citiinfo's files.

## What you are deploying

```
 browser ──HTTPS──> nginx (already on the server) ──> 127.0.0.1:8480  site ──> db
                    family.sambhal.app                API + 3 web apps   PostgreSQL 16
                    staff.sambhal.app                 (Docker)           (Docker, private)
                    admin.sambhal.app
```

- **One site container** serves the API under `/api` and picks the app from the hostname.
- **PostgreSQL has no open port.** Only the site container can reach it. Tables are
  created and updated automatically when the site starts; there is no SQL to run.
- **Photos** are on a Docker volume on this server.
- **citiinfo's MySQL and PHP are not used or touched.**

| Server | Value seen in hPanel, December 2026 |
|---|---|
| Address | `200.97.174.227` (srv1836713.hstgr.cloud), Mumbai |
| System | AlmaLinux 10, 1 CPU, 4 GB memory (about 1.7 GB used), 50 GB disk (10 GB used) |
| Web server | nginx 1.26.3 on ports 80 and 443 |

Sambhal used about 180 MB of memory when idle in rehearsal, and is capped at 1 GB.

## What is in the package

| Path | What it is |
|---|---|
| `DEPLOY-GUIDE.md` | This guide |
| `server/` | Everything that goes on the server, in `/opt/sambhal` |
| `server/sambhal-site-….tar.gz` | The finished site, ready to load. No building on the server |
| `server/sambhal.sh` | Setup, backup, restore and update commands |
| `source/` | The full source code |
| `SHA256SUMS` | Checksums, to confirm nothing was damaged in transfer |

There are no passwords in the package. They are generated on the server in step 4.

---

## Before you start: the owner's part

1. Get the agreement of whoever owns the Hostinger account and citiinfo.co.uk.
2. Add the **developer's own SSH public key** in hPanel. Do not send the root password.
3. In hPanel, take a **snapshot** just before step 2 below. It is kept for only about a day,
   and restoring it takes the *whole* server back, citiinfo included.
4. Be ready to add three DNS records (step 5).

## 1. Look before you change anything

```bash
cat /etc/os-release | head -2; uname -r; free -m; df -h /
nginx -T 2>/dev/null | grep -nE 'server_name|listen|# configuration file'
ss -ltnp                             # is anything already on 127.0.0.1:8480?
command -v docker podman certbot; getenforce
certbot certificates 2>/dev/null     # how does citiinfo get its certificate?
curl -sI https://citiinfo.co.uk | head -1; curl -sI https://app.citiinfo.co.uk | head -1
```

Note citiinfo's two answers; you will compare them at the end. **Stop and check with the
owner** if nginx is run by a control panel (its config may be overwritten), if nginx runs
in a container, or if less than 1.5 GB of memory or 15 GB of disk is available.

Keep a copy of the nginx settings:

```bash
tar -C /etc -czf /root/nginx-before-sambhal.tar.gz nginx
```

## 2. Install Docker

Skip this if `docker compose version` already works.

```bash
dnf install -y dnf-plugins-core
dnf config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo
dnf install -y "kernel-modules-extra-$(uname -r)"
dnf install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin gnupg2 openssl tar curl
systemctl enable --now docker
docker run --rm hello-world
```

The `kernel-modules-extra` line matters on AlmaLinux 10: without it Docker can fail to
start with `Extension addrtype revision 0 not supported, missing kernel module?`. If that
exact version is no longer offered, run `dnf upgrade -y kernel\* && dnf install -y
kernel-modules-extra` and reboot. **A reboot takes citiinfo down for a minute or two, so
agree a time first.**

Check citiinfo still opens before going on.

## 3. Copy the files

From your computer, in the unzipped package:

```bash
sha256sum -c SHA256SUMS
ssh root@200.97.174.227 'install -d -m 700 /opt/sambhal'
scp server/* root@200.97.174.227:/opt/sambhal/
```

The folder must be exactly `/opt/sambhal`; the nightly backup looks there.

## 4. Start Sambhal

```bash
cd /opt/sambhal
chmod +x sambhal.sh
./sambhal.sh setup
```

This creates `.env` with random secrets, creates the backup key, loads the site, starts
it with its database, and turns on nightly backups. It is safe to run again.

It ends with `Sambhal is running on 127.0.0.1:8480`. If 8480 is taken, change `SITE_PORT`
in `.env` **and** the port in `nginx-sambhal.conf`, then run setup again.

**Now save the backup key.** Without it, no backup can ever be opened. Show it with
`cat /opt/sambhal/.backup-key` and have the owner store it in a password manager. Do not
send it by email or chat.

## 5. Point the addresses at the server

In BigRock, open the DNS zone for `sambhal.app` and **add** three records:

| Type | Name | Value |
|---|---|---|
| A | `family` | `200.97.174.227` |
| A | `staff` | `200.97.174.227` |
| A | `admin` | `200.97.174.227` |

Only add. Leave every existing record and the nameservers alone: the main sambhal.app
website and its email depend on them. Wait until all three answer:

```bash
for h in family staff admin; do getent ahostsv4 $h.sambhal.app | head -1; done
```

## 6. Connect nginx and turn on HTTPS

```bash
cp /opt/sambhal/nginx-sambhal.conf /etc/nginx/conf.d/sambhal.conf
nginx -t && systemctl reload nginx
```

If `nginx -t` complains, remove that one file and nothing has changed. If citiinfo's
config is not in `/etc/nginx/conf.d`, put the file wherever `nginx.conf` includes from.

If `getenforce` said `Enforcing`, let nginx pass visitors on:

```bash
setsebool -P httpd_can_network_connect 1
```

Then get the certificate. If certbot is already installed, skip the first line:

```bash
dnf install -y epel-release && dnf install -y certbot python3-certbot-nginx
certbot --nginx --redirect --cert-name sambhal -d family.sambhal.app -d staff.sambhal.app -d admin.sambhal.app
systemctl enable --now certbot-renew.timer
certbot renew --dry-run
```

If citiinfo gets its certificate another way, leave that as it is; the two can live side
by side. Then check everything, citiinfo first:

```bash
curl -sI https://citiinfo.co.uk | head -1; curl -sI https://app.citiinfo.co.uk | head -1
for h in family staff admin; do curl -s https://$h.sambhal.app/ | grep -o '<title>[^<]*'; done
curl -s https://family.sambhal.app/health
```

Expect citiinfo's answers unchanged, then `Sambhal`, `Sambhal Staff`, `Sambhal Admin`,
and `"ok":true`.

## 7. Create the first admin

With the owner's mobile number and name:

```bash
/opt/sambhal/sambhal.sh admin +91XXXXXXXXXX "Full Name"
```

It prints a code that works once, for 30 minutes. The owner opens
`https://admin.sambhal.app`, enters the number, then the code. Run it again if they are
ever locked out. Everything else (staff, families, coordinators) is done in the panel.

No text messages are sent yet. People ask the office for a code, and an admin presses
**Get sign-in code** on that person's page. Call them back on the number on file before
reading out a code: whoever has it can sign in as that person.

**Do not load demo data.** The site refuses to in production.

## 8. Backups: finish this before any real family

Nightly backups at about 02:30 India time are already on. They are encrypted, kept in
`/var/backups/sambhal`, 14 days for the database and the last two for photos.
**They are still on the same server**, so losing the server would lose them too. Add
storage elsewhere (any S3-compatible bucket; choose an Indian region, because these are
health records):

```bash
dnf install -y epel-release && dnf install -y rclone
rclone config        # make a remote called, for example, offsite
```

Set `BACKUP_REMOTE=offsite:BUCKET-NAME` in `/opt/sambhal/.env`. Keep the bucket private,
and set it to delete files after 30 days, because Sambhal does not delete the far copies.
Then prove it all works:

```bash
/opt/sambhal/sambhal.sh backup          # must end without a WARNING
/opt/sambhal/sambhal.sh test-backup     # restores the newest one into a scratch database
```

Two things for the owner to know:

- Hostinger's own weekly backups copy the whole server, families' records and the backup
  key included, and were stored in **Malaysia** when checked. Get advice on whether that
  is acceptable, or ask Hostinger for another location.
- Photos share the 50 GB disk with citiinfo. If space runs short, the backup skips photos
  and warns rather than filling the disk.

## 9. Tighten the server

These affect citiinfo too, so agree them first. Keep a second SSH session open.

- **SSH keys only:** once your key works, set `PasswordAuthentication no` in a file under
  `/etc/ssh/sshd_config.d/`, run `sshd -t`, then `systemctl reload sshd`.
- **Hostinger firewall** (it had no rules): allow TCP 22, 80 and 443, and nothing else.
  Add the rule for 22 before switching it on, or you lock yourself out.
- **Never** change `127.0.0.1:` in `compose.yml` to open the port. Docker's published
  ports go around the server's own firewall.
- **Updates:** apply security updates monthly. **Outside monitoring:** point any free
  uptime checker at `https://family.sambhal.app/health`.

## 10. Hand-over checklist

- [ ] citiinfo.co.uk and app.citiinfo.co.uk work as before
- [ ] All three Sambhal addresses open with a padlock
- [ ] The owner signed in as an admin, then added a test coordinator and a test family
- [ ] The coordinator posted a photo from a phone, and the family can see it
- [ ] A test emergency raised by the family shows on the desk's screen
- [ ] After an agreed reboot, both websites come back by themselves
- [ ] `sambhal.sh status` shows no line starting `PROBLEM`
- [ ] `sambhal.sh test-backup` passes, and the owner has the backup key
- [ ] The developer's SSH key is removed if they no longer need access

> **Emergencies: families must call the helpline, +91 62390 07595.** The emergency button
> only alerts staff who have the app open at that moment. No phone rings and no text is
> sent yet. Tell every family this before they start.

---

## Day to day

Run these from `/opt/sambhal`:

| Command | What it does |
|---|---|
| `./sambhal.sh status` | Is it running, last backup, disk space |
| `./sambhal.sh logs` | Follow the log |
| `./sambhal.sh backup` / `test-backup` | Back up now / prove the newest one restores |
| `./sambhal.sh restore STAMP` | Put a backup back. Asks first, and keeps the current records under another name |
| `./sambhal.sh update FILE` | Back up, switch version, and go back by itself if the new one will not start |

### Build it yourself, or make an update

On a computer with Docker, **not on this server**: a build could use up its memory and
slow citiinfo down.

```bash
cd source
TAG=$(date +%Y-%m-%d)
docker build --platform linux/amd64 -t sambhal-site:$TAG .
docker save sambhal-site:$TAG | gzip > sambhal-site-$TAG.tar.gz
```

Use a new tag each time. Copy the file to `/opt/sambhal`, then run
`./sambhal.sh update sambhal-site-$TAG.tar.gz`. Database changes only go forward. If an
update started but behaves badly, set `SITE_TAG` in `.env` to the old version and run
`./sambhal.sh setup`; if the old version cannot read the changed database, restore the
backup made just before the update.

To run the tests (Node 20+ and a PostgreSQL 16), see `source/README.md`.

### Moving to another server

Copy `/opt/sambhal` (with `.env` and `.backup-key`) and the newest pair of backup files to
the same places on the new server, run `./sambhal.sh setup`, then
`./sambhal.sh restore STAMP`, then steps 5 and 6.

### Removing Sambhal

```bash
rm /etc/nginx/conf.d/sambhal.conf && nginx -t && systemctl reload nginx
systemctl disable --now sambhal-backup.timer
cd /opt/sambhal && docker compose down
```

This keeps the data. `docker compose down -v` deletes the database and photos for good.

## If something goes wrong

| You see | Do this |
|---|---|
| Docker will not start, `addrtype` in `journalctl -u docker` | Step 2, `kernel-modules-extra` |
| `502 Bad Gateway` | `./sambhal.sh status`. If it is healthy, it is SELinux (step 6) or the port differs in nginx |
| `Not safe to run in production` in the log | That line names the setting to correct |
| certbot fails | DNS is not pointing here yet, or port 80 is blocked |
| Photo upload fails with 413 | `client_max_body_size` is missing from the HTTPS server block |
| Photos do not load | `FAMILY_HOST` in `.env` must be the family site's exact address |
| `already exists but .env has no password` | `.env` was lost. Put the original back; do not delete the volume |
| citiinfo is affected | Remove `sambhal.conf` and reload nginx, then `docker compose stop` in `/opt/sambhal` |

## What was tested, and what was not

**Tested** on a stand-in AlmaLinux 10 machine with nginx 1.26.3 and another website on it:
setup, all three addresses over HTTPS, admin, coordinator and family sign-in, photo upload
and viewing, backup from the nightly timer's service, restore after deleting data, refusal
of a damaged backup, a failed update rolling itself back, a good update, and a restart.
The other website kept working throughout. The API's 80 automated tests pass.

**Not tested:** the real server, a real certificate from certbot, SELinux enforcing, the
Docker kernel-module fix, and copying backups to a real cloud bucket.
