# Makes one backup: the database, and the uploaded files that go with it.
# shellcheck source=lib.sh
source /desk/lib.sh
WHY=${1:-by-hand}
[[ "$WHY" =~ ^[a-z0-9.-]{1,60}$ ]] || stop "Use small letters, numbers, dots and dashes for the reason."
lock

# One transaction sees the database at one moment. The dump, the counts and the list of files all
# come from it, however much changes while they're made.
coproc DB { sql -F ' '; }
exec 3<&"${DB[0]}" 4>&"${DB[1]}"
ask() {
  local line
  printf '%s\n\\echo __end\n' "$1" >&4
  while IFS= read -r line <&3; do
    [[ "$line" == __end ]] && return 0
    printf '%s\n' "$line"
  done
  return 1
}
ask "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;" > /dev/null || stop "The database isn't answering."
[[ "$(ask "SELECT to_regclass('public.schema_migrations') IS NOT NULL;")" == t ]] ||
  stop "The database is empty, so there's nothing to back up."
SNAPSHOT=$(ask "SELECT pg_export_snapshot();")

rm -rf "$BACKUPS"/.part-*
PART=$(mktemp -d "$BACKUPS/.part-XXXXXX")
trap 'rm -rf "$PART"' EXIT
NAME="$(date -u +%Y-%m-%dT%H%M%SZ)-$WHY"

pg_dump --format=custom --no-owner --snapshot="$SNAPSHOT" | encrypt > "$PART/database.enc"
ask "$COUNTS \\gexec" | sed 's/^/table /' > /tmp/manifest
ask "SELECT DISTINCT v.org_id || '/' || f.sha256 FROM design_files f
       JOIN design_versions v USING (design_id, version);" | sort > /tmp/needed
ask "COMMIT;" > /dev/null
exec 4>&-

# An uploaded file is saved before the database hears of it, and never changes. So a list made
# after that moment has every file the database knew of. One that starts with a dot is half sent.
list_files() { (cd "$FILES" && find . -type f ! -name '.*' -printf '%P\n' | sort); }
tried=0
until
  list_files > /tmp/list
  tar -c -C "$FILES" --files-from=/tmp/list 2> /tmp/tar | encrypt > "$PART/files.enc" &&
    (cd "$FILES" && xargs -r -d '\n' sha256sum < /tmp/list) > /tmp/sums
do
  # A file was deleted halfway, so start the list again.
  tried=$((tried + 1))
  [[ $tried -lt 3 ]] || { cat /tmp/tar >&2; stop "The uploaded files can't be read."; }
done
sed 's/^/file /' /tmp/sums >> /tmp/manifest
encrypt < /tmp/manifest > "$PART/manifest.enc"
MISSING=$(comm -23 /tmp/needed /tmp/list | wc -l)

{
  echo "Made by arch-desk $VERSION"
  echo "Made $NAME"
  echo "Tables: $(grep -c '^table ' /tmp/manifest). Rows: $(awk '/^table /{n+=$3} END{print n+0}' /tmp/manifest). Files: $(wc -l < /tmp/list)."
  echo "Files the database names that weren't there: $MISSING."
} > "$PART/about.txt"
(cd "$PART" && sha256sum database.enc files.enc manifest.enc about.txt > SHA256SUMS)
mac "$PART/SHA256SUMS" > "$PART/SHA256SUMS.mac"
sync -f "$PART/SHA256SUMS.mac"
mv "$PART" "$BACKUPS/$NAME"
trap - EXIT
say "Backed up as $NAME ($(du -sh "$BACKUPS/$NAME" | cut -f1)). $(sed -n 3p "$BACKUPS/$NAME/about.txt")"
[[ $MISSING == 0 ]] || say "Note: $MISSING files the database names weren't there to back up."

# Old ones go once there's a new one. The newest is always kept, however old it is.
KEEP=${BACKUP_KEEP_DAYS:-30}
[[ "$KEEP" =~ ^[1-9][0-9]{0,4}$ ]] || stop "BACKUP_KEEP_DAYS must be a number of days, 1 or more."
OLDEST=$(date -u -d "$KEEP days ago" +%Y-%m-%dT%H%M%SZ)
for each in $(names | head -n -1); do
  if [[ "$each" < "$OLDEST" ]]; then
    rm -rf "${BACKUPS:?}/$each"
    say "Deleted $each, which was more than $KEEP days old."
  fi
done
