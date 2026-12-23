# The three keys to keep somewhere safe, away from this computer. The others can be made again.
echo "Put these in a password manager. Without BACKUP_KEY no backup can be opened, and without"
echo "DATA_KEY nobody can read what's in it. ENDPOINT_KEY opens the saved test endpoints."
echo
echo "BACKUP_KEY=$(cat /keys/backup/key)"
echo "DATA_KEY=$(cat /keys/shared/data)"
echo "ENDPOINT_KEY=$(cat /keys/shared/endpoint)"
