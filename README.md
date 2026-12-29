# Sambhal on Hostinger VPS

Source code and deploy files for **Sambhal** (`sambhal.app`).

| Path | What it is |
|---|---|
| `DEPLOY-GUIDE.md` | Step-by-step Hostinger VPS deploy |
| `source/` | API, family app, staff app, admin panel |
| `server/` | Files that go on the VPS in `/opt/sambhal` |
| `SHA256SUMS` | Checksums for the original package |

The built Docker image (`server/sambhal-site-*.tar.gz`) is not in this repo. Build it from `source/` as described in `DEPLOY-GUIDE.md`.

Do not commit `.env`, backup keys, database dumps, or photos.
