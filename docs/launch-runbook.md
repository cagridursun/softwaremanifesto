# Launch runbook

One small Linux VM with Docker, one application container, Caddy for HTTPS. SQLite allows a single writer, so never run two application containers.

`editor` below means, on the server and in the `deploy/` folder:

```bash
docker compose run --rm editor <command>
```

## 1. What only the owner can supply

| Fact | Where it goes |
| --- | --- |
| Host name (here `softwaremanifesto.org`), with DNS A records for it and for `www` that point to the server (add AAAA records after the IPv6 check in step 5) | `SITE_HOST` in `deploy/.env`, already filled in the example |
| Public GitHub repository with Discussions switched on, used as the public contact channel | `PUBLIC_REPOSITORY_URL` in `deploy/.env` |
| Name or legal title, address and a monitored contact channel of the data controller | `dataController` in `config/data-processing.json` |
| Representative, or "not appointed" with the reason | same file |
| Legal basis, special category assessment and retention period of each purpose | `purposes` in the same file |
| Hosting provider, countries, and what the provider logs for how long | `hosting`, `securityLog` |
| Recipients and cross-border transfer mechanism | `recipients`, `hosting.crossBorderTransfer` |
| Backup arrangement and retention period | `backup` |
| Approval: who approved, and when | `approval` |
| Notice and consent texts in every published language | `config/data-processing.<locale>.json` |
| Which languages are published | `SITE_LOCALES` |
| Whether search engines may list the site | `SEARCH_INDEXING` (`on` or `off`) |
| Whether public comments open, and who reads reports every day | `purposes.comment.enabled` |
| Version id for the first signatures, for example `1.0` | step 5 |
| Where the private backup key and a second copy of the backups are kept | step 6 |

A lawyer should review the texts first, above all the consent sentences, the duties of a site that hosts public comments, and transfers abroad.

## 2. Prepare the server

1. Install Docker with the Compose plugin, and `age` (for example `apt install age`).
2. Open ports 80 and 443 only.
3. Copy the project to the server without `data/`, `.next/`, `node_modules/` and `.env*`. The files must belong to user id 1000, which is the user inside the container: `sudo chown -R 1000:1000 .`
4. In `deploy/`: `cp .env.example .env`, fill it in, then `mkdir -p backups && sudo chown 1000:1000 backups && chmod 700 backups`

## 3. Fill in the data processing details

1. `cp config/live-template/*.json config/`. This gives the Turkish source and the five translations with texts already drafted.
2. Replace every `FILL_IN` in `config/data-processing.json` and in each `config/data-processing.<locale>.json`, and set the `approval` fields. `grep -n FILL_IN config/data-processing*.json` shows what is left (ignore the `example` file).
3. Leave `purposes.comment.enabled` at `false` until comments have been cleared for launch. A purpose that is switched off needs no texts.

The files are read on every request. While something is missing in the Turkish file, the site can be read but accepts no records; while a translation is unfinished, that language accepts none.

## 4. Build and start

```bash
cd deploy
docker compose build
docker compose run --rm caddy caddy validate --config /etc/caddy/Caddyfile
docker compose up -d
docker compose ps
```

`app` must become `healthy`. Caddy obtains the certificate at the first visit to `https://softwaremanifesto.org`.

## 5. Open signing and check

```bash
docker compose run --rm editor version open 1.0 --summary "İlk sürüm imzaya açıldı." --reviewed
docker compose run --rm editor launch check
```

`version open` changes files in `content/`. Copy that folder back to the project, otherwise the next deployment closes signing.

Every `FAIL` line names what to fix. The exit code is 0 only when nothing fails. To launch for reading only, the lines about data processing, notice texts and the open version may stay `FAIL`; the contact page may not.

Then check by hand, on a phone and a computer:

- [ ] The page opens over `https://`, and `http://` redirects to it
- [ ] Sign, reload, withdraw: the count goes up and down again
- [ ] Privacy notice and contact page show the real details in every language
- [ ] IPv6, before publishing an AAAA record: `docker network inspect manifesto_default` shows `"EnableIPv6": true`, and two IPv6 visitors do not share a limit
- [ ] A shared link shows title and image
- [ ] The controller's contact channel receives a test message

## 6. Daily maintenance

Create the backup key **on another computer**: `age-keygen -o manifesto-backup.key`. Put the public part (`age1…`) into `deploy/.env` as `AGE_RECIPIENT`. Without the private key no backup can be read.

Add to root's crontab (`sudo crontab -e`), with the real path:

```
15 3 * * * /srv/manifesto/deploy/maintenance.sh >> /var/log/manifesto-maintenance.log 2>&1
```

It deletes expired records and writes an encrypted backup to `deploy/backups/`; copies older than `backup.retentionDays` are deleted. A copy kept elsewhere must follow the same period. Run the script once by hand and read its output.

Point an uptime monitor at `https://softwaremanifesto.org/api/health`: 200 is healthy, 503 is not.

## 7. Comments and reports

```bash
docker compose run --rm editor report list
docker compose run --rm editor comment hide <id> --reason harassment --note "Targets a person."
docker compose run --rm editor report dismiss <id>
```

On Google Cloud, `deploy/gcp/attention.sh` tells the editor by email that something is waiting. Only numbers leave the server. It needs:

1. a service account on the VM with the role `roles/logging.logWriter` and the scope `logging.write`, nothing more
2. a Cloud Monitoring alert policy on the log `manifesto-attention` with an email notification channel
3. root's crontab: `5 * * * * /srv/manifesto/deploy/gcp/attention.sh >> /var/log/manifesto-attention.log 2>&1`

New comment reports are sent within the hour. Everything that waits is summed up once a day, at 07 UTC. `attention.sh --test` sends the current numbers at once.

Reasons: `personal-data`, `harassment`, `illegal`, `spam`, `other`. The author sees the reason and the note. A hidden comment is deleted after 60 days, the record of a decision after 180 days.

## 8. Update, stop, restore

- **New code:** take a backup, copy the files, then `docker compose build && docker compose up -d`. The database is upgraded when the site starts.
- **Text or configuration only:** copy the files; no rebuild is needed.
- **Stop accepting records:** set `approval.controllerApproved` to `false`. Reading, withdrawal, erasure and the daily purge keep working, and the privacy notice stays readable. Signing alone: `editor version close 1.0`.
- **Restore a backup:** decrypt it on the computer with the key (`age -d -i manifesto-backup.key -o restore.sqlite <file>.age`), copy it to `deploy/backups/restore.sqlite`, make it readable for the container (`sudo chown 1000:1000 backups/restore.sqlite`), then:

```bash
docker compose stop app
docker compose run --rm --entrypoint sh editor -c 'cp /backups/restore.sqlite /data/restore.tmp && rm -f /data/manifesto.sqlite* && mv /data/restore.tmp /data/manifesto.sqlite'
docker compose run --rm editor after-restore
docker compose run --rm editor purge
docker compose start app
rm backups/restore.sqlite
```

`after-restore` deletes or hides again whatever was deleted or hidden after the backup was made. Never delete or replace `tombstones.sqlite`; it holds that list. Rehearse a restore once before launch.

## Suggestions as GitHub issues (optional)

By default only the editor reads suggestions. To open each one as a public issue instead:

1. In `config/data-processing.json` and its five translations, rewrite the texts of `purposes.suggestion`, the recipients and the cross-border transfer: the text becomes public and goes to GitHub in the United States. Give the consent text a new `consentTextVersion` and the notice a new version, and have a lawyer read them. Do not set the switch yet.
2. On your own machine, run `npx tsx scripts/github-app.ts https://github.com/<owner>/<name> https://<site>` and open the address it prints. GitHub asks you to create the app and to install it; choose only this repository. The key is saved to `config/github-app.json`, which git ignores.
3. Create the labels `suggestion` and `from-site` in the repository.
4. Copy the configuration files and `github-app.json` to `config/` on the server, readable by user 1000 only.
5. Set `"publishToGitHub": true` under `purposes.suggestion`. It takes effect at once. `launch check` confirms the key, and that every translated consent text names GitHub.

Suggestions sent before the switch stay private. If GitHub does not answer, a suggestion waits and is sent again every five minutes; at most 30 new issues are opened per hour. Withdrawing a suggestion deletes its issue. Where GitHub does not let the app delete, the app empties and closes the issue, and the daily email counts it until you delete it by hand (its old text stays in the edit history until then).

To stop, set the switch back to `false` with the earlier texts. Withdrawals keep working as long as the key is there.
