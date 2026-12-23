# shellcheck source=lib.sh
source /desk/lib.sh
for each in $(names); do
  echo "$each  $(du -sh "$BACKUPS/$each" | cut -f1)  $(head -n 1 "$BACKUPS/$each/about.txt")"
done
