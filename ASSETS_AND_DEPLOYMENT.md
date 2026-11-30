# Assets and Deployment Manifest

This manifest defines what the beta needs before public deployment. It does not
represent third-party endorsement or permission to reuse third-party data.

## 1. Repository assets already included

### ESO Creator Resources

Source:
<https://www.elderscrollsonline.com/en-us/community>

The supplied 2025 ESO Brand Guide was inspected on November 29, 2026. It
describes visual presentation rules but does not itself establish a license for
this website. The community page offers a creator resources download, but its
availability alone does not establish permission for every use. The separately
supplied group image's provenance has not been independently verified.
These images are not included in the current deployment or source tree; use
requires documented permission and applicable terms review.

Rules:

- Keep visible unofficial/not-endorsed wording.
- Do not use ESO branding as the Tamriel Guilds or Tamriel Armory primary logo.
- Do not imply that ZeniMax, Bethesda or ESO operates or verifies the platform.
- Consult the official 2025 Brand Guide for clear-space, contrast and lockups
  if permission for a particular use is obtained.
- Replace 2025 artwork when the team chooses to use a later creator package.
- Do not assume the package grants unrestricted reuse or commercial rights.

### Original platform assets

The decorative `public/original/realm.svg` scene is original to this project and
is bundled under `dist/assets/original/realm.svg` for Pages. It depicts a generic
fantasy landscape, not an ESO asset.

Still needed for a more complete presentation:

- Tamriel Guilds wordmark and icon.
- Tamriel Armory wordmark and icon.
- Guild emblem placeholders and upload fallback.
- Character avatar placeholders.
- Event, trial, dungeon, PvP and role icons.
- Open Graph social-preview image.
- Favicon and mobile app icon.
- Empty/error/loading illustrations.
- PWA manifest if mobile installation is requested.
- Legal notice, privacy notice and cookie notice design.

All original assets should be versioned in `public/` or a CDN and identified
with a source, license and creation date.

## 2. External ESO and community resources

### Update and patch-source hierarchy

1. Official ESO patch notes and official ESO Community resources.
2. ESO-Hub for cross-reference, build navigation and set/skill exploration.
3. UESP for lore and older long-standing reference; verify anything current
   against official patch notes.
4. Hyperioxes for current build presentation concepts and patch labels.
5. AlcastHQ for role/class navigation concepts and public build examples.

No third-party text, artwork or build tables should be copied without a
published license or written permission. Store independent wording and original
game-mechanic data structures instead.

### Community and integration references

- ESO official Community: <https://www.elderscrollsonline.com/en-us/community>
- ESO-Hub: <https://eso-hub.com/>
- ESO-Hub builds: <https://eso-hub.com/en/builds>
- ESO-Hub sets: <https://eso-hub.com/en/sets>
- ESO-Hub skillbook: <https://eso-hub.com/en/skills>
- UESP ESO: <https://en.uesp.net/wiki/Online:Main_Page>
- ESO Logs: <https://www.esologs.com/api/docs>
- ESOUI: <https://www.esoui.com/addons.php>
- ESO add-on terms:
  <https://account.elderscrollsonline.com/en-us/add-on-terms>
- ESO add-on Lua reference and community usage:
  <https://esodecoded.com/dev/api>

ESO data integrations require a license, permission or terms review as
applicable. No official public character API or automatic synchronization
should be claimed.

On November 29, 2026, the ESO-Hub [terms of use](https://eso-hub.com/terms-of-use)
explicitly prohibited scraping or harvesting without written permission. It is
a reference, not an authorized feed. The official community page lists a
console add-on uploader, but that alone does not establish that an export or
web integration is feasible or permitted on consoles.

The official forum has an [Update 51 live-patch announcement](https://forums.elderscrollsonline.com/en-gb/discussion/699461/update-51-live-patch-notes-all-platforms).
The forum returned HTTP 403 to a direct fetch on November 29, 2026; no complete,
licensed or current item/skill catalog has been verified from it. Subsequent
patches must also be checked before publishing version-specific calculations.

## 3. Updateable game-data model

Create versioned records for:

- ESO game version and patch increment
- DLC/chapter and season
- Platform and region
- Classes and subclasses
- Races
- Alliances
- Skill lines and morphs
- Champion disciplines and stars
- Mundus stones
- Items and quality levels
- Sets and bonus thresholds
- Armor, weapon and jewelry slots
- Traits and enchantments
- Buff/debuff names and effects
- Consumables
- Achievements and account/character scope
- Source URL or licensed feed
- Source retrieval date
- Data publication date
- Verification state

Every build or profile field must show whether it is:

- Live
- Imported
- User-submitted
- Manually configured
- Community-verified
- Officially verified

## 4. Runtime deployment assets

Required:

- A domain and DNS zone for beta and production.
- An HTTPS reverse proxy or managed certificate.
- A persistent volume or managed SQLite-compatible backup location.
- Container registry or a provider that builds from the repository.
- Environment variables from `.env.example`.
- A securely backed-up, persistent Pages `TWO_FACTOR_KEY` secret (32 random
  bytes, hexadecimal) for authenticator enrollment. Do not overwrite or delete
  it: rotation is not implemented and users would need their recovery codes.
- Daily database backup and restore testing.
- Monitoring and uptime checks for `/health`.
- Error monitoring.
- Privacy, abuse, moderation and data-retention policy pages.
- Bot, spam and login protection.
- Email provider for verification and password recovery.
- Image upload storage and antivirus/sanitization policy.
- CAPTCHA or equivalent abuse protection when traffic warrants it.
- Cookie and privacy disclosures.

Optional beta integrations:

- ESO Logs OAuth client credentials
- External data CDN
- Observability and log aggregation
- Analytics with consent
- Status page
- Transactional email templates
- CDN image transformation
- Object storage for future guild images

## 5. Secrets and credentials

Do not commit:

- Database credentials
- ESO Logs OAuth secrets
- Email provider credentials
- Discord bot tokens
- Session signing secrets
- Upload-provider keys
- Analytics private keys
- Hosting credentials

Use environment variables or the hosting provider's secret manager. `.env`
must remain local and is not committed.

## 6. Beta launch checklist

- Replace the beta origin in `.env` and set `PUBLIC_ORIGIN`.
- Set `SECURE_COOKIES=1` behind HTTPS.
- Attach the persistent `/data` volume.
- Back up and restore a database snapshot.
- Configure DNS, HTTPS and domain forwarding.
- Configure password-reset email.
- Enable login, registration and upload abuse limits.
- Add privacy, terms and community-guidelines routes.
- Verify public/private profile authorization in a deployed environment.
- Test search and profile/share URLs.
- Add monitoring for `/health`.
- Add CSP, security headers and cookie testing.
- Test desktop and mobile visual layouts.
- Verify uploaded assets and SVG sanitization.
- Mark every beta build and external statistic with source/version metadata.
- Publish a limitations page that explicitly says no game synchronization exists.
- Provide moderation and report workflow.
- Keep the beta closed or rate-limited until abuse controls are ready.

## 7. Container beta launch

Copy `.env.example` to `.env`, set the public HTTPS origin, then run:

```sh
docker compose up --build -d
curl https://your-beta.example.org/health
```

Before public DNS launch, test the container at an approved staging hostname.

## 8. Cloudflare temporary Quick Tunnel

No Cloudflare account or DNS zone is required for a development preview:

```sh
cloudflared tunnel --url http://127.0.0.1:3214
```

Quick Tunnels are not production hosting. The hostname changes after every
restart, the URL has no uptime guarantee and account-less tunnels are limited
to temporary development use. Use a named authenticated Cloudflare Tunnel or a
managed host for permanent beta and production deployments.

## 9. Persistent Cloudflare Pages beta

The live beta is deployed at:
<https://tamriel-community.pages.dev/>

It uses a Cloudflare Pages Worker and remote D1 database. Migrations through
`0015_discord_directory.sql` have been applied to the live database. These were
applied explicitly rather than tracked by Wrangler's migration registry; do not
replay the initial schema against it. Check the current schema and migration
history before applying a new additive migration.

On Windows, deploy the already-migrated worker with:

```powershell
wrangler.cmd pages deploy dist --project-name tamriel-community --branch main
```

The Pages production deployment branch is `main`; this does not merge source
commits into the Git `main` branch.

### Recovery

Cloudflare [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)
provides automatically created point-in-time recovery bookmarks: up to seven
days on the Workers Free plan or 30 days on Paid. On November 29, 2026,
`wrangler.cmd d1 time-travel info tamriel-community-beta` successfully returned
a current bookmark and `d1 list` identified the production backend. A separate
disposable D1 database was restored to a bookmark after modifying a test row;
the original value was verified and the disposable database deleted. No live
data was restored or copied.

Before a migration, record a current bookmark and UTC time in an access-controlled
operator log. Restoring is destructive, cancels in-flight queries, and overwrites
the live database; it must not be used as a test against live data. Follow
Cloudflare's documented restore procedure during a real incident and preserve
the undo bookmark returned by the command. Repeat recovery drills on isolated
non-production databases with disposable data. Longer retention and a separate
encrypted export strategy remain to be established.
