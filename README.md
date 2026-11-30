# Tamriel Armory

An independent, self-reported character armory for The Elder Scrolls Online.
Not affiliated with or endorsed by ZeniMax Online Studios or Bethesda.

## Run locally

Persistent Cloudflare Pages beta:
<https://tamriel-community.pages.dev/>

The Pages deployment uses remote D1 persistence. The Quick Tunnel remains a
local development preview and is not required for the persistent beta.

Requires Node.js 24. Run `node server.js` and open http://127.0.0.1:3000.
Data is stored in `data\armory.sqlite`. Set `ARMORY_DB` to choose another
database, `PORT` to change the port, and `HOST` to change the bind address.
Run `node --test` for the automated tests.

Accounts are local to this application, not ESO accounts. Signed-in users can
create a single-use recovery code in account settings and store it safely
before they lose access. When configured, optional authenticator-app two-factor
authentication requires a saved recovery code and a manually entered time-based key. A reset
consumes the recovery code, disables two-factor authentication and signs out
all sessions. Anyone holding that code can reset the account; store it securely.
There is no email recovery or email verification; an account without a saved
code cannot be recovered through the site. Signed-in users can permanently delete their
account and associated application data from the footer. The beta's `/privacy`
notice describes visibility, messages, deletion and recovery limitations; it is
not a completed legal or privacy review. For a public deployment, use HTTPS, set
`SECURE_COOKIES=1`, configure `PUBLIC_ORIGIN` to the exact HTTPS origin,
back up the database, and provide appropriate operational security, abuse
prevention, privacy and account-recovery procedures. The built-in in-memory
login rate limiter in the local server is not a distributed production abuse
control. The Pages Worker uses a D1-backed per-IP fixed-window limit on login
and registration; it does not prevent distributed attacks, and accounts do not
yet have email verification. Authenticator attempts also have a per-account
limit and accepted codes cannot be reused. Hashed
time-window/IP buckets are stored temporarily for throttling.

Two-factor setup requires `TWO_FACTOR_KEY`: a persistent, secret 32-byte random
key encoded as 64 hexadecimal characters. Configure it as a Cloudflare Pages
production secret or an environment variable for the local server. Back it up
securely outside the repository. Never replace or delete it while accounts have
two-factor enabled: existing authenticator secrets would become unreadable.
Key rotation is not yet implemented; affected users would need their saved
recovery codes to regain access if the key is lost. Without a configured key,
enrollment is unavailable. No QR code is provided.

## Data and scope

Characters, equipment and builds are entered manually by their owners. They
are not verified against the game. Search indexes public profiles only; private
characters and their builds are visible only to their owner. Published dates
are application update times, not proof of an in-game snapshot. Item and set
names are user-entered; the site does not include a game-data catalog.

ESO's in-game add-on API is not an official public character lookup API.
[ESO-Database's export add-on](https://www.esoui.com/downloads/info916-34405.html)
describes exporting to SavedVariables on logout or UI reload and uploading
separately. Community [API examples](https://github.com/solaegis/CharacterMarkdown/blob/main/docs/API_REFERENCE.md)
show calls for worn item links, slotted abilities and Champion Points; availability
and completeness depend on the running client and still need validation. ESO's
[add-on terms](https://account.elderscrollsonline.com/en-us/add-on-terms)
restrict add-on use to personal, non-commercial use; a future add-on requires
terms review and in-game validation. No add-on, automatic sync or importer is
included. Manual entry remains available for all platforms.
[ESO Logs](https://www.esologs.com/api/docs) is a separate third-party
combat-log service; no integration is included. Most achievements are
[account-wide](https://help.elderscrollsonline.com/app/answers/detail/a_id/55358/~/how-do-account-wide-achievements-work),
with character-specific exceptions, and user submissions are not proof.
Character owners can manually add, edit and remove achievement showcase entries.
They choose a reported scope (account-wide, character-specific or unknown);
the site does not validate it. Entries follow the character's public/private
setting, and the displayed update time is the website entry time, not an
in-game completion time. A separate checklist covers the selected trials and
arenas, including veteran and applicable individual hard modes, trial and arena
trifectas, arena no-death and selected dungeon trifectas. Owners save their own selections; visitors see an X for
each marked completion. Blank cells do not establish incompletion, and the
checklist is self-reported, unverified and follows character privacy. Existing
manual achievement entries are unaffected. Administrators with user-management
access can add rows to each checklist for all characters, with category-specific
achievement titles; these do not verify game data. There is no game-data
importer.

Advanced guild advertisements, comparison and leaderboards remain incomplete.
Crafting and collections are no longer displayed; previously saved showcase
entries are retained.
From another player's public character profile, a signed-in user can compare it
with one of their own characters, including a private one. The basic comparison
shows snapshots and per-bar set counts; it does not calculate effective stats.
Guild listings support private applications: signed-in users can submit or
withdraw a pending application, and listing owners can accept or decline it.
Decisions do not change in-game membership. Officer roles, notifications and
other recruitment workflows are not implemented.
Guild owners can optionally enter a house name and visit instructions on their
guild profile. These details follow the guild's public/private setting, are
unverified, and do not initiate in-game travel.
The standalone Discord directory lets signed-in users manage private or public
community listings, search by name, platform and region, and report public
listings. Only Discord invite URL formats are accepted; listings and links are
not verified. Discord communities are independently operated.
Signed-in users can privately bookmark up to 100 public guilds. If a bookmarked
guild becomes private, its details are hidden and the bookmark can still be
removed; it reappears if the guild is published again. Bookmarks are removed
when the account or guild is deleted.
Guild owners can create, edit and delete events, and signed-in users can register
with a role or cancel. Capacity-based waitlist positions update automatically;
no notifications are sent. Times are entered and displayed in UTC. Event
officer management and role-specific capacity limits are not included.
Administrators with user-management access can manually mark guilds, events and
Discord communities as featured in Administration. Featured public listings
are labeled and appear first in their matching directory; private listings and
past events stay hidden. Changes are audited. This is not a payment system:
there are no purchases, billing, subscriptions or automatic expiry.
The group finder supports player-created public listings, platform and region
filters, role selection and capacity waitlists. Group owners can close or
delete listings. Groups and registrations become unavailable 12 hours after
the scheduled start and are deleted by periodic cleanup. The Pages deployment
requires the separate `group-cleanup` Worker and its minute-by-minute Cron
Trigger for cleanup without website traffic; local server startup runs a
cleanup and repeats it every minute while running. Group leaders and players
can message each other through the private inbox. Automatic registration
notifications and role-specific limits are not included.
Signed-in users can message the owner of another public character or guild
from its profile, or send private website messages by website username, reply,
mark messages read, delete received messages and block senders. The navigation
count is unread messages and updates on page loads. Messages are stored on the
server, not end-to-end encrypted; there is no sent-message view. Recipients can
report a message, sharing a snapshot and reason with designated moderators.
Reports persist if a message is deleted, but are removed if the sender or
recipient deletes their account. Review is not guaranteed or immediate. A
fixed per-account hourly send-attempt limit is not comprehensive
spam protection. Deleting an account removes messages sent and received,
including copies in recipients' inboxes.
A proposed PC/Mac add-on would
export on demand (potentially by QR code or copy/paste) and require user review
before publication; feasibility and rights have not been established.

### Report operations

The private `/moderation` queue is available only to staff with report-review
permission. If no reviewer is assigned, report forms warn that reports cannot
be reviewed. Reviewers can mark reports reviewed or dismissed, but these
actions do not enforce restrictions, and moderators cannot review reports
involving themselves. Users can also report a public character, guild, or group using the footer's
**Report content** link. Character reports capture a profile summary, not all
gear, builds, achievements, crafting or collections; guild and group reports
capture the description, not guild-house instructions. Discord community reports
capture the description and invite URL.
Reports can outlive deleted listings but are deleted if either account is
deleted. Staff with the separately granted listing-hold permission can unpublish
reported character, guild, and Discord listings and later release them. The
owner can edit a held listing privately and see the hold reason; releasing a
hold does not republish it. Holds are recorded with reasons, actors and times,
and are deleted with the listing owner's account. They do not suspend accounts,
prevent replacement listings, or apply to groups. A staffed review process and
other enforcement tools remain limited.
Reports can contain private text: restrict database access and moderator roles
to trusted operators, and establish retention and incident procedures.

The rank hierarchy is Owner, Full Admin, Web Admin, Senior Moderator, Moderator,
Steward, and Member. The existing administrator rank is displayed as Full Admin;
existing grants do not change. User-management, report-review and listing-hold
permissions are separately granted, and listing holds require report-review.
Staff with user-management permission can manage only lower ranks, cannot grant
permissions they lack, and cannot edit themselves or peers. Owners are appointed
out of band. Rank filters and a banned-account filter are available at `/admin`.
Character search shows only ordinary, unbanned members to non-administrators;
existing public direct links remain accessible.

Administrators with user-management permission can ban or unban lower-ranked
accounts. A ban revokes existing sessions and prevents sign-in until lifted;
password recovery does not lift it. Only owners can manage exact-address IP
bans, to reduce the risk of blocking privileged users. An IP ban may affect
unrelated people sharing the address and can be bypassed as addresses change.
The Pages runtime uses Cloudflare's `CF-Connecting-IP`; the local runtime uses
the socket address and must not be deployed behind an untrusted proxy for this
purpose. IP bans require the operator to provide the address; no IP discovery
tool is included. Ban actions require the current password and are recorded with
their reason in `ban_audit`. IP addresses and the audit history persist until
removed by an operator; no automated retention policy exists.

After independently verifying an account's identity, a database operator can
appoint an owner using D1 (replace the example with the verified website username):

```powershell
wrangler.cmd d1 execute tamriel-community-beta --remote --command "INSERT INTO staff_access (user_id, rank, manage_users, review_reports, updated_at) SELECT id, 'owner', 1, 1, strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM users WHERE username = 'VERIFIED_USERNAME' ON CONFLICT(user_id) DO UPDATE SET rank='owner', manage_users=1, review_reports=1, updated_at=excluded.updated_at"
```

Revoke access using `DELETE FROM staff_access WHERE user_id = (SELECT id FROM users WHERE username = 'VERIFIED_USERNAME')`.
Role changes take effect on the next request. Never appoint staff without
independently verifying the account.

The equipment model stores ten shared armor/jewelry slots and two weapon slots
per bar. It counts only the active bar and treats a user-marked two-handed
main-hand weapon as two set pieces, consistent with the community
[bar and set explanation](https://esodecoded.com/guides/front-bar-back-bar-explained).
No game data is loaded automatically. References offered for future research
include [UESP's guild overview](https://en.uesp.net/wiki/Online:Guilds),
[ESO Hub builds](https://eso-hub.com/en/builds/) and
[sets](https://eso-hub.com/en/sets/), [Pithka's Achievement Tracker](https://www.esoui.com/downloads/info2892-PithkasAchievementTracker.html),
and [another ESOUI add-on](https://www.esoui.com/downloads/fileinfo.php?id=3648).
Links are research references, not permission to reuse their content or data.
UESP's [ESO Wiki](https://en.uesp.net/wiki/Main_Page) is retained as a
long-standing lore and reference source for future work. Because ESO page
content can lag live balance changes, UESP may be used for background
cross-checking but must not override current official patch notes or
user-verified game snapshots.

## Visual assets

The site uses original CSS styling and a purpose-created decorative SVG scene
rather than third-party artwork. The supplied
2025 ESO Brand Guide describes presentation rules but does not itself establish
permission for this site's use. ESO's
[community page](https://www.elderscrollsonline.com/en-us/community) offers
creator resources; obtain and document applicable permission before deploying
any of them. The separately supplied group image's provenance remains unverified.
