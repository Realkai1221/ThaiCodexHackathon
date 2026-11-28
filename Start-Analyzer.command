#!/bin/zsh
set -eu
cd -- "$(dirname -- "$0")"

if curl -fsS --max-time 2 http://127.0.0.1:8765/health 2>/dev/null | grep -Eq '"printedClaims"[[:space:]]*:[[:space:]]*true'; then
  echo "The SureKon analyzer is already running. Return to the upload page."
  exit 0
fi

if [[ ! -x analyzer/.venv/bin/python ]]; then
  interpreter=''
  for candidate in python3.12 python3.11 python3; do
    if command -v "$candidate" >/dev/null && "$candidate" -c 'import sys; sys.exit(sys.version_info < (3, 11))'; then
      interpreter="$candidate"
      break
    fi
  done
  if [[ -z "$interpreter" ]]; then
    echo "Install Python 3.12 for macOS, then open Start-Analyzer.command again."
    exit 1
  fi
  "$interpreter" -m venv analyzer/.venv
fi

python=analyzer/.venv/bin/python
if ! "$python" -c 'import analyzer.server' 2>/dev/null; then
  echo "Installing the local clip analyzer. First-time setup needs internet access."
  "$python" -m pip install --disable-pip-version-check -r analyzer/requirements.txt
fi

echo "Starting the analyzer. The first run downloads the Thai speech model."
echo "Keep this window open. On the upload page, select Check connection, then Check clip."
exec "$python" -m analyzer.server
