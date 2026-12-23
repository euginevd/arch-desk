# The keys an install needs, each in its own file. One that's given in .env is used as it is. One
# that isn't is made here, once, from the system's random numbers, and never printed.
umask 022

keep() { # keep <file> <value from .env>
  local file=/keys/$1 value=$2
  mkdir -p "$(dirname "$file")"
  if [[ -n "$value" ]]; then
    [[ -f "$file" && "$(cat "$file")" == "$value" ]] && return
  elif [[ -s "$file" ]]; then
    return
  else
    value=$(openssl rand -hex 32)
    echo "Made a new key: $1"
  fi
  # Beside it, then moved into place, so a crash never leaves half a key. Each container is given
  # only its own file, so anyone in that container may read it.
  printf '%s' "$value" > "$file.new"
  chmod 444 "$file.new"
  mv -f "$file.new" "$file"
}

keep database/password "${POSTGRES_PASSWORD:-}"
keep server/session "${SESSION_KEY:-}"
keep shared/endpoint "${ENDPOINT_KEY:-}"
keep shared/data "${DATA_KEY:-}"
keep backup/key "${BACKUP_KEY:-}"
