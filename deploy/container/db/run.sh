#!/usr/bin/env bash
# What this image can do. docs/backups.md says when to use each one.
set -euo pipefail
command=${1:-help}
shift || true
case "$command" in
  serve | setup | keys | now | before-upgrade | schedule | list | test | restore | record)
    # shellcheck disable=SC1090
    source "/desk/$command.sh"
    ;;
  *)
    echo "Use: now, list, test [name], restore [name]. See docs/backups.md." >&2
    exit 2
    ;;
esac
