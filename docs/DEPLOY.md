# Putting private rooms online

Private rooms need one small server that you and your friends can reach over the internet. This guide sets it up with Docker: one command to set up, one command to update.

The bot games, drills, history and stats do not need any of this. They run in each browser on their own.

## Before you start

- **Keep it apart from work.** Use a personal machine and a personal domain or Cloudflare account. Do not run this on a computer, network or cloud account that holds RC Partners or client data, and do not use a work email address for the certificate.
- **A machine that stays on** while you play: a home PC, a small Linux box, a NAS that runs Docker, or a cheap cloud server. It needs about 1 GB of memory and 2 GB of disk.
- **Docker.** On Windows or Mac, install Docker Desktop. On Linux, install Docker Engine with the Compose plugin.
- **Git**, to download PokerMate and its updates.
- **A web address.** Either:
  - **Option A, port 443:** a domain name (for example `poker.yourname.com`) pointing at the machine, and ports 80 and 443 forwarded to it on your router. Caddy, the web server in this package, gets the free HTTPS certificate by itself.
  - **Option B, Cloudflare Tunnel:** a free Cloudflare account with your domain on it. No ports are opened on your router. Use this if you can't or would rather not forward ports.

## Set up (once)

1. Download PokerMate:

   ```
   git clone https://github.com/piusrick/pokermate.git
   cd pokermate
   ```

2. Copy `deploy/.env.example` to `deploy/.env` and fill it in:
   - **Option A:** `SITE_ADDRESS` is your web address (for example `poker.yourname.com`), `ACME_EMAIL` a personal email address for certificate notices, `TRUSTED_PROXIES=127.0.0.1/32`, and `TUNNEL_TOKEN` left empty.
   - **Option B:** in the Cloudflare dashboard, create a tunnel (Zero Trust, Networks, Tunnels), add a public hostname such as `poker.yourname.com` with the service `http://web:80`, and copy its token. Then set `SITE_ADDRESS=:80`, `TRUSTED_PROXIES=private_ranges` and `TUNNEL_TOKEN` to the token.

3. Start it. This is the one set-up command:
   - **Option A:**

     ```
     docker compose -f deploy/docker-compose.yml up -d --build
     ```

   - **Option B:**

     ```
     docker compose -f deploy/docker-compose.yml --profile tunnel up -d --build
     ```

   The first build takes a few minutes. After that, the server starts by itself whenever the machine restarts.

4. Check it: open `https://<your web address>/health`. It should show `{"ok":true}`. Then open `https://<your web address>/rooms`, create a room and send the invite link to a friend.

## Update

When a new version is out, run this from the `pokermate` folder. It is the one update command:

```
git pull && docker compose -f deploy/docker-compose.yml up -d --build
```

(Add `--profile tunnel` after `deploy/docker-compose.yml` for Option B.) Games in progress end when the server restarts, so update when no one is playing.

## What runs

| Part     | What it does                                                                                                                             |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `server` | The room server. Deals the cards, runs the timers and keeps room hands in a small database. Runs as a normal user, not as administrator. |
| `web`    | Caddy. Serves the PokerMate app, passes room traffic to the server, and handles HTTPS.                                                   |
| `tunnel` | Option B only. Connects to Cloudflare so friends can reach the server without open ports.                                                |

## Backups and logs

- **Backups:** every day the server copies its database to a backup file, one per weekday, so the last 7 days are kept. To copy them off the machine:

  ```
  docker compose -f deploy/docker-compose.yml cp server:/data/backups ./room-backups
  ```

- **Old room hands** are deleted automatically, 30 to 90 days after a room closes, as the host chose when creating it.
- **Logs** are kept in files of up to 10 MB, 14 files per part, so they never fill the disk. To read the latest:

  ```
  docker compose -f deploy/docker-compose.yml logs --tail 100
  ```

## Stop or remove

- Stop: `docker compose -f deploy/docker-compose.yml down`
- Remove everything, including all room data and backups: `docker compose -f deploy/docker-compose.yml down -v`

## Good to know

- The server keeps only nicknames, room settings and room hands. No email addresses, no accounts and no money values.
- Rooms are play money only. Chips have no value, and rooms must never be used to settle real-money games.
- If friends can't connect, check `/health` first, then the logs. With Option A, check that ports 80 and 443 reach the machine and that the domain points at your current internet address.
