#!/usr/bin/env bash
# Runs Sambhal on this server. Every command is safe to run again.
set -Eeuo pipefail
umask 077
cd "$(dirname "$(readlink -f "$0")")"

die() { echo "ERROR: $*" >&2; exit 1; }
say() { echo "==> $*"; }

usage() { cat <<'U'
Usage: ./sambhal.sh COMMAND

  setup                     make the settings, load the site, start it, turn on nightly backups
  admin +91XXXXXXXXXX "Name"   make someone an admin and print a one-time sign-in code
  status                    is it running, and when was the last backup
  logs                      follow the site's log (Ctrl+C to stop)
  backup                    back up now
  test-backup               prove the newest backup can really be restored, without touching live data
  restore STAMP             put a backup back, for example: restore 20270115-023000
  update FILE.tar.gz        back up, then switch to a new version; goes back by itself if it will not start
U
}

get() { sed -n "s/^$1=//p" .env | tail -1; }
put() { # name value, both free of | and &
  if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi
}
rand() { openssl rand -hex 32; }
dc() { docker compose "$@"; }
psql_() { dc exec -T db psql -v ON_ERROR_STOP=1 -qAt -U sambhal "$@"; }
need_setup() { [[ -f .env && -f .backup-key ]] || die "Run ./sambhal.sh setup first."; }

# One backup, restore or update at a time.
lock() { [[ -z ${SAMBHAL_LOCKED:-} ]] || return 0; exec 9> .lock; flock -n 9 || die "Another backup, restore or update is running."; }

load_image() { # file -> tag on stdout
  local out tag
  out=$(docker load -i "$1") || die "Could not load $1."
  tag=$(sed -n 's/^Loaded image: sambhal-site://p' <<<"$out" | head -1)
  [[ -n $tag ]] || die "$1 is not a Sambhal site image."
  echo "$tag"
}

start() {
  if ! dc up -d --wait --wait-timeout 180; then
    dc logs --tail 40 site >&2 || true
    return 1
  fi
}

seal() { gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-file .backup-key --symmetric --cipher-algo AES256 -o "$1"; }
unseal() { gpg --batch --quiet --pinentry-mode loopback --passphrase-file .backup-key --decrypt "$1"; }
gpg_home() { GNUPGHOME=$(mktemp -d); export GNUPGHOME; trap 'gpgconf --kill all 2>/dev/null || true; rm -rf "$GNUPGHOME"' EXIT; }

setup() {
  local c image
  for c in docker openssl gpg flock curl; do command -v "$c" >/dev/null || die "$c is not installed. See the guide."; done
  docker compose version >/dev/null 2>&1 || die "The Docker Compose plugin is not installed. See the guide."
  docker info >/dev/null 2>&1 || die "Docker is not running, or this user may not use it. Try: systemctl start docker"

  if [[ ! -f .env ]]; then
    cp settings.example .env
    say "Made .env"
  fi
  chmod 600 .env
  # Never replaced once set: the database and everyone's sign-ins depend on them.
  if [[ -z $(get DB_PASSWORD) ]]; then
    docker volume inspect sambhal-live_db >/dev/null 2>&1 && die "A Sambhal database already exists but .env has no password for it. Put the old .env back."
    put DB_PASSWORD "$(rand)"
  fi
  [[ -n $(get JWT_SECRET) ]] || put JWT_SECRET "$(rand)"
  [[ -f .backup-key ]] || { rand > .backup-key; say "Made .backup-key. Keep a copy somewhere other than this server."; }

  if [[ -z $(get SITE_TAG) ]]; then
    image=$(find . -maxdepth 1 -name 'sambhal-site-*.tar.gz' | sort | tail -1)
    [[ -n $image ]] || die "No sambhal-site-*.tar.gz here. See 'Build it yourself' in the guide."
    say "Loading $image"
    put SITE_TAG "$(load_image "$image")"
  fi

  say "Starting"
  start || die "The site did not start. The reason is in the lines above."
  curl -fsS "http://127.0.0.1:$(get SITE_PORT)/health" >/dev/null || die "The site started but does not answer."

  if [[ -d /run/systemd/system ]]; then
    [[ $PWD == /opt/sambhal ]] || die "The site runs, but nightly backups expect this folder to be /opt/sambhal."
    install -m 644 sambhal-backup.service sambhal-backup.timer /etc/systemd/system/
    systemctl daemon-reload
    systemctl enable --now sambhal-backup.timer
    say "Nightly backups are on."
  else
    say "No systemd here, so nightly backups are NOT set up."
  fi
  say "Sambhal is running on 127.0.0.1:$(get SITE_PORT)."
}

backup() {
  need_setup; gpg_home
  local dir stamp keep remote used free bad=0
  dir=$(get BACKUP_DIR); keep=$(get BACKUP_KEEP_DAYS); remote=$(get BACKUP_REMOTE)
  [[ $dir == /*/* ]] || die "BACKUP_DIR must be a full path, like /var/backups/sambhal"
  [[ $keep =~ ^[1-9][0-9]*$ ]] || die "BACKUP_KEEP_DAYS must be a number of days"
  mkdir -p "$dir"
  find "$dir" -maxdepth 1 -name 'sambhal-*.part' -delete
  stamp=$(date +%Y%m%d-%H%M%S)

  dc exec -T db pg_dump -U sambhal -Fc sambhal | seal "$dir/sambhal-$stamp-db.gpg.part"
  mv "$dir/sambhal-$stamp-db.gpg.part" "$dir/sambhal-$stamp-db.gpg"
  say "Database saved: sambhal-$stamp-db.gpg"

  # A full disk would take the server's other websites down too.
  used=$(dc exec -T site du -sk /data/photos | cut -f1)
  free=$(df -Pk "$dir" | awk 'NR==2 {print $4}')
  if (( free < used + 5 * 1024 * 1024 )); then
    echo "WARNING: photos NOT saved. The disk needs room for them plus 5 GB spare." >&2
    bad=1
  else
    dc exec -T site tar -C /data/photos --exclude='*.part' -cf - . | seal "$dir/sambhal-$stamp-photos.gpg.part"
    mv "$dir/sambhal-$stamp-photos.gpg.part" "$dir/sambhal-$stamp-photos.gpg"
    say "Photos saved: sambhal-$stamp-photos.gpg"
  fi

  if [[ -n $remote ]]; then
    if rclone copy "$dir" "$remote" --include "sambhal-$stamp-*.gpg"; then say "Copied off this server to $remote"
    else echo "WARNING: the copy off this server FAILED." >&2; bad=1; fi
  else
    echo "WARNING: BACKUP_REMOTE is empty, so the only backups are on this same server." >&2
  fi

  # Old ones go only after a new one is safely written. Photos never change once
  # saved and each archive holds all of them, so two are enough.
  find "$dir" -maxdepth 1 -name 'sambhal-*-db.gpg' -mtime "+$keep" -delete
  find "$dir" -maxdepth 1 -name 'sambhal-*-photos.gpg' | sort -r | tail -n +3 | xargs -r rm --
  return $bad
}

newest() { find "$(get BACKUP_DIR)" -maxdepth 1 -name 'sambhal-*-db.gpg' 2>/dev/null | sort | tail -1; }

# Unlocks a backup fully before anything uses it, so a damaged file changes nothing.
fill_db() { # file database
  local plain="$GNUPGHOME/db.dump"
  unseal "$1" > "$plain" || die "$1 cannot be unlocked: it is damaged, or .backup-key is not the key it was made with."
  psql_ -d postgres -c "drop database if exists $2" -c "create database $2"
  dc exec -T db pg_restore -U sambhal --exit-on-error --no-owner -d "$2" < "$plain" || die "The backup did not load."
  rm -f "$plain"
}

test_backup() {
  need_setup; gpg_home
  local file photos count people
  file=$(newest); [[ -n $file ]] || die "There is no backup yet."
  say "Testing $(basename "$file")"
  fill_db "$file" sambhal_test_restore
  count=$(psql_ -d sambhal_test_restore -c "select count(*) from information_schema.tables where table_schema='public'")
  people=$(psql_ -d sambhal_test_restore -c "select count(*) from users")
  psql_ -d postgres -c "drop database sambhal_test_restore"
  (( count > 30 )) || die "Only $count tables came back. This backup is not complete."
  say "Database is good: $count tables, $people people."
  photos=${file%-db.gpg}-photos.gpg
  [[ -f $photos ]] || die "The database is good, but this backup has no photos file."
  count=$(unseal "$photos" | tar -tf - | grep -vc '/$' || true)
  unseal "$photos" | tar -tf - >/dev/null || die "The photos file is damaged."
  say "Photos are good: $count files."
}

restore() {
  need_setup; gpg_home
  local dir stamp=${1:-} old answer
  dir=$(get BACKUP_DIR)
  [[ $stamp =~ ^[0-9]{8}-[0-9]{6}$ && -f $dir/sambhal-$stamp-db.gpg ]] || {
    echo "Backups on this server:"; find "$dir" -maxdepth 1 -name 'sambhal-*-db.gpg' | sort | sed -E 's/.*sambhal-(.*)-db.gpg/  \1/'
    die "Name one of them: ./sambhal.sh restore STAMP"; }
  echo "This puts the records back to how they were at $stamp. Anything added since then leaves the site."
  read -r -p "Type RESTORE to go ahead: " answer
  [[ $answer == RESTORE ]] || die "Nothing was changed."

  dc up -d --wait db
  fill_db "$dir/sambhal-$stamp-db.gpg" sambhal_incoming
  if [[ -f $dir/sambhal-$stamp-photos.gpg ]]; then
    unseal "$dir/sambhal-$stamp-photos.gpg" | tar -tf - >/dev/null || die "The photos file is damaged. Nothing was changed."
  fi

  # The current records are renamed, not deleted.
  old=sambhal_before_$(date +%Y%m%d_%H%M%S)
  dc stop site
  psql_ -d postgres -c "alter database sambhal rename to $old" -c "alter database sambhal_incoming rename to sambhal"
  if [[ -f $dir/sambhal-$stamp-photos.gpg ]]; then
    unseal "$dir/sambhal-$stamp-photos.gpg" | dc run --rm --no-deps -T site tar -C /data/photos -xf -
  else
    echo "WARNING: this backup has no photos file, so photos were left as they are." >&2
  fi
  start || die "The records are back but the site did not start. See the lines above."
  say "Restored. The records from before are kept as $old. Once you are sure, remove them with:"
  echo "    docker compose exec db dropdb -U sambhal $old"
}

update() {
  need_setup
  local file=${1:-} old new
  [[ -f $file ]] || die "Give the new version's file: ./sambhal.sh update sambhal-site-....tar.gz"
  say "Backing up first"
  # As its own process: inside an "||" bash would carry on past a failed step.
  SAMBHAL_LOCKED=1 ./sambhal.sh backup || die "The backup did not finish cleanly, so nothing was updated."
  old=$(get SITE_TAG); new=$(load_image "$file")
  [[ $new != "$old" ]] || die "Version $new is already the one in use."
  say "Changing from $old to $new"
  put SITE_TAG "$new"
  if ! start; then
    put SITE_TAG "$old"
    start || die "$new did not start, and going back to $old failed too. Look at ./sambhal.sh logs"
    die "$new did not start, so $old is running again. The reason is in the lines above."
  fi
  say "Now running $new. $old is still here in case you need it."
}

status() {
  need_setup
  dc ps
  local port last hours
  port=$(get SITE_PORT)
  if curl -fsS "http://127.0.0.1:$port/health" >/dev/null 2>&1; then say "The site and its database answer. Version $(get SITE_TAG)."
  else echo "PROBLEM: the site does not answer. See ./sambhal.sh logs"; fi
  last=$(newest)
  if [[ -z $last ]]; then echo "PROBLEM: there is no backup yet."
  else
    hours=$(( ($(date +%s) - $(stat -c %Y "$last")) / 3600 ))
    (( hours < 30 )) && say "Last backup: $hours hours ago." || echo "PROBLEM: the last backup is $hours hours old."
    [[ -f ${last%-db.gpg}-photos.gpg ]] || echo "PROBLEM: the last backup has no photos."
  fi
  [[ -n $(get BACKUP_REMOTE) ]] || echo "PROBLEM: backups are not being copied off this server."
  df -h "$PWD" | awk 'NR==2 {print "==> Disk: " $4 " free of " $2}'
}

case "${1:-}" in
  setup) lock; setup ;;
  admin) shift; need_setup; dc exec site node apps/api/dist/db/make-admin.js "$@" ;;
  status) status ;;
  logs) need_setup; dc logs -f --tail 100 site ;;
  backup) lock; backup ;;
  test-backup) lock; test_backup ;;
  restore) lock; restore "${2:-}" ;;
  update) lock; update "${2:-}" ;;
  *) usage; exit 1 ;;
esac
