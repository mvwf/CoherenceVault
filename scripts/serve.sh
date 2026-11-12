#!/usr/bin/env bash
# Browse Coherence Vault locally: rebuild the SQLite view, then serve it read-only with Datasette.
#   pip install -r requirements-ui.txt
#   scripts/serve.sh            -> http://127.0.0.1:8001
#   scripts/serve.sh 8010       -> another port
# From another machine, tunnel the port: ssh -L 8001:127.0.0.1:8001 <lab-server>
set -euo pipefail
cd "$(dirname "$0")/.."
python scripts/build.py
exec datasette serve -i data/build/cvault.sqlite -m ui/metadata.yml -h 127.0.0.1 -p "${1:-8001}" \
  --setting sql_time_limit_ms 3000 --setting default_page_size 100
