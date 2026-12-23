# shellcheck source=lib.sh
# Makes a backup every day, and restores each one into a scratch database to show it works.
AT=${BACKUP_AT:-16:00}
[[ "$AT" =~ ^([01][0-9]|2[0-3]):[0-5][0-9]$ ]] || {
  echo "BACKUP_AT must be a time in UTC, like 16:00." >&2
  exit 1
}
trap 'exit 0' TERM INT
rest() {
  sleep "$1" &
  wait $!
}
# The server brings the database up to date as it starts. The first backup waits for that.
until (source /desk/lib.sh && left=$(pending) && [[ -z "$left" ]]); do rest 2; done
while true; do
  # The last time a backup was due. Asked each minute, so one that's missed is made on waking.
  due=$(date -u -d "today $AT" +%s)
  [[ $due -le $(date -u +%s) ]] || due=$((due - 86400))
  last=$(cat /backups/.last-daily 2> /dev/null || echo 0)
  if [[ $last -lt $due ]]; then
    started=$(date -u +%s)
    if bash /desk/run.sh now daily && bash /desk/run.sh test; then
      echo "$started" > /backups/.last-daily
      bash /desk/run.sh record || echo "The administrator's Home won't show this backup." >&2
    else
      echo "The daily backup failed. It's tried again in 10 minutes." >&2
      rest 600
    fi
  fi
  rest 60
done
