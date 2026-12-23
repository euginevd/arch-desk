# Healthy: a daily backup was made, and restored to check it, in the last 26 hours.
last=$(cat /backups/.last-daily 2> /dev/null || echo 0)
[[ $(($(date -u +%s) - last)) -lt 93600 ]]
