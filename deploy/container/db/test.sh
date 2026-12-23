# Restores a backup into a scratch database inside this container, and checks it. The real one
# isn't touched.
# shellcheck source=lib.sh
source /desk/lib.sh
AT=$(find_backup "${1:-latest}")
lock
rm -rf /scratch/*
clean() {
  pg_ctl -D /scratch/db -m immediate stop > /dev/null 2>&1 || true
  rm -rf /scratch/*
}
trap clean EXIT
check_backup "$AT"
mkdir /scratch/files
initdb -D /scratch/db -U "$PGUSER" --auth=trust --no-sync --encoding=UTF8 --locale=en_US.utf8 > /tmp/initdb ||
  stop "The scratch database didn't start: $(cat /tmp/initdb)"
# It listens on a file in this container, never on the network.
pg_ctl -D /scratch/db -w -l /tmp/pg.log -o "-c listen_addresses='' -k /tmp -c fsync=off" start > /dev/null 9>&- ||
  stop "The scratch database didn't start: $(cat /tmp/pg.log)"
export PGHOST=/tmp
createdb "$PGDATABASE" 2> /dev/null || true
put_back "$AT" /scratch/files
say "$(basename "$AT") restores."
