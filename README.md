A File Exchange hub like cl1p.net

# f1lehub

![f1lehub demonstration](f1lehub-demo-20s-v3.gif)

[繁體中文](README_zh.md)

f1lehub is a self-hosted temporary file exchange backed by a private Telegram channel. Like cl1p.net, it uses a simple, user-chosen URL to move data between devices; f1lehub exchanges files rather than text.

## Project scope

- One exchange name holds one file at a time. Names consist of 1–64 ASCII letters, numbers, underscores, or hyphens.
- Upload and download through a web browser. Command-line users can upload with `curl` and download with `wget`.
- Choose deletion after the first completed download (the default), or after one minute, one hour, or 24 hours.
- The service administrator logs in to Telegram once; exchange users do not need an account or a Telegram login.
- The administrator's private Telegram channel stores file content. SQLite stores exchange metadata, including the file's Telegram message ID and deletion time.
- Docker Compose is provided for deployment behind an HTTPS reverse proxy or Cloudflare Tunnel.

Exchange names are not passwords. Anyone who knows or guesses a name can view and download its file, and an unused name can be claimed by anyone. The service does not provide user accounts, private exchanges, or a user interface for deleting or replacing a file. Existing exchanges cannot be overwritten. Empty files are currently unsupported.

## Use in a browser

1. Open an exchange URL, for example `https://files.example.com/112233`.
2. If the name is available, select a deletion option, then select **Upload** and choose a file. The upload starts after you select the file.
3. Share the same URL. When the name is in use, the page shows the file and a **Download** button.

Alternatively, enter an exchange name on the home page and select **Open**. The name field and **Open** button are hidden when an exchange URL is already open.

After the file is deleted, the name becomes available again. An upload already in progress reserves its name.

## Command-line use

Upload with the default **delete after download** policy:

```sh
curl --fail --upload-file ./report.pdf https://files.example.com/aabbcc
```

A raw `curl --upload-file` request does not include the local filename, so f1lehub uses the exchange name as the stored filename. Supply an optional URL-encoded filename header and deletion policy when needed:

```sh
curl --fail --upload-file ./report.pdf \
  -H 'X-F1lehub-Filename: report.pdf' \
  -H 'X-F1lehub-Expiry: 1h' \
  https://files.example.com/aabbcc
```

Valid `X-F1lehub-Expiry` values are `download` (default), `1m`, `1h`, and `24h`. URL-encode non-ASCII characters in the filename header.

Download the same exchange with:

```sh
wget https://files.example.com/aabbcc
```

By default, `wget` saves using the URL's last path segment. Use `wget --content-disposition URL` to use the stored filename, or `wget -O report.pdf URL` to choose a local filename. Other HTTP clients can use the explicit download URL `https://files.example.com/download/aabbcc`.

## Retention and downloads

Timed retention starts when Telegram confirms the upload, not when the file is downloaded. For example, **After 1 minute** expires one minute after upload completes, whether or not anyone downloads the file. Until expiry, a timed file can be downloaded more than once and supports HTTP Range requests. After expiry, the file is no longer available and the service retries Telegram deletion if needed. The seven-day maximum described below applies only to the **delete after download** policy.

For **delete after download**, only one download can run at a time. The service deletes the file after the server finishes sending the complete response; it cannot verify that the recipient saved the bytes. An interrupted download remains available for another attempt. Range downloads are not supported for this policy. Files that are never downloaded expire after seven days.

## Set up a new administrator account

For a new, independent f1lehub installation, the administrator should use their own Telegram account, application credentials, and an **empty, separate data volume**:

1. Create a Telegram account using an official Telegram app, and keep access to that account on your phone.
2. Sign in to [my.telegram.org](https://my.telegram.org), open **API development tools**, and complete the form to obtain your own `api_id` and `api_hash`. See [Telegram's instructions](https://core.telegram.org/api/obtaining_api_id). These are application credentials, not a bot token or your account's login code.
3. Get a copy of this project, configure a host address and HTTPS hostname for your installation, and follow the Docker setup below using your own credentials. Use a fresh Docker volume. If another installation exists on the same host, give the new Compose project a distinct project name and use a different host address or port. Do not delete or reuse an existing installation's data volume merely to switch accounts: it contains that installation's session, channel information, and file index.
4. After starting the service, open its complete administrator setup URL from the logs. Enter the phone number associated with your Telegram account. Telegram may send the verification code to the Telegram app on your phone; enter it on the setup page, followed by your two-step verification password if requested.
5. Once login succeeds, f1lehub creates its private storage channel and enables the exchange. Future visitors use exchange URLs without logging in to Telegram. Keep your API credentials, session, and administrator setup URL private.

The setup page currently does not support Telegram's email verification flow. The instructions above describe a new installation, not a migration of an existing installation to a different Telegram account.

## Deploy with Docker Compose

Requirements: Docker with Compose, a Telegram user account, Telegram application API credentials, and enough persistent disk space for temporary uploads. Replace `files.example.com` in the examples with your own hostname. The defaults bind only `127.0.0.1:9000` and do not assume a public hostname.

1. Copy the example configuration and edit it with your own Telegram API credentials:

   ```sh
   cp .env.example .env
   # Edit .env: set TELEGRAM_API_ID and TELEGRAM_API_HASH.
   ```

   Optional values in `.env` control the host binding and administrator setup origin. For a public setup URL, set `PUBLIC_BASE_URL=https://files.example.com` to your actual HTTPS origin. Do not put a path in that value.

2. Pull the prebuilt GHCR image and start the service:

   ```sh
   docker compose pull
   docker compose up -d
   ```

   The image is `ghcr.io/sabgkang/f1lehub:latest`. To build locally instead, run `docker compose -f compose.yaml -f compose.build.yaml up -d --build`. The prebuilt image is built for Linux `amd64` and `arm64` by the repository's GitHub Actions workflow.

3. View the administrator setup URL:

   ```sh
   docker compose logs f1lehub
   ```

   Open the complete local URL, including the token after `#`. Enter your international-format phone number, the Telegram verification code, and your two-step verification password if requested. On success, the service creates a private channel if needed and enables the exchange. Keep the setup URL private. If you change the host binding or host port, adjust the local URL accordingly. The web setup does not currently support Telegram's email verification flow.

4. Configure HTTPS for your own public hostname. For example, a Cloudflare Tunnel running on the same host can route `files.example.com` to `http://127.0.0.1:9000`. To use the public administrator setup URL, configure `PUBLIC_BASE_URL`, preserve the public Host, and forward `X-Forwarded-Proto: https`. Configure proxy and Cloudflare upload limits and timeouts for the file sizes you need. If the tunnel runs on a different machine, set `BIND_ADDRESS` to an appropriate reachable interface and restrict network access; configure `SETUP_ALLOWED_HOST` only if the setup page must also accept that LAN host.

### Access from another machine

If a reverse proxy or tunnel runs on the same host, it can use `127.0.0.1:9000`; a public website does not by itself require changing the bind address. If the proxy, tunnel, or client needs to connect from another machine, find an address assigned to the host:

```sh
ip -4 addr show
```

Choose the `inet` address of the network interface reachable from that machine, excluding `127.0.0.1`. For example, if the address is `192.168.1.10`, update `.env`:

```dotenv
BIND_ADDRESS=192.168.1.10
# Only needed to open the administrator setup page through this LAN address:
SETUP_ALLOWED_HOST=192.168.1.10
```

Replace the example with your own address, then run `docker compose up -d` to apply the change. An address shown by `ip addr` may be private; binding to it does not by itself make the service reachable from the internet. Public access also requires a suitably configured tunnel or routing, firewall rules, and HTTPS. Use HTTPS for the administrator setup page because it handles Telegram login details.

The Telegram API ID and hash identify the application; the administrator's Telegram login authorizes access to the storage account. The saved session normally survives restarts. If it is revoked or lost, the administrator must log in again. The Compose volume `f1lehub-data` contains the session, channel information, SQLite index, and temporary uploads. Back it up and protect it, along with `.env`, from unauthorized access. Do not commit credentials or session data.

### Configuration

| Variable | Default | Purpose |
|---|---|---|
| `TELEGRAM_API_ID`, `TELEGRAM_API_HASH` | Required | Telegram application credentials. |
| `MAX_FILE_BYTES` | 1900 MiB | Maximum file size in bytes; must be a positive integer below 2 GiB. |
| `DATA_DIR` | `./data` locally; `/data` in Docker | Persistent data and temporary upload directory. |
| `PORT` | `9000` | Application listening port; fixed to `9000` by Compose. |
| `HOST` | `127.0.0.1` locally; `0.0.0.0` in Docker | Application listening address inside its environment. |
| `BIND_ADDRESS`, `HOST_PORT` | `127.0.0.1`, `9000` | Compose host-side address and port. |
| `PUBLIC_BASE_URL` | Unset | Enables a public administrator setup URL for the configured HTTPS host. |
| `SETUP_ALLOWED_HOST` | Unset in Compose; derived from `HOST` locally | Additional host accepted for the administrator setup page. |

The full file is temporarily stored in the data directory before upload to Telegram. Concurrent uploads each need disk space. If changing Docker's data path or port, update its volume or port mappings accordingly.

## Local development and tests

```sh
npm ci
npm start
npm test
```

The local server defaults to `127.0.0.1:9000` and writes to `./data`. Open the complete administrator setup URL printed on startup. The local data directory and Docker volume are separate, so each needs its own login. To listen on a different local interface, set `HOST` to an address assigned to your machine.

Automated tests use a fake storage backend and exercise HTTP, `curl`, `wget`, and administrator setup; they do not contact Telegram. Real Telegram tests have covered text files, binary files up to 11 MiB, range downloads, and timed cleanup. A locally built Docker image was also tested with an existing Telegram session and a 64 KiB binary upload and download. A complete fresh installation from GHCR and files near the configured size limit have not yet been verified end to end.

## Current limitations

This is an early implementation. There is no rate limiting, aggregate disk quota, or abuse management; add appropriate protections before exposing the service publicly. A crash after Telegram accepts an upload but before its message ID is saved can leave an orphaned Telegram message. Losing the SQLite index prevents normal discovery and cleanup of associated Telegram messages. The reverse proxy and its TLS configuration are not included. Cloudflare or another proxy may impose a lower upload limit or shorter timeout than the application.

## License and attribution

f1lehub is licensed under the [MIT License](LICENSE). The project was created using OpenAI Codex, an AI coding agent, with human direction.
