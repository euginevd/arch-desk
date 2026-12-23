# Runs the database, with its daily backup beside it.
#
# The app and the web container sign in as an ordinary user, who owns the app's own database and
# nothing else. Only this container can be the database's superuser, through a file inside it. So
# nobody who gets into one of the others can use the database to read the backups here, or their key.
rm -f /tmp/ready
[[ "${PGUSER:?}" != postgres ]] || {
  echo "POSTGRES_USER can't be postgres: that's the database's own superuser." >&2
  exit 1
}
export POSTGRES_USER=postgres POSTGRES_DB=postgres
# The superuser can't sign in with a password (pg_hba.conf). The first start asks for one anyway.
POSTGRES_PASSWORD=$(openssl rand -hex 32)
export POSTGRES_PASSWORD
docker-entrypoint.sh postgres -c hba_file=/desk/pg_hba.conf &
DB=$!
unset POSTGRES_PASSWORD

BESIDE=
stopping=
finish() {
  stopping=yes
  [[ -z "$BESIDE" ]] || kill -TERM "$BESIDE" 2> /dev/null || true
  # The fast way to stop that still writes everything down.
  kill -INT "$DB" 2> /dev/null || true
}
trap finish TERM INT

# The app's own user and database. Setting the password each time means a new one in .env is used.
app_user() {
  psql -X -q -v ON_ERROR_STOP=1 -h /var/run/postgresql -U postgres -d postgres \
    -v name="$PGUSER" -v db="${PGDATABASE:?}" << 'SQL'
\set password `cat "$PGPASSWORD_FILE"`
SELECT format('CREATE ROLE %I', :'name')
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'name') \gexec
ALTER ROLE :"name" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS
  PASSWORD :'password';
SELECT format('CREATE DATABASE %I OWNER %I', :'db', :'name')
 WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'db') \gexec
SQL
}

beside() {
  trap - TERM INT
  # If memory runs short, this goes before the database does.
  echo 500 > /proc/self/oom_score_adj
  # Over the network, so it waits for the first start's own restart.
  until pg_isready -q -h 127.0.0.1; do sleep 0.5; done
  app_user && bash /desk/run.sh before-upgrade || {
    echo "The database isn't ready to use, so it's stopping. The reason is above." >&2
    exit 1
  }
  touch /tmp/ready
  exec nice bash /desk/run.sh schedule
}
beside &
BESIDE=$!

# If either one stops, so does the container, and Docker starts it again.
code=0
wait -n "$DB" "$BESIDE" || code=$?
[[ -n "$stopping" ]] || {
  finish
  [[ $code != 0 ]] || code=1
}
while kill -0 "$DB" 2> /dev/null; do wait "$DB" || true; done
[[ "$stopping" == yes && $code -gt 128 ]] && code=0
exit "$code"
