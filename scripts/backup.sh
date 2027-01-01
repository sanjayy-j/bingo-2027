#!/usr/bin/env bash
# Saves the players and the game's data in one encrypted file.
#   DATABASE_URL=... BACKUP_PASSWORD=... scripts/backup.sh <output file>
# Files kept by GitHub for a public repository can be downloaded by anyone who
# is signed in, so this never writes an unencrypted copy.
set -euo pipefail
output=$1

if [ -z "${DATABASE_URL:-}" ]; then
  echo "Set the BACKUP_DATABASE_URL secret first. See Backups in the README." >&2
  exit 1
fi
if [ "$(printf %s "${BACKUP_PASSWORD:-}" | wc -m)" -lt 24 ]; then
  echo "BACKUP_PASSWORD must have at least 24 characters." >&2
  exit 1
fi

# Takes the address apart, so the password works as typed, whatever symbols it
# has. Error messages would otherwise show pieces of it in the public log.
pattern='^postgres(ql)?://([^:]+):(.+)@([^:@/]+):([0-9]+)/([^/?]+)$'
if ! [[ "$DATABASE_URL" =~ $pattern ]]; then
  echo "BACKUP_DATABASE_URL is not in the expected form. See Backups in the README." >&2
  exit 1
fi
password=${BASH_REMATCH[3]//\\/\\\\}
password=${password//\'/\\\'}
connection="host=${BASH_REMATCH[4]} port=${BASH_REMATCH[5]} dbname=${BASH_REMATCH[6]} user=${BASH_REMATCH[2]} password='$password'"

# PG_DUMP may be several words, such as a docker command.
# shellcheck disable=SC2086
${PG_DUMP:-pg_dump} "$connection" --data-only --no-owner \
  --table 'auth.users' --table 'auth.identities' --table 'public.*' |
  gzip |
  gpg --batch --quiet --symmetric --cipher-algo AES256 --pinentry-mode loopback \
    --passphrase-file <(printf %s "$BACKUP_PASSWORD") --output "$output"

# Proves that the file opens and that the dump inside reached its end.
gpg --batch --quiet --decrypt --pinentry-mode loopback \
  --passphrase-file <(printf %s "$BACKUP_PASSWORD") "$output" |
  gunzip | grep -c "PostgreSQL database dump complete" >/dev/null
echo "Saved $output ($(wc -c <"$output") bytes)"
