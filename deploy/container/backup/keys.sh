# The two keys to keep somewhere safe, away from this computer. The other two can be made again.
echo "Put these in a password manager. A backup can't be opened without BACKUP_KEY."
echo "A restored install needs ENDPOINT_KEY to read its saved test endpoints."
echo
echo "BACKUP_KEY=$(cat /keys/backup/key)"
echo "ENDPOINT_KEY=$(cat /keys/shared/endpoint)"
