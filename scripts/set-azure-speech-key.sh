#!/bin/sh
# Put the Azure Speech key into Supabase's secrets, from the clipboard.
#
#   sh scripts/set-azure-speech-key.sh
#
# Run it, THEN copy KEY 1 on the resource's "Keys and Endpoint" page. It waits
# for a key to turn up in the clipboard, so the order does not matter and the
# command that started it cannot be what gets stored — which is what happened
# the first time: copying the command to run it replaced the key that had just
# been copied.
#
# The key is never printed. Clipboard contents are only sent to Azure when they
# look like a key (letters and digits, 32 to 100 of them), and only stored when
# Azure accepts them.

REGION="${AZURE_SPEECH_REGION:-eastus}"
PROJECT_REF="sbwkwfqjpbwmacmrprwn"
WAIT_SECONDS=90

accepted() {
  status=$(curl -s -o /dev/null -m 8 -w '%{http_code}' -X POST \
    "https://$REGION.api.cognitive.microsoft.com/sts/v1.0/issueToken" \
    -H "Ocp-Apim-Subscription-Key: $1" -H 'Content-Length: 0')
  [ "$status" = "200" ]
}

waited=0
told=0
while [ "$waited" -lt "$WAIT_SECONDS" ]; do
  key=$(pbpaste | tr -d '[:space:]')
  case "$key" in
    ''|*[!A-Za-z0-9]*) ;;
    *)
      if [ "${#key}" -ge 32 ] && [ "${#key}" -le 100 ] && accepted "$key"; then
        if supabase secrets set AZURE_SPEECH_KEY="$key" --project-ref "$PROJECT_REF" >/dev/null 2>&1; then
          echo "Azure accepted the key. It is now AZURE_SPEECH_KEY in Supabase."
          exit 0
        fi
        echo "Azure accepted the key, but Supabase would not store it. Is the CLI signed in?"
        exit 1
      fi
      ;;
  esac
  if [ "$told" -eq 0 ]; then
    echo "Waiting for the key. Copy KEY 1 on the Azure page now (up to $WAIT_SECONDS seconds)..."
    told=1
  fi
  sleep 2
  waited=$((waited + 2))
done

echo "No valid key reached the clipboard in $WAIT_SECONDS seconds. Nothing was changed."
exit 1
