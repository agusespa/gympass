<p align="center"> <img src="web/static/icons/icon-192-51ddd023e749.png" alt="Gym Tracker Icon" width="128"> </p>

# Gympass

A self-hosted, offline-first web app for logging gym workouts.

- **Routines**: reusable templates with sets and rep ranges. Workouts start from the weights and reps of your last session.
- **Workouts**: weight, reps and rest per set, with warm-ups, supersets and a live timer.
- **Body measurements**: weight, body fat and circumferences, with trends and a reminder when they get old.
- **Offline-first**: your data lives on the phone and syncs to your server.
- **Integrations**: an HTTP API and a webhook for automations, and MCP for AI assistants.

## Hosting

You need a server with Docker Compose and a domain on Cloudflare. The provided [`docker-compose.yml`](docker-compose.yml) runs `ghcr.io/agusespa/gympass` next to `cloudflared`.

1. In Cloudflare Zero Trust, create a tunnel and copy its token. Add a public hostname to it, e.g. `gym.example.com`, pointing to `http://gym-tracker:8080`.
2. Protect that hostname with Access, as described in [Authentication](#authentication).
3. On the server, put `docker-compose.yml` in a folder, with a `.env` next to it containing `TUNNEL_TOKEN=<your tunnel token>`.
4. Create the data folder, which the container's user (UID 65532) must own:

   ```bash
   mkdir -p data && sudo chown 65532:65532 data
   ```

5. Run `docker compose up -d`, open `https://gym.example.com` on your phone and add it to your home screen.

To update, run `docker compose pull && docker compose up -d`.

## Authentication

Gympass has no login of its own, and that includes its API and MCP. Cloudflare Access is what protects it:

> [!IMPORTANT]
> Never publish the container's port. Anything that can reach it directly can read and change your data, including other containers on the same Docker network, so only run services you trust there.

- **You, in the browser**: create a self-hosted Access application covering the whole hostname, with an Allow policy for your own email address.
- **Automations on the same Docker network** (e.g. n8n): call `http://gym-tracker:8080` directly. No credentials are needed.
- **Scripts and MCP clients elsewhere**: create an Access service token, allow it with a **Service Auth** policy, and send its `CF-Access-Client-Id` and `CF-Access-Client-Secret` headers with every request.
- **AI assistants that log in with OAuth** (e.g. Claude on the web or phone): turn on **Managed OAuth** in the Access application's advanced settings and add the assistant's callback URL to the allowed redirect URIs. For Claude, these are `https://claude.ai/api/mcp/auth_callback` and `https://claude.com/api/mcp/auth_callback`. Then add `https://gym.example.com/mcp` as a custom connector, leaving the OAuth client fields empty.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `WEBHOOK_URL` | unset | Where to POST finished workouts. Off when unset. |
| `WEBHOOK_SECRET` | unset | Sent to the webhook as `Authorization: Bearer <secret>`. |
| `WEBHOOK_DELAY` | `30s` | Wait after the last change before sending. |
| `DB_PATH` | `/app/data/gym.db` | Database file. |
| `PORT` | `8080` | Listen port. |

The webhook sends `workout.saved` when a workout is finished or edited and `workout.deleted` when it's deleted. The same workout can arrive more than once, so upsert on `workout.id`.

Prometheus metrics are at `/metrics`.

## Backups

Everything is in `./data/gym.db` (SQLite). Back it up with `sqlite3` rather than by copying the file, which can miss recent changes:

```bash
sqlite3 ./data/gym.db ".backup '/path/to/backup.db'"
```

To restore, stop the app, delete `gym.db-wal` and `gym.db-shm`, copy the backup over `gym.db`, make sure UID 65532 owns it, and start the app again.
