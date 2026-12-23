# Tells arch-desk that the newest backup restored, for the administrator's Home.
# shellcheck source=lib.sh
source /desk/lib.sh
NAME=$(basename "$(find_backup latest)")
sql -v name="$NAME" <<< "INSERT INTO backup_checks (id, name) VALUES (1, :'name')
  ON CONFLICT (id) DO UPDATE SET name = excluded.name, checked_at = now();"
