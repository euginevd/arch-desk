# Runs before the server starts. When this version has changes to make to the database, it takes a
# backup first. If that fails, the server doesn't start and nothing is changed.
# shellcheck source=lib.sh
source /desk/lib.sh
if [[ "$(sql -c "SELECT to_regclass('public.schema_migrations') IS NOT NULL")" != t ]]; then
  say "A new database, so there's nothing to back up yet."
  exit 0
fi
sql -c "SELECT version FROM schema_migrations" | sort > /tmp/done
if [[ -z "$(sort /desk/migrations | comm -23 - /tmp/done)" ]]; then
  say "Version $VERSION has no changes to make to the database."
  exit 0
fi
say "Version $VERSION changes the database, so it's backed up first."
source /desk/now.sh "before-$VERSION"
