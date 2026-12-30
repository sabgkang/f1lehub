---
name: f1lehub
description: Upload files to or download files from f1lehub.yo3dp.cc using curl and wget, including exchange names and expiration settings.
---

# f1lehub

Use `https://f1lehub.yo3dp.cc` for the user's file exchange. An exchange name contains 1–64 ASCII letters, digits, underscores, or hyphens and holds one file. A name is not a password: anyone who knows it can access its file. Use a name supplied by the user; if none is supplied and uploading is requested, generate a difficult-to-guess name and return the resulting URL.

## Upload

Use `curl --upload-file` to PUT the file at `https://f1lehub.yo3dp.cc/<name>`. Supply the actual filename in `X-F1lehub-Filename` as a URL-encoded header value; otherwise the server stores the exchange name as the filename. Specify `X-F1lehub-Expiry` if the user requests a retention policy: `download` (default), `1m`, `1h`, or `24h`. Timed policies start after upload completes. The default deletes the file after one completed download, or after seven days if it is never downloaded.

```sh
curl --fail --show-error --upload-file ./report.pdf \
  -H 'X-F1lehub-Filename: report.pdf' \
  -H 'X-F1lehub-Expiry: 1h' \
  https://f1lehub.yo3dp.cc/example-name
```

Check that the requested local file exists and report the share URL after success. The server rejects an occupied name; do not overwrite it or silently switch a user-specified name. The configured server limit is below 2 GiB, and intermediate proxies may impose a lower limit. Do not claim success unless curl succeeds and the server confirms the upload.

## Download

Use `wget` with the exchange URL. If the user specifies a destination, use `-O` with that path and avoid overwriting an existing file unless authorized. Otherwise, use `--content-disposition` to retain the server-provided filename, choosing a suitable destination directory. Report the saved path after success.

```sh
wget --content-disposition https://f1lehub.yo3dp.cc/example-name
```

A completed download may delete a one-time file. Do not download merely to inspect or test availability, and avoid a second download for verification. When metadata is needed before downloading, read `https://f1lehub.yo3dp.cc/api/<name>` without downloading the file. A successful server response can consume a one-time exchange even if the receiving side later fails to save it. Timed files support range downloads; one-time files do not.

When creating temporary files for testing or transfers on this user's machine, use `~/Data1TB` rather than the system partition. Preserve the user's chosen destination and existing files.
