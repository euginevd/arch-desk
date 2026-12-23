# Puts a backup into an empty install. It never writes over anything: if there's a database or a
# file here already, it stops.
# shellcheck source=lib.sh
source /desk/lib.sh
AT=$(find_backup "${1:-latest}")
lock
[[ "$(sql -c "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")" == 0 ]] ||
  stop "This database isn't empty. A restore goes into a new one. See docs/backups.md."
[[ -z "$(find "$FILES" -type f -print -quit)" ]] ||
  stop "There are uploaded files here already. A restore goes into an empty install. See docs/backups.md."
check_backup "$AT"
say "Restoring $(basename "$AT"), made by $(head -n 1 "$AT/about.txt")."
put_back "$AT" "$FILES"
say "Restored. Now start arch-desk."
