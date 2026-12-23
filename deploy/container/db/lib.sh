# What the backup and the restore share.
#
# One backup is a folder in /backups, named by when it was made and why:
#   database.enc   the database, as pg_dump's own format
#   files.enc      every uploaded file, as a tar
#   manifest.enc   how many rows each table had, and every file with its SHA-256
#   about.txt      the version, the time and the counts, for people
#   SHA256SUMS     the checksum of each of those. "sha256sum -c SHA256SUMS" checks them
#   SHA256SUMS.mac shows that nobody without the key changed the checksums
# The three .enc files are encrypted with AES-256, each under a key of its own made from BACKUP_KEY.

BACKUPS=/backups
# shellcheck disable=SC2034
FILES=/data/files
KEY=${BACKUP_KEY_FILE:-/keys/key}
# shellcheck disable=SC2034
VERSION=$(cat /desk/version)
PGPASSWORD=$(cat "${PGPASSWORD_FILE:?}")
export PGPASSWORD
# The database in this container, unless it says another.
export PGHOST=${PGHOST:-/var/run/postgresql}
# So a sort gives the same order everywhere.
export LC_ALL=C

say() { echo "$(date -u +%FT%TZ) $*"; }
stop() {
  say "Stopped: $*" >&2
  exit 1
}

[[ $(stat -c %s "$KEY") -ge 32 ]] || stop "BACKUP_KEY must be at least 32 characters."

encrypt() { openssl enc -aes-256-ctr -pbkdf2 -iter 200000 -salt -pass "file:$KEY"; }
decrypt() { openssl enc -d -aes-256-ctr -pbkdf2 -iter 200000 -pass "file:$KEY"; }
# The key is read from its file, so it's never on a command line.
mac() {
  perl -MDigest::SHA=hmac_sha256_hex -0777 -e '
    open my $k, "<", $ARGV[0] or die; my $key = <$k>;
    open my $f, "<", $ARGV[1] or die; my $text = <$f>;
    print hmac_sha256_hex($text, hmac_sha256_hex("arch-desk backup checksums", $key)), "\n"' "$KEY" "$1"
}

sql() { psql -X -At -q -v ON_ERROR_STOP=1 "$@"; }
# How many rows each table has, one "table count" on each line.
COUNTS="SELECT format('SELECT %L, count(*) FROM public.%I;', tablename, tablename)
          FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename"

# The changes this version makes to the database that haven't been made yet.
pending() {
  if [[ "$(sql -c "SELECT to_regclass('public.schema_migrations') IS NOT NULL")" == t ]]; then
    comm -23 <(sort /desk/migrations) <(sql -c "SELECT version FROM schema_migrations" | sort)
  else
    cat /desk/migrations
  fi
}

# One of these at a time.
lock() {
  exec 9> "$BACKUPS/.lock"
  flock -w "${1:-3600}" 9 || stop "Another backup or restore is still running."
}

names() { find "$BACKUPS" -mindepth 1 -maxdepth 1 -type d -name '20*' -printf '%f\n' | sort; }

# The folder of the backup someone named, or of the newest.
find_backup() {
  local name=${1:-latest}
  [[ "$name" == latest ]] && name=$(names | tail -n 1)
  [[ "$name" =~ ^20[0-9TZ-]+-[a-z0-9.-]+$ && -d "$BACKUPS/$name" ]] ||
    stop "There's no backup called ${name:-anything yet}. See them with: list"
  echo "$BACKUPS/$name"
}

# Refuses a backup that's damaged, or that someone changed, before any of it is opened.
check_backup() {
  local at=$1
  (cd "$at" && sha256sum --quiet --strict -c SHA256SUMS) || stop "$(basename "$at") is damaged."
  [[ "$(wc -l < "$at/SHA256SUMS")" == 4 ]] || stop "$(basename "$at") has a part missing."
  [[ "$(mac "$at/SHA256SUMS")" == "$(cat "$at/SHA256SUMS.mac")" ]] ||
    stop "$(basename "$at") was made with another BACKUP_KEY, or someone changed it."
}

# Puts a backup into the database that PG* names and an empty folder, then checks what landed
# against what was there when the backup was made.
put_back() {
  local at=$1 files=$2 wrong=0
  decrypt < "$at/database.enc" |
    pg_restore --no-owner --no-privileges --single-transaction --exit-on-error -d "$PGDATABASE"
  decrypt < "$at/files.enc" | tar -x -C "$files" --no-same-owner
  decrypt < "$at/manifest.enc" > /tmp/manifest

  diff <(sed -n 's/^table //p' /tmp/manifest | sort) <(sql -c "$COUNTS" | sql -F ' ' | sort) > /tmp/tables ||
    { say "These tables don't have the rows they should:"; cat /tmp/tables; wrong=1; }
  sed -n 's/^file //p' /tmp/manifest > /tmp/files
  if [[ -s /tmp/files ]]; then
    (cd "$files" && sha256sum --quiet --strict -c /tmp/files) || wrong=1
  fi
  [[ "$(find "$files" -type f | wc -l)" == "$(wc -l < /tmp/files)" ]] ||
    { say "The number of files is wrong."; wrong=1; }
  [[ $wrong == 0 ]] || stop "The restore doesn't match the backup. Don't use it."
  say "Checked: $(grep -c '^table ' /tmp/manifest) tables with $(awk '/^table /{n+=$3} END{print n+0}' /tmp/manifest) rows, and $(wc -l < /tmp/files) files. All match."
}
