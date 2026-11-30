const platforms = ['PC/Mac', 'Xbox', 'PlayStation'];
const regions = ['North America', 'Europe'];
const alliances = ['Aldmeri Dominion', 'Daggerfall Covenant', 'Ebonheart Pact'];
const classes = ['Arcanist', 'Dragonknight', 'Necromancer', 'Nightblade', 'Sorcerer', 'Templar', 'Warden'];
const races = ['Altmer', 'Argonian', 'Bosmer', 'Breton', 'Dunmer', 'Imperial', 'Khajiit', 'Nord', 'Orc', 'Redguard'];
const guildPlatforms = ['PC/Mac', 'Xbox', 'PlayStation'];
const activities = ['Low', 'Moderate', 'Active', 'Very Active'];
const recruitment = ['Open', 'Limited', 'Closed'];
const eventRoles = ['Damage', 'Tank', 'Healer', 'Flexible'];
const guildFocuses = ['PvE', 'PvP', 'Trials', 'Dungeons', 'Housing', 'Trading', 'Crafting', 'Social', 'Roleplaying', 'Antiquities', 'Achievement Hunting', 'Fishing', 'New Player Friendly', 'Casual', 'Hardcore / Competitive'];
const buildCategories = ['Trial DPS', 'Dungeon DPS', 'Solo PvE', 'Tank', 'Healer', 'PvP', 'Battlegrounds', 'Cyrodiil', 'Infinite Archive', 'Overland'];
const equipmentSlots = ['Head', 'Shoulders', 'Chest', 'Hands', 'Waist', 'Legs', 'Feet', 'Neck', 'Ring 1', 'Ring 2', 'Front main hand', 'Front off hand', 'Back main hand', 'Back off hand'];
const groupExpiryNotice = '<p class="muted">Groups and their registrations become unavailable 12 hours after the scheduled start and are deleted by periodic cleanup.</p>';
function groupCutoff() { return new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString(); }

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const stamp = value => esc(String(value || '').replace('T', ' ').slice(0, 16));
const pageTitle = (kicker, title, description) => `<div class="page-heading"><span class="eyebrow">${esc(kicker)}</span><h1>${esc(title)}</h1><p>${esc(description)}</p></div>`;
const notice = text => `<p class="notice">${esc(text)}</p>`;
class InputError extends Error {}

function field(name, label, value = '', options = {}) {
  return `<label>${esc(label)}${options.textarea
    ? `<textarea name="${name}" maxlength="${options.max || 4000}" rows="4" ${options.required ? 'required' : ''}>${esc(value)}</textarea>`
    : `<input name="${name}" value="${esc(value)}" maxlength="${options.max || 120}" ${options.required ? 'required' : ''} ${options.type ? `type="${options.type}"` : ''}>`}</label>`;
}
function select(name, label, values, value = '', blank = false) {
  return `<label>${esc(label)}<select name="${name}">${blank ? '<option value="">All</option>' : ''}${values.map(v => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`;
}
function csrf(session) { return `<input type="hidden" name="csrf" value="${esc(session.csrf)}">`; }
function inboxView(messages, blocks, session, page, hasMore, moderatorsAvailable) {
  const cards = messages.map(m => `<article class="panel"><h3>From ${esc(m.username)}${m.read_at ? '' : ' · Unread'}</h3><p class="muted">${esc(m.sent_at)} UTC</p><p>${esc(m.body).replaceAll('\n', '<br>')}</p><div class="actions">
    ${m.read_at ? '' : `<form method="post" action="/messages/${m.id}/read">${csrf(session)}<button class="button secondary">Mark read</button></form>`}
    <form method="post" action="/messages/${m.id}/delete">${csrf(session)}<button class="button secondary">Delete</button></form>
    <form method="post" action="/messages/${m.id}/block">${csrf(session)}<button class="button secondary">Block sender</button></form></div>
    <details><summary>Reply</summary><form method="post" action="/messages/send" class="form-grid">${csrf(session)}<input type="hidden" name="recipient" value="${esc(m.username)}">${field('body', 'Reply', '', { textarea: true, required: true, max: 2000 })}<button class="button">Send reply</button></form></details>
    <details><summary>Report message</summary><form method="post" action="/messages/${m.id}/report" class="form-grid">${csrf(session)}<p>Reporting shares this message and your reason with designated moderators. A report remains after you delete the message, but is deleted if either account is deleted. Review is not guaranteed or immediate.${moderatorsAvailable ? '' : ' No moderators are currently assigned; reports cannot be reviewed until one is appointed.'}</p>${field('reason', 'Reason for report', '', { textarea: true, required: true, max: 1000 })}<button class="button secondary">Submit report</button></form></details></article>`).join('');
  const blocked = blocks.map(b => `<form method="post" action="/messages/unblock">${csrf(session)}<input type="hidden" name="user_id" value="${b.id}"><span>${esc(b.username)}</span> <button class="button secondary">Unblock</button></form>`).join('');
  return `${pageTitle('PRIVATE MESSAGES', 'Your inbox.', 'Your inbox is private to your account. Reported messages are shared with moderators; messages are not end-to-end encrypted.')}<form method="post" action="/messages/send" class="panel form-grid">${csrf(session)}${field('recipient', 'Recipient website username', '', { required: true, max: 40 })}${field('body', 'Message', '', { textarea: true, required: true, max: 2000 })}<button class="button">Send message</button><p class="muted">Up to 20 send attempts per hour. There is no sent-message view. Mark messages read to clear the notification count.</p></form><h2>Received</h2>${cards || notice('No messages on this page.')}<div class="actions">${page > 0 ? `<a href="/messages?page=${page - 1}">Newer messages</a>` : ''}${hasMore ? `<a href="/messages?page=${page + 1}">Older messages</a>` : ''}</div><h2>Blocked users</h2><div class="panel">${blocked || '<p>None.</p>'}</div>`;
}
function moderationView(reports, contentReports, holds, session) {
  const cards = reports.map(r => `<article class="panel"><h2>Message from ${esc(r.sender)} to ${esc(r.reporter)}</h2><p class="muted">Reported ${esc(r.created)}</p><h3>Reported message</h3><p class="preserve">${esc(r.message_body)}</p><h3>Reason</h3><p class="preserve">${esc(r.reason)}</p><form method="post" action="/moderation/${r.id}" class="actions">${csrf(session)}<button class="button" name="status" value="Reviewed">Mark reviewed</button><button class="button secondary" name="status" value="Dismissed">Dismiss</button></form></article>`).join('');
  const content = contentReports.map(r => `<article class="panel"><h2>${esc(r.content_type)}: ${esc(r.title)}</h2><p>Submitted by ${esc(r.subject)} ? Reported by ${esc(r.reporter)}</p><p class="muted">Reported ${esc(r.created)}</p><h3>Snapshot</h3><p class="preserve">${esc(r.snapshot)}</p><h3>Reason</h3><p class="preserve">${esc(r.reason)}</p><form method="post" action="/moderation/content/${r.id}" class="actions">${csrf(session)}<button class="button" name="status" value="Reviewed">Mark reviewed</button><button class="button secondary" name="status" value="Dismissed">Dismiss</button></form>${session.can_moderate_content && r.content_type !== 'group' ? `<details><summary>Place listing hold</summary><form method="post" action="/moderation/holds/${r.id}" class="form-grid">${csrf(session)}${field('reason', 'Reason shown to listing owner', '', { textarea: true, required: true, max: 1000 })}${field('password', 'Your current password', '', { type: 'password', required: true, max: 128 })}<p>Unpublishes the listing until a moderator releases the hold. It does not suspend the account.</p><button class="button">Place hold</button></form></details>` : ''}</article>`).join('');
  const active = holds.map(h => `<article class="panel"><h3>${esc(h.content_type)}: ${esc(h.title || 'Deleted report')}</h3><p>Owner: ${esc(h.subject)} ? Held ${esc(h.created)}</p><p class="preserve">${esc(h.reason)}</p><form method="post" action="/moderation/holds/${h.id}/release" class="form-grid">${csrf(session)}${field('reason', 'Reason for release', '', { textarea: true, required: true, max: 1000 })}${field('password', 'Your current password', '', { type: 'password', required: true, max: 128 })}<p>Releasing does not republish the listing; its owner must choose to publish it.</p><button class="button">Release hold</button></form></article>`).join('');
  return `${pageTitle('MODERATION', 'Reports.', 'Reviewing a report does not automatically remove content or restrict accounts.')}<h2>Message reports</h2><div class="profile-list">${cards || notice('No pending message reports.')}</div><h2>Public content reports</h2><div class="profile-list">${content || notice('No pending content reports.')}</div>${session.can_moderate_content ? `<h2>Active listing holds</h2><div class="profile-list">${active || notice('No active listing holds available to you.')}</div>` : ''}`;
}
const moderationActor = `EXISTS (SELECT 1 FROM staff_access a JOIN users actor ON actor.id=a.user_id JOIN sessions x ON x.user_id=a.user_id
  WHERE a.user_id=? AND actor.password_hash=? AND x.csrf=? AND x.expires>?
  AND (a.rank='owner' OR (a.review_reports=1 AND a.moderate_content=1))
  AND (CASE a.rank WHEN 'owner' THEN 6 WHEN 'administrator' THEN 5 WHEN 'web_admin' THEN 4 WHEN 'senior_moderator' THEN 3 WHEN 'moderator' THEN 2 WHEN 'steward' THEN 1 ELSE 0 END) >
      COALESCE((SELECT CASE rank WHEN 'owner' THEN 6 WHEN 'administrator' THEN 5 WHEN 'web_admin' THEN 4 WHEN 'senior_moderator' THEN 3 WHEN 'moderator' THEN 2 WHEN 'steward' THEN 1 ELSE 0 END FROM staff_access WHERE user_id=subject_id),0))`;
const createHoldSql = `INSERT INTO moderation_holds (id, content_type, content_id, subject_id, report_id, actor_id, reason, created)
  SELECT ?, r.content_type, r.content_id, r.subject_id, r.id, ?, ?, ? FROM content_reports r
  WHERE r.id=? AND r.status='Pending' AND r.subject_id!=? AND r.reporter_id!=?
  AND ((r.content_type='character' AND EXISTS (SELECT 1 FROM characters WHERE id=r.content_id AND owner_id=r.subject_id AND is_public=1))
    OR (r.content_type='guild' AND EXISTS (SELECT 1 FROM guilds WHERE id=r.content_id AND owner_id=r.subject_id AND is_public=1))
    OR (r.content_type='discord' AND EXISTS (SELECT 1 FROM discord_communities WHERE id=r.content_id AND owner_id=r.subject_id AND is_public=1)))
  AND NOT EXISTS (SELECT 1 FROM moderation_holds h WHERE h.content_type=r.content_type AND h.content_id=r.content_id AND h.released IS NULL)
  AND ${moderationActor}`;
const releaseHoldSql = `UPDATE moderation_holds SET released_by=?, released=?, release_reason=?
  WHERE id=? AND released IS NULL AND subject_id!=?
  AND NOT EXISTS (SELECT 1 FROM content_reports r WHERE r.id=moderation_holds.report_id AND r.reporter_id=?) AND ${moderationActor}`;
function holdNotice(hold) {
  return hold ? `<div class="panel"><strong>Publication on hold</strong><p class="preserve">${esc(hold.reason)}</p><p>You can edit this listing privately. It cannot be published until staff release the hold.</p></div>` : '';
}
const reportTargets = {
  characters: { table: 'characters', type: 'character', title: 'name', snapshot: "account_name || ' · ' || race || ' · ' || class || ' · ' || alliance || ' · ' || title", publicFilter: 'is_public=1' },
  guilds: { table: 'guilds', type: 'guild', title: 'name', snapshot: 'description', publicFilter: 'is_public=1' },
  groups: { table: 'groups', type: 'group', title: 'title', snapshot: 'description', publicFilter: "starts_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-12 hours')" },
  communities: { table: 'discord_communities', type: 'discord', title: 'name', snapshot: "description || ' · Invite: ' || invite", publicFilter: 'is_public=1' }
};
const rankLabels = { owner: 'Owner', administrator: 'Full Admin', web_admin: 'Web Admin', senior_moderator: 'Senior Moderator', moderator: 'Moderator', steward: 'Steward', member: 'Member' };
const rankLevels = { member: 0, steward: 1, moderator: 2, senior_moderator: 3, web_admin: 4, administrator: 5, owner: 6 };
function canonicalIp(input) {
  if (!input || input !== input.trim()) return null;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(input)) {
    const parts = input.split('.');
    return parts.every(part => String(Number(part)) === part && Number(part) <= 255) ? parts.join('.') : null;
  }
  if (!/^[\da-f:.]+$/i.test(input) || !input.includes(':')) return null;
  try {
    const hostname = new URL(`http://[${input}]/`).hostname.slice(1, -1);
    const mapped = hostname.match(/^::ffff:([\da-f]{1,4}):([\da-f]{1,4})$/);
    if (!mapped) return hostname;
    const a = parseInt(mapped[1], 16), b = parseInt(mapped[2], 16);
    return [a >> 8, a & 255, b >> 8, b & 255].join('.');
  } catch { return null; }
}
function adminView(users, session, query, selectedRanks, bannedOnly) {
  const cards = users.map(u => {
    const editable = u.id !== session.id && rankLevels[u.rank] < rankLevels[session.staff_rank];
    const options = Object.keys(rankLevels).filter(rank => rankLevels[rank] < rankLevels[session.staff_rank]);
    const form = editable ? `<form method="post" action="/admin/access" class="form-grid">${csrf(session)}<input type="hidden" name="user_id" value="${esc(u.id)}"><label>Rank<select name="rank">${options.map(rank => `<option value="${rank}" ${rank === u.rank ? 'selected' : ''}>${esc(rankLabels[rank])}</option>`).join('')}</select></label><label class="check"><input type="checkbox" name="manage_users" value="1" ${u.manage_users ? 'checked' : ''}> Manage users and staff access (administrators only)</label><label class="check"><input type="checkbox" name="review_reports" value="1" ${u.review_reports ? 'checked' : ''}> Review reports</label><label class="check"><input type="checkbox" name="moderate_content" value="1" ${u.moderate_content ? 'checked' : ''}> Place and release listing holds (requires report review)</label>${field('password', 'Your current password', '', { type: 'password', required: true, max: 128 })}<button class="button">Save permissions</button></form>` : '<p class="muted">Your own account and accounts of equal or higher rank cannot be edited here.</p>';
    const ban = editable ? `<form method="post" action="/admin/ban" class="form-grid">${csrf(session)}<input type="hidden" name="user_id" value="${esc(u.id)}"><input type="hidden" name="active" value="${u.banned ? '0' : '1'}">${field('reason', u.banned ? 'Reason for lifting ban' : 'Reason for ban', '', { required: true, max: 1000 })}${field('password', 'Your current password', '', { type: 'password', required: true, max: 128 })}<button class="button secondary">${u.banned ? 'Lift ban' : 'Ban account'}</button></form>` : '';
    return `<article class="panel"><h2>${esc(u.username)}</h2><p>Rank: ${esc(rankLabels[u.rank])} · ${u.banned ? 'Banned' : 'Active'}</p>${form}${ban}</article>`;
  }).join('');
  const filters = Object.entries(rankLabels).map(([rank, label]) => `<label class="check"><input type="checkbox" name="rank" value="${rank}" ${selectedRanks.includes(rank) ? 'checked' : ''}> ${esc(label)}</label>`).join('');
  return `${pageTitle('ADMINISTRATION', 'Manage users.', 'Ranks limit whom staff can manage. Only explicitly granted permissions are available.')}<p><a class="button secondary" href="/admin/featured">Manage featured listings</a>${session.staff_rank === 'owner' ? ' <a class="button secondary" href="/admin/ip-bans">Manage IP bans</a>' : ''}</p><form method="get" action="/admin" class="panel filters">${field('q', 'Search website username', query, { max: 40 })}<fieldset><legend>Filter by rank (none selected shows all)</legend>${filters}</fieldset><label class="check"><input type="checkbox" name="banned" value="1" ${bannedOnly ? 'checked' : ''}> Banned accounts only</label><button class="button">Search</button></form><p class="muted">Members have no staff permissions. Administrators may manage only lower ranks and cannot grant permissions they do not have. Owners are appointed outside the site.</p><div class="profile-list">${cards || notice('No users found.')}</div>`;
}
function ipBansView(entries, session, query) {
  const cards = entries.map(entry => `<article class="panel"><h3>${esc(entry.address)}</h3><p class="preserve">${esc(entry.reason)}</p><form method="post" action="/admin/ip-bans" class="form-grid">${csrf(session)}<input type="hidden" name="address" value="${esc(entry.address)}"><input type="hidden" name="active" value="0">${field('reason', 'Reason for lifting ban', '', { required: true, max: 1000 })}${field('password', 'Your current password', '', { type: 'password', required: true, max: 128 })}<button class="button secondary">Lift IP ban</button></form></article>`).join('');
  return `${pageTitle('ADMINISTRATION', 'IP bans.', 'Exact-address blocks, available only to owners.')}<p>IP addresses can be shared or change. Blocking one can affect unrelated users and can be bypassed; addresses, reasons and staff actions are retained in the ban audit. Your current address cannot be blocked here.</p><form method="post" action="/admin/ip-bans" class="panel form-grid">${csrf(session)}<input type="hidden" name="active" value="1">${field('address', 'Exact IPv4 or IPv6 address', '', { required: true, max: 45 })}${field('reason', 'Reason for ban', '', { required: true, max: 1000 })}${field('password', 'Your current password', '', { type: 'password', required: true, max: 128 })}<button class="button">Ban IP address</button></form><form method="get" class="panel filters">${field('q', 'Search IP address', query, { max: 45 })}<button class="button">Search</button></form><p class="muted">Showing up to 100 matches.</p><div class="profile-list">${cards || notice('No active IP bans.')}</div><p><a href="/admin">Return to administration</a></p>`;
}
const featuredTables = { guild: 'guilds', event: 'guild_events', discord: 'discord_communities' };
function featuredAdminView(listings, session, query) {
  const cards = listings.map(item => `<article class="panel"><h3>${esc(item.name)}</h3><p>${esc(item.type)} · ${item.is_public ? 'Public' : 'Private'} · ${item.featured ? 'Featured' : 'Not featured'}</p><form method="post" action="/admin/featured" class="form-grid">${csrf(session)}<input type="hidden" name="type" value="${esc(item.type)}"><input type="hidden" name="id" value="${esc(item.id)}"><input type="hidden" name="featured" value="${item.featured ? '0' : '1'}">${field('password', 'Your current password', '', { type: 'password', required: true, max: 128 })}<button class="button">${item.featured ? 'Remove featured status' : 'Make featured'}</button></form></article>`).join('');
  return `${pageTitle('ADMINISTRATION', 'Featured listings.', 'Manually promote guilds, events and Discord communities.')}<p>Featured listings appear first in their matching public directory and are labeled. Private listings remain private; past events remain hidden. No payments or subscriptions are collected.</p><form method="get" class="panel filters">${field('q', 'Search listing name', query, { max: 120 })}<button class="button">Search</button></form><p class="muted">Showing up to 100 matches per listing type.</p><div class="profile-list">${cards || notice('No listings found.')}</div><p><a href="/admin">Return to administration</a></p>`;
}
const staffUpdateSql = `INSERT INTO staff_access (user_id, rank, manage_users, review_reports, moderate_content, updated_by, updated_at)
  SELECT target.id, ?, ?, ?, ?, actor.user_id, ? FROM users target JOIN staff_access actor ON actor.user_id=?
  JOIN users acting ON acting.id=actor.user_id
  WHERE target.id=? AND target.id!=actor.user_id
    AND acting.password_hash=? AND EXISTS (SELECT 1 FROM sessions WHERE user_id=actor.user_id AND csrf=? AND expires>?)
    AND (actor.rank='owner' OR (actor.rank IN ('administrator','web_admin') AND actor.manage_users=1))
    AND (CASE ? WHEN 'administrator' THEN 5 WHEN 'web_admin' THEN 4 WHEN 'senior_moderator' THEN 3 WHEN 'moderator' THEN 2 WHEN 'steward' THEN 1 ELSE 0 END) < (CASE actor.rank WHEN 'owner' THEN 6 WHEN 'administrator' THEN 5 WHEN 'web_admin' THEN 4 ELSE 0 END)
    AND COALESCE((SELECT CASE rank WHEN 'owner' THEN 6 WHEN 'administrator' THEN 5 WHEN 'web_admin' THEN 4 WHEN 'senior_moderator' THEN 3 WHEN 'moderator' THEN 2 WHEN 'steward' THEN 1 ELSE 0 END FROM staff_access WHERE user_id=target.id), 0) < (CASE actor.rank WHEN 'owner' THEN 6 WHEN 'administrator' THEN 5 WHEN 'web_admin' THEN 4 ELSE 0 END)
    AND (?=0 OR actor.rank='owner' OR actor.review_reports=1) AND (?=0 OR actor.rank='owner' OR actor.moderate_content=1)
  ON CONFLICT(user_id) DO UPDATE SET rank=excluded.rank, manage_users=excluded.manage_users, review_reports=excluded.review_reports, moderate_content=excluded.moderate_content, updated_by=excluded.updated_by, updated_at=excluded.updated_at`;
const accountBanSql = `INSERT INTO user_bans (user_id,active,reason,updated_by,updated_at)
  SELECT target.id,?,?,a.user_id,? FROM users target JOIN staff_access a ON a.user_id=? JOIN users actor ON actor.id=a.user_id
  WHERE target.id=? AND target.id!=a.user_id AND actor.password_hash=?
  AND EXISTS (SELECT 1 FROM sessions WHERE user_id=a.user_id AND csrf=? AND expires>?)
  AND (a.rank='owner' OR (a.rank IN ('administrator','web_admin') AND a.manage_users=1))
  AND COALESCE((SELECT CASE rank WHEN 'owner' THEN 6 WHEN 'administrator' THEN 5 WHEN 'web_admin' THEN 4 WHEN 'senior_moderator' THEN 3 WHEN 'moderator' THEN 2 WHEN 'steward' THEN 1 ELSE 0 END FROM staff_access WHERE user_id=target.id),0)
    < (CASE a.rank WHEN 'owner' THEN 6 WHEN 'administrator' THEN 5 WHEN 'web_admin' THEN 4 ELSE 0 END)
  ON CONFLICT(user_id) DO UPDATE SET active=excluded.active,reason=excluded.reason,updated_by=excluded.updated_by,updated_at=excluded.updated_at`;
const ipBanSql = `INSERT INTO ip_bans (address,active,reason,updated_by,updated_at)
  SELECT ?,?,?,a.user_id,? FROM staff_access a JOIN users actor ON actor.id=a.user_id
  WHERE a.user_id=? AND a.rank='owner' AND actor.password_hash=?
  AND EXISTS (SELECT 1 FROM sessions WHERE user_id=a.user_id AND csrf=? AND expires>?)
  ON CONFLICT(address) DO UPDATE SET active=excluded.active,reason=excluded.reason,updated_by=excluded.updated_by,updated_at=excluded.updated_at`;

function layout(title, body, session) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#101413"><title>${esc(title)} · Tamriel Community</title><link rel="stylesheet" href="/style.css"></head><body>
  <header class="topbar"><a class="brand" href="/">✦ <span>TAMRIEL <b>COMMUNITY</b></span></a><nav aria-label="Main navigation"><a href="/characters">Armory</a><a href="/guilds">Guilds</a><a href="/events">Events</a><a href="/groups">Groups</a><a href="/communities">Discord</a>${session ? `<a href="/messages">Messages <span aria-label="${session.unread} unread messages">(${session.unread})</span></a><a href="/applications">Applications</a><a href="/guild-bookmarks">Saved guilds</a><a href="/recruitment">Recruitment</a>${session.can_manage_users ? '<a href="/admin">Admin</a>' : ''}<a href="/dashboard">My account</a>` : '<a href="/login">Sign in</a><a class="nav-button" href="/register">Join</a>'}</nav></header>
  <main>${body}</main><footer><span>✦ TAMRIEL COMMUNITY</span><p>An independent community project. Not affiliated with or endorsed by ZeniMax Online Studios or Bethesda. Profiles and guild listings are user-submitted.</p><p><a href="/guidelines">Community guidelines</a> | <a href="/privacy">Privacy notice</a> · <a href="/art-credits">Art credits</a>${session ? ' · <a href="/report">Report content</a> · <a href="/account">Account settings</a> · <a href="/account/delete">Delete account</a>' : ''}${session?.is_moderator ? ' · <a href="/moderation">Moderation</a>' : ''}${session?.can_manage_users ? ' · <a href="/admin">Administration</a>' : ''}</p></footer></body></html>`;
}
function privacyNotice() {
  return `<article class="guidelines panel">${pageTitle('YOUR COMMUNITY', 'Beta privacy notice', 'How this beta handles information you choose to share.')}
    <h3>Information you provide</h3><p>We store account credentials as password hashes and store the profile, guild, Discord community, event, group, application, message, bookmark and report information you submit. Do not use your ESO password or share sensitive personal information.</p>
    <h3>Visibility</h3><p>Published profiles and listings are public; their content can be copied by others. Private character and guild profiles are available to their owners. Applications and messages are stored on the server, not end-to-end encrypted. Authorized reviewers can see reported messages or content snapshots and the report reason. Your saved guilds are private. Authorized staff can place listing holds; the owner sees the hold reason. Hold and release records are retained until the listing owner's account is deleted.</p>
    <h3>Hosting and security</h3><p>The beta is hosted by Cloudflare, which processes requests and may collect technical information under its own policies. The site uses a seven-day session cookie for sign-in and stores security and abuse-prevention records. Administrators may ban accounts; owners can block exact IP addresses. Ban records and audit history include reasons and, for IP bans, the address; they remain until an operator removes them. Authenticator secrets are encrypted using a deployment-held key. External links lead to independently operated services.</p>
    <h3>Deletion and recovery</h3><p>Signed-in users can delete their account using the footer link. This deletes associated site records, including messages sent and received and reports involving the account, from the active database. Cloudflare point-in-time recovery may retain earlier database states for a limited period, and public content may have been copied elsewhere. Restoring a backup can reintroduce deleted records and requires operator reconciliation.</p>
    <h3>Beta limitations</h3><p>Review and response to reports are not guaranteed. A support contact, formal retention schedule, and complete privacy and legal review have not yet been established. Avoid sharing information you would not want stored on the site.</p></article>`;
}

function hexBytes(hex) {
  if (!/^(?:[a-f0-9]{2})+$/i.test(hex)) throw new Error('Invalid two-factor encryption data.');
  return Uint8Array.from(hex.match(/../g), part => parseInt(part, 16));
}
function bytesHex(bytes) { return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join(''); }
async function twoFactorKey(value) {
  if (!/^[a-f0-9]{64}$/i.test(value || '')) throw new Error('Two-factor encryption key is not configured.');
  return crypto.subtle.importKey('raw', hexBytes(value), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function encryptTwoFactor(secret, userId, keyValue) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(userId) }, await twoFactorKey(keyValue), secret);
  return `${bytesHex(iv)}:${bytesHex(new Uint8Array(encrypted))}`;
}
async function decryptTwoFactor(value, userId, keyValue) {
  const [iv, encrypted, extra] = value.split(':');
  if (!iv || !encrypted || extra) throw new Error('Invalid two-factor encryption data.');
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: hexBytes(iv), additionalData: new TextEncoder().encode(userId) }, await twoFactorKey(keyValue), hexBytes(encrypted));
  return new Uint8Array(plaintext);
}
function base32(bytes) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let buffer = 0, bits = 0, result = '';
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte; bits += 8;
    while (bits >= 5) { bits -= 5; result += alphabet[(buffer >>> bits) & 31]; }
  }
  if (bits) result += alphabet[(buffer << (5 - bits)) & 31];
  return result;
}
async function twoFactorCounter(secret, code, now = Date.now()) {
  if (!/^\d{6}$/.test(code)) return null;
  const key = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const current = Math.floor(now / 30000);
  for (const counter of [current, current - 1, current + 1]) {
    const data = new Uint8Array(8);
    new DataView(data.buffer).setBigUint64(0, BigInt(counter), false);
    const hash = new Uint8Array(await crypto.subtle.sign('HMAC', key, data));
    const offset = hash[hash.length - 1] & 15;
    const value = ((hash[offset] & 127) * 16777216 + hash[offset + 1] * 65536 + hash[offset + 2] * 256 + hash[offset + 3]) % 1000000;
    const expected = String(value).padStart(6, '0');
    let difference = 0;
    for (let i = 0; i < 6; i++) difference |= code.charCodeAt(i) ^ expected.charCodeAt(i);
    if (!difference) return counter;
  }
  return null;
}
function twoFactorPage(session, enabled) {
  return `${pageTitle('ACCOUNT SECURITY', 'Two-factor authentication.', enabled ? 'Authenticator protection is enabled.' : 'Add an authenticator app to your account.')}
    <div class="panel"><p>Use a time-based authenticator app. Save a recovery code first; losing both your authenticator and recovery code means you cannot sign in.</p>
    ${enabled
      ? `<form method="post" action="/account/two-factor/disable" class="form-grid">${csrf(session)}${field('password', 'Current password', '', { type: 'password', required: true, max: 128 })}${field('code', 'Authenticator code', '', { required: true, max: 6 })}<button class="button">Disable two-factor authentication</button></form>`
      : `<form method="post" action="/account/two-factor/setup" class="form-grid">${csrf(session)}${field('password', 'Current password', '', { type: 'password', required: true, max: 128 })}<button class="button">Set up authenticator</button></form>`}
    <p><a href="/account/recovery">Manage recovery code</a></p></div>`;
}
async function sha256(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function randomHex(bytes = 32) {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function hashPassword(password) {
  const salt = randomHex(16);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 100000, hash: 'SHA-256' }, key, 256);
  const digest = btoa(String.fromCharCode(...new Uint8Array(bits)));
  return `${salt}:${digest}`;
}
async function verifyPassword(password, stored) {
  const [salt, expected] = String(stored || '').split(':');
  if (!salt || !expected) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 100000, hash: 'SHA-256' }, key, 256);
  const actual = btoa(String.fromCharCode(...new Uint8Array(bits)));
  if (actual.length !== expected.length) return false;
  let result = 0;
  for (let i = 0; i < actual.length; i++) result |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return result === 0;
}

async function bodyParams(request) {
  const text = await request.text();
  if (text.length > 65536) throw new InputError('Request too large.');
  return new URLSearchParams(text);
}
function required(params, name, max = 120) {
  const value = (params.get(name) || '').trim();
  if (!value || value.length > max) throw new InputError(`Please provide ${name.replaceAll('_', ' ')}.`);
  return value;
}
function optional(params, name, max = 120) {
  const value = (params.get(name) || '').trim();
  if (value.length > max) throw new InputError(`${name.replaceAll('_', ' ')} is too long.`);
  return value;
}
function safeHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch {
    return '';
  }
}
function optionalUrl(params, name) {
  const value = optional(params, name, 2048);
  if (!value) return '';
  const url = safeHttpUrl(value);
  if (!url) throw new InputError(`${name} must be a complete HTTP or HTTPS URL.`);
  return url;
}
function integer(params, name, max) {
  const raw = (params.get(name) || '').trim();
  if (!raw) return 0;
  if (!/^\d+$/.test(raw)) throw new InputError(`${name.replaceAll('_', ' ')} must be a whole number.`);
  const value = Number(raw);
  if (value > max) throw new InputError(`${name.replaceAll('_', ' ')} is too large.`);
  return value;
}
function choice(params, name, values) {
  const value = required(params, name);
  if (!values.includes(value)) throw new InputError(`Invalid ${name}.`);
  return value;
}
function eventStart(params) {
  const value = required(params, 'starts_at', 16);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new InputError('Invalid event date.');
  const date = new Date(`${value}:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 16) !== value || date.getTime() <= Date.now()) throw new InputError('Event date must be a valid future UTC time.');
  return date.toISOString();
}

async function sessionFor(request, env) {
  const cookie = request.headers.get('Cookie') || '';
  const match = cookie.split(';').map(v => v.trim()).find(v => v.startsWith('tamriel_session='));
  if (!match) return null;
  const token = match.slice('tamriel_session='.length);
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const tokenHash = await sha256(token);
  return env.DB.prepare(`SELECT users.id, users.username, users.discord, sessions.csrf,
    (SELECT COUNT(*) FROM private_messages WHERE recipient_id = users.id AND read_at IS NULL) AS unread,
    COALESCE(staff.rank, 'member') AS staff_rank,
    COALESCE(staff.rank='owner' OR staff.review_reports=1, 0) AS is_moderator, COALESCE(staff.rank='owner' OR (staff.review_reports=1 AND staff.moderate_content=1), 0) AS can_moderate_content,
    COALESCE(staff.rank='owner' OR (staff.rank IN ('administrator','web_admin') AND staff.manage_users=1), 0) AS can_manage_users
    FROM sessions JOIN users ON users.id = sessions.user_id LEFT JOIN staff_access staff ON staff.user_id=users.id
    WHERE sessions.token_hash = ? AND sessions.expires > ?
    AND NOT EXISTS (SELECT 1 FROM user_bans b WHERE b.user_id=users.id AND b.active=1)`).bind(tokenHash, Date.now()).first();
}
async function twoFactorAttempt(env, userId) {
  const window = Math.floor(Date.now() / 900000);
  const attempt = await env.DB.prepare(`INSERT INTO two_factor_attempts (user_id, window, attempts) VALUES (?, ?, 1)
    ON CONFLICT(user_id) DO UPDATE SET window=excluded.window, attempts=CASE WHEN window=excluded.window THEN attempts+1 ELSE 1 END
    WHERE window!=excluded.window OR attempts<6`).bind(userId, window).run();
  return !!attempt.meta.changes;
}
async function consumeTwoFactor(env, user, code, session) {
  if (!await twoFactorAttempt(env, user.id)) return null;
  const factor = await env.DB.prepare('SELECT * FROM user_two_factor WHERE user_id=? AND enabled=1').bind(user.id).first();
  if (!factor) return null;
  const counter = await twoFactorCounter(await decryptTwoFactor(factor.secret, user.id, env.TWO_FACTOR_KEY), code);
  if (counter === null) return null;
  const result = await env.DB.prepare(`UPDATE user_two_factor SET last_counter=? WHERE user_id=? AND enabled=1 AND secret=? AND last_counter<?
    AND EXISTS (SELECT 1 FROM users WHERE id=? AND password_hash=?)
    AND (? IS NULL OR EXISTS (SELECT 1 FROM sessions WHERE user_id=? AND csrf=? AND expires>?))`)
    .bind(counter, user.id, factor.secret, counter, user.id, user.password_hash, session?.csrf || null, user.id, session?.csrf || null, Date.now()).run();
  if (!result.meta.changes) return null;
  await env.DB.prepare('DELETE FROM two_factor_attempts WHERE user_id=?').bind(user.id).run();
  return { counter, secret: factor.secret };
}
function redirect(target, cookie) {
  const headers = new Headers({ Location: target });
  if (cookie) headers.set('Set-Cookie', cookie);
  return new Response(null, { status: 303, headers });
}
function response(title, body, session) {
  return new Response(layout(title, body, session), {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" }
  });
}
function errorResponse(status, message, session) {
  return new Response(layout('Notice', `${notice(message)}<p><a href="/">Return home</a></p>`, session), { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" } });
}

async function characterForm(env, c, session, action) {
  return `<form class="panel form-grid" method="post" action="${action}">${csrf(session)}
    ${field('name', 'Character name', c.name, { required: true })}${field('account_name', 'ESO account / display name', c.account_name, { required: true })}
    ${field('title', 'Character title', c.title)}${field('level', 'Level', c.level || 50, { type: 'number' })}
    ${field('champion_points', 'Champion Points', c.champion_points || 0, { type: 'number' })}${field('mundus', 'Mundus Stone', c.mundus)}
    ${field('health', 'Health', c.health || 0, { type: 'number' })}${field('magicka', 'Magicka', c.magicka || 0, { type: 'number' })}${field('stamina', 'Stamina', c.stamina || 0, { type: 'number' })}
    ${select('platform', 'Platform', platforms, c.platform)}${select('region', 'Region', regions, c.region)}
    ${select('alliance', 'Alliance', alliances, c.alliance)}${select('class', 'Class', classes, c.class)}${select('race', 'Race', races, c.race)}
    <label class="check"><input type="checkbox" name="is_public" value="1" ${c.is_public ? 'checked' : ''}> Publish profile</label>
    <p class="muted full">Private profiles and builds are visible only to you. Public values are self-reported and not game-verified.</p>
    <button class="button">Save character</button></form>`;
}
function buildForm(b, session, action) {
  return `<form class="panel form-grid" method="post" action="${action}">${csrf(session)}
    ${field('name', 'Build name', b.name, { required: true })}
    ${select('category', 'Build category', buildCategories, b.category)}
    ${field('mundus', 'Mundus Stone', b.mundus)}
    ${field('skills', 'Skills and skill bars', b.skills, { textarea: true })}
    ${field('champion_points', 'Champion Points', b.champion_points, { textarea: true })}
    ${field('food', 'Food', b.food)}${field('potions', 'Potions', b.potions)}
    ${field('attributes', 'Attributes', b.attributes, { textarea: true })}
    ${field('rotation', 'Rotation', b.rotation, { textarea: true })}
    ${field('strategy', 'Combat strategy', b.strategy, { textarea: true })}
    ${field('notes', 'Notes', b.notes, { textarea: true })}
    <button class="button">Save build</button></form>`;
}
const trialProgressGroups = [
  ['Trials', [
    ['hel-ra', 'Hel Ra Citadel', [null, null, 'Celestial Warrior', null, null]],
    ['aetherian-archive', 'Aetherian Archive', [null, null, 'Celestial Mage', null, null]],
    ['sanctum-ophidia', 'Sanctum Ophidia', [null, null, 'Celestial Serpent', null, null]],
    ['maw-of-lorkhaj', 'Maw of Lorkhaj', [null, null, 'Rakkhat', null, null]],
    ['halls-of-fabrication', 'Halls of Fabrication', [null, null, 'Assembly General', 'Trifecta', null]],
    ['asylum-sanctorium', 'Asylum Sanctorium', ['Llothis', 'Felms', '+2', 'Trifecta', null]],
    ['cloudrest', 'Cloudrest', ['+1', '+2', '+3', 'Trifecta', null]],
    ['sunspire', 'Sunspire', ['Yolnahkriin', 'Lokkestiiz', 'Nahviintaas', 'Trifecta', null]],
    ['kynes-aegis', "Kyne's Aegis", ['Yandir', 'Vrol', 'Falgravn', 'Trifecta', null]],
    ['rockgrove', 'Rockgrove', ['Oaxiltso', 'Bahsei', 'Xalvakka', 'Trifecta', null]],
    ['lucent-citadel', 'Lucent Citadel', ['Count', 'Orphic', 'Arcane Knot', 'Trifecta', null]],
    ['ossein-cage', 'Ossein Cage', ['Shapers', 'Jynorah', 'Kazpian', 'Trifecta', null]]
  ], [0, 1, 2, 3, 4]],
  ['Arenas', [
    ['blackrose-prison', 'Blackrose Prison', [null, null, null, 'Unchained', 'No-death']],
    ['maelstrom-arena', 'Maelstrom Arena', [null, null, null, null, 'No-death']],
    ['vateshran-hollows', 'Vateshran Hollows', [null, null, null, 'Spirit Slayer', 'No-death']]
  ], [0, 4, 5]],
  ['Dungeons', [
    ['fang-lair', 'Fang Lair', [null, null, null, 'Leave No Bone Unbroken']],
    ['scalecaller-peak', 'Scalecaller Peak', [null, null, null, 'Mountain God']],
    ['moon-hunter-keep', 'Moon Hunter Keep', [null, null, null, 'Pure Lunacy']],
    ['march-of-sacrifices', 'March of Sacrifices', [null, null, null, 'Apex Predator']],
    ['frostvault', 'Frostvault', [null, null, null, 'Relentless Raider']],
    ['depths-of-malatar', 'Depths of Malatar', [null, null, null, 'Depths Defier']],
    ['lair-of-maarselok', 'Lair of Maarselok', [null, null, null, "Nature's Wrath"]],
    ['moongrave-fane', 'Moongrave Fane', [null, null, null, 'Defanged the Devourer']],
    ['icereach', 'Icereach', [null, null, null, 'Storm Foe']],
    ['unhallowed-grave', 'Unhallowed Grave', [null, null, null, "Bonecaller's Bane"]],
    ['stone-garden', 'Stone Garden', [null, null, null, 'True Genius']],
    ['castle-thorn', 'Castle Thorn', [null, null, null, 'Bane of Thorns']],
    ['black-drake-villa', 'Black Drake Villa', [null, null, null, 'Ardent Bibliophile']],
    ['the-cauldron', 'The Cauldron', [null, null, null, 'Subterranean Smasher']],
    ['red-petal-bastion', 'Red Petal Bastion', [null, null, null, 'of the Silver Rose']],
    ['dread-cellar', 'Dread Cellar', [null, null, null, 'the Dreaded']],
    ['coral-aerie', 'Coral Aerie', [null, null, null, 'Coral Caretaker']],
    ['shipwrights-regret', "Shipwright's Regret", [null, null, null, 'Privateer']],
    ['earthen-root-enclave', 'Earthen Root Enclave', [null, null, null, "Invaders' Bane"]],
    ['graven-deep', 'Graven Deep', [null, null, null, 'Fist of Tava']],
    ['bal-sunnar', 'Bal Sunnar', [null, null, null, 'Temporal Tempest']],
    ['scriveners-hall', "Scrivener's Hall", [null, null, null, "Curator's Champion"]],
    ['oathsworn-pit', 'Oathsworn Pit', [null, null, null, 'Oathsworn']],
    ['bedlam-veil', 'Bedlam Veil', [null, null, null, "Bedlam's Disciple"]],
    ['exiled-redoubt', 'Exiled Redoubt', [null, null, null, 'Revenge Breaker']],
    ['lep-seclusa', 'Lep Seclusa', [null, null, null, 'Sic Semper']],
    ['naj-caldeesh', 'Naj-Caldeesh', [null, null, null, 'Key to the Stone']],
    ['black-gem-foundry', 'Black Gem Foundry', [null, null, null, 'Cut Above the Rest']]
  ], [4]]
];
const trialProgressColumns = ['Veteran', 'Partial HM 1', 'Partial HM 2', 'Hard mode', 'Trifecta', 'No-death'];
function progressGroups(custom) {
  return trialProgressGroups.map(([group, rows, columns]) => [group, [...rows, ...custom.filter(item => item.category === group).map(item => [item.id, item.name, JSON.parse(item.details)])], columns]);
}
function progressKeys(groups) {
  return new Set(groups.flatMap(([, rows, columns]) => rows.flatMap(([id, , details]) =>
    columns.filter(index => ['Veteran', ...details][index]).map(index => `${id}:${index}`))));
}
function achievementCatalogForm(group, characterId, session) {
  const details = group === 'Trials'
    ? `${field('partial_1', 'Partial hard mode 1 title (optional)', '', { max: 120 })}${field('partial_2', 'Partial hard mode 2 title (optional)', '', { max: 120 })}${field('hard_mode', 'Hard mode title (leave blank to omit)', 'Hard mode', { max: 120 })}${field('trifecta', 'Trifecta title (leave blank to omit)', 'Trifecta', { max: 120 })}`
    : group === 'Arenas' ? `${field('trifecta', 'Trifecta achievement title (optional)', '', { max: 120 })}<p>Veteran and no-death checkboxes are included.</p>`
      : field('trifecta', 'Dungeon trifecta achievement title', '', { required: true, max: 120 });
  return `${pageTitle('ADMINISTRATION', `Add ${group} entry.`, 'This adds a row to every character’s achievement table.')}<form method="post" action="/admin/achievement-catalog" class="panel form-grid">${csrf(session)}<input type="hidden" name="group" value="${esc(group)}"><input type="hidden" name="character" value="${esc(characterId)}">${field('name', 'Activity name', '', { required: true, max: 120 })}${details}${field('password', 'Your current password', '', { type: 'password', required: true, max: 128 })}<button class="button">Add entry</button></form><p><a href="${characterId ? `/characters/${esc(characterId)}#achievements` : '/admin'}">Cancel</a></p>`;
}
function trialProgressHtml(characterId, progress, editable, session, custom) {
  const completed = new Set(progress ? JSON.parse(progress.completed) : []);
  const tables = progressGroups(custom).map(([group, rows, columns]) => `<div class="progress-table-wrap"><table class="progress-table${group === 'Dungeons' ? ' progress-table-dungeons' : group === 'Arenas' ? ' progress-table-arenas' : ''}">
    <caption>${group}</caption><thead><tr><th scope="col">${group === 'Dungeons' ? 'Dungeon' : 'Activity'}</th>${columns.map(index => `<th scope="col">${group === 'Dungeons' ? 'Dungeon trifectas' : trialProgressColumns[index]}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(([id, name, details]) => `<tr><th scope="row">${esc(name)}</th>${columns.map(index => {
      const label = ['Veteran', ...details][index];
      if (!label) return '<td class="progress-na"><span aria-label="Not applicable">—</span></td>';
      const key = `${id}:${index}`, marked = completed.has(key);
      const description = `${name}: ${trialProgressColumns[index]}${index > 0 && label !== trialProgressColumns[index] ? ` (${label})` : ''}`;
      const value = editable
        ? `<input type="checkbox" name="completed" value="${esc(key)}" aria-label="${esc(description)}"${marked ? ' checked' : ''}>`
        : marked ? '<span class="progress-mark" aria-label="Marked completed">X</span>' : '<span class="visually-hidden">Not marked completed</span>';
      return `<td>${value}${index > 0 && label !== trialProgressColumns[index] ? `<span class="progress-label">${esc(label)}</span>` : ''}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div>${session?.can_manage_users ? `<a class="button secondary" href="/admin/achievement-catalog?group=${group}&amp;character=${esc(characterId)}">Add ${group} entry</a>` : ''}`).join('');
  const content = `${tables}${editable ? '<button class="button">Save achievement progress</button>' : ''}`;
  return `<div class="trial-progress"><h3>Trials, arenas &amp; dungeons</h3><p class="muted">Self-reported and unverified. Unmarked does not necessarily mean incomplete; achievements may be account-wide. Progress follows this character's privacy setting.</p>${editable ? `<form method="post" action="/characters/${characterId}/achievements/progress">${csrf(session)}<input type="hidden" name="progress_form" value="1">${content}</form>` : content}</div>`;
}
function achievementsHtml(characterId, achievements, progress, editable, session, custom) {
  const base = `/characters/${characterId}/achievements`;
  const form = (achievement, action) => `<form method="post" action="${action}" class="form-grid">${csrf(session)}
    ${field('name', 'Achievement name', achievement.name, { required: true })}
    ${select('scope', 'Reported scope', ['Unknown', 'Account-wide', 'Character-specific'], achievement.scope || 'Unknown')}
    ${field('notes', 'Notes', achievement.notes, { textarea: true, max: 1000 })}
    <button class="button">Save achievement</button></form>`;
  const cards = achievements.map(a => `<article class="panel"><h3>${esc(a.name)}</h3><p>${esc(a.scope)} · Updated ${stamp(a.updated)} UTC</p>${a.notes ? `<p class="preserve">${esc(a.notes)}</p>` : ''}${editable ? `<details><summary>Edit achievement</summary>${form(a, `${base}/${a.id}/edit`)}</details><form method="post" action="${base}/${a.id}/delete">${csrf(session)}<button class="text-button">Remove achievement</button></form>` : ''}</article>`).join('');
  return `<section id="achievements"><div class="section-title"><div><span class="eyebrow">YOUR JOURNEY</span><h2>Achievements</h2></div></div>${trialProgressHtml(characterId, progress, editable, session, custom)}<p class="muted">Manually entered and unverified. Scope is reported by the player; entries follow this character's privacy setting and are not proof of completion.</p><div class="details-grid">${cards || notice('No achievements added yet.')}</div>${editable ? `<details class="panel"><summary>Add achievement</summary>${form({}, base)}</details>` : ''}</section>`;
}
function guildBookmarkForm(guildId, saved, session) {
  return `<form method="post" action="/guild-bookmarks/${guildId}/${saved ? 'remove' : 'add'}">${csrf(session)}<button class="button secondary">${saved ? 'Remove bookmark' : 'Bookmark guild'}</button></form>`;
}
function discordInvite(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash) return '';
    if (!((url.hostname === 'discord.gg' && /^\/[a-zA-Z0-9_-]+\/?$/.test(url.pathname)) ||
      (url.hostname === 'discord.com' && /^\/invite\/[a-zA-Z0-9_-]+\/?$/.test(url.pathname)))) return '';
    return url.href;
  } catch { return ''; }
}
function communityForm(entry, session, action) {
  return `<form class="panel form-grid" method="post" action="${action}">${csrf(session)}
    ${field('name', 'Community name', entry.name, { required: true })}
    ${field('description', 'Description', entry.description, { textarea: true, max: 2000 })}
    ${field('invite', 'Discord invite URL', entry.invite, { required: true, max: 2048 })}
    ${select('platform', 'Platform', ['Any', ...guildPlatforms], entry.platform || 'Any')}
    ${select('region', 'Region', ['Any', 'North America', 'Europe'], entry.region || 'Any')}
    <label class="check"><input type="checkbox" name="is_public" value="1" ${entry.is_public ? 'checked' : ''}> Publish in the directory</label>
    <p class="muted full">Only list communities you have permission to represent. Invites and descriptions are public when published and are not verified. Discord is independently operated.</p>
    <button class="button">Save community</button></form>`;
}
function communityCards(entries, showPrivacy) {
  return entries.map(c => `<a class="profile-card" href="/communities/${c.id}"><span class="avatar">✦</span><div>${c.featured ? '<span class="eyebrow">Featured</span>' : ''}<h3>${esc(c.name)}</h3><p>${esc(c.platform)} · ${esc(c.region)}${showPrivacy ? ` · ${c.is_public ? 'Public' : 'Private'}` : ''}</p></div><b>↗</b></a>`).join('');
}
function communityPage(c, owner, session) {
  const invite = discordInvite(c.invite);
  return `<a class="back" href="/communities">← Discord directory</a>${pageTitle('COMMUNITY DIRECTORY', c.name, `${c.platform} · ${c.region}`)}<div class="panel"><p class="preserve">${esc(c.description)}</p><p class="muted">Community-submitted and unverified. Discord and its communities are independently operated.</p>${invite ? `<p><a class="button" href="${esc(invite)}" target="_blank" rel="nofollow noopener noreferrer">Open Discord invite ↗</a></p>` : notice('Invite unavailable.')}${owner ? `<div class="actions"><a class="button secondary" href="/communities/${c.id}/edit">Edit listing</a><form method="post" action="/communities/${c.id}/delete">${csrf(session)}<label class="check"><input type="checkbox" name="confirm" value="1" required> Permanently delete listing</label><button class="button secondary">Delete listing</button></form></div>` : ''}</div>`;
}
function guildBookmarksPage(bookmarks, session) {
  const cards = bookmarks.map(g => `<article class="panel"><h3>${g.is_public ? `<a href="/guilds/${g.id}">${esc(g.name)}</a>` : 'Unavailable guild'}</h3>${g.is_public ? `<p>${esc(g.platform)} · ${esc(g.region)}</p>` : '<p>This listing is no longer public.</p>'}${guildBookmarkForm(g.id, true, session)}</article>`).join('');
  return `${pageTitle('TAMRIEL GUILDS', 'Saved guilds.', 'Your bookmarks are private.')}<p class="muted">You can save up to 100 guilds. Unpublished listings appear without their details until public again; you can remove them here.</p><div class="details-grid">${cards || notice('No saved guilds yet.')}</div>`;
}
function guildHouse(g) {
  if (!g.house_name && !g.house_visit) return '';
  return `<section><h3>Guild house</h3>${g.house_name ? `<p>${esc(g.house_name)}</p>` : ''}${g.house_visit ? `<p class="preserve">${esc(g.house_visit)}</p>` : ''}<p class="muted">Visit details are provided by the guild owner and are not verified.</p></section>`;
}
function guildForm(g, session, action) {
  const selected = new Set(g.focuses || []);
  return `<form class="panel form-grid" method="post" action="${action}">${csrf(session)}
    ${field('name', 'Guild name', g.name, { required: true })}
    ${select('platform', 'Platform', guildPlatforms, g.platform)}
    ${select('region', 'Region', regions, g.region)}
    ${select('alliance', 'Alliance', alliances, g.alliance)}
    ${field('member_count', 'Member count', g.member_count || 0, { type: 'number' })}
    ${select('activity', 'Activity level', activities, g.activity)}
    ${select('recruitment', 'Recruitment status', recruitment, g.recruitment)}
    ${field('language', 'Language', g.language || 'English')}
    ${field('min_cp', 'Minimum Champion Points', g.min_cp || 0, { type: 'number' })}
    ${field('discord', 'Discord invitation', g.discord)}${field('website', 'Guild website', g.website)}
    ${field('accent', 'Profile accent', g.accent || '#d8b77c')}
    ${field('description', 'Guild description', g.description, { textarea: true, max: 6000 })}
    ${field('house_name', 'Guild house name (optional)', g.house_name, { max: 120 })}
    ${field('house_visit', 'How to visit the guild house (optional)', g.house_visit, { textarea: true, max: 2000 })}
    <p class="muted full">Visit information is public when this guild profile is published. Only share details you have permission to publish.</p>
    <fieldset class="focus-picker full"><legend>Guild focus</legend><div>${guildFocuses.map(f => `<label class="check"><input type="checkbox" name="focus" value="${esc(f)}" ${selected.has(f) ? 'checked' : ''}> ${esc(f)}</label>`).join('')}</div></fieldset>
    <label class="check"><input type="checkbox" name="beginner_friendly" value="1" ${g.beginner_friendly ? 'checked' : ''}> Beginner friendly</label>
    <label class="check"><input type="checkbox" name="voice_required" value="1" ${g.voice_required ? 'checked' : ''}> Voice chat required</label>
    <label class="check"><input type="checkbox" name="is_public" value="1" ${g.is_public === 0 ? '' : 'checked'}> Publish guild profile</label>
    <p class="muted full">Listings are community-submitted and not verified until independently confirmed.</p>
    <button class="button">Save guild</button></form>`;
}
function setCounts(items, bar) {
  const counts = new Map();
  for (const item of items) {
    if (item.slot.startsWith('Front ') || item.slot.startsWith('Back ')) {
      if (!item.slot.startsWith(`${bar} `)) continue;
    }
    if (!item.set_name) continue;
    counts.set(item.set_name, (counts.get(item.set_name) || 0) + (item.two_handed ? 2 : 1));
  }
  return [...counts].sort((a, b) => a[0].localeCompare(b[0]));
}
function equipmentHtml(c, b, items, owner, session) {
  const action = b ? `/characters/${c.id}/builds/${b.id}/equipment` : `/characters/${c.id}/equipment`;
  const bySlot = new Map(items.map(item => [item.slot, item]));
  const cards = equipmentSlots.map(slot => {
    const item = bySlot.get(slot);
    return `<article class="gear-card"><span class="slot">${esc(slot)}</span>${item ? `<strong>${esc(item.name)}</strong><span>${esc([item.item_type, item.quality, item.trait].filter(Boolean).join(' · '))}</span>${item.set_name ? `<span class="gold">${esc(item.set_name)}</span>` : ''}${item.enchantment ? `<span>Enchantment: ${esc(item.enchantment)}</span>` : ''}${item.details ? `<p>${esc(item.details)}</p>` : ''}${item.two_handed ? '<span>Two-handed</span>' : ''}${owner ? `<form method="post" action="${action}/delete">${csrf(session)}<input type="hidden" name="slot" value="${esc(slot)}"><button class="text-button">Remove</button></form>` : ''}` : '<span class="muted">Not entered</span>'}</article>`;
  }).join('');
  const counts = ['Front', 'Back'].map(bar => `<div><h3>${bar} bar</h3>${setCounts(items, bar).map(([name, count]) => `<p>${esc(name)} <b>${count}</b></p>`).join('') || '<p class="muted">No sets entered</p>'}</div>`).join('');
  const editor = owner ? `<details class="panel"><summary>Add or replace equipment</summary><form method="post" action="${action}" class="form-grid">${csrf(session)}${select('slot', 'Slot', equipmentSlots, equipmentSlots[0])}${field('name', 'Item name', '', { required: true })}${field('set_name', 'Set name')}${field('item_type', 'Item type')}${field('quality', 'Quality')}${field('trait', 'Trait')}${field('enchantment', 'Enchantment')}${field('details', 'Details', '', { textarea: true, max: 1000 })}<label class="check"><input type="checkbox" name="two_handed" value="1"> Two-handed weapon</label><button class="button">Save item</button></form></details>` : '';
  return `<section><div class="section-title"><div><span class="eyebrow">THE LOADOUT</span><h2>Equipment</h2></div><p>Shared armor and jewelry, plus weapon-bar entries.</p></div><div class="gear-grid">${cards}</div><div class="set-counts">${counts}</div>${editor}</section>`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    let session = null;
    const method = request.method;

    try {
      if (path === '/health') {
        await env.DB.prepare('SELECT 1').first();
        return new Response(JSON.stringify({ status: 'ok', database: 'ready' }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
      }
      if (path === '/style.css' || path === '/favicon.ico' || path === '/assets/original/realm.svg') return env.ASSETS.fetch(request);
      const ip = canonicalIp(request.headers.get('CF-Connecting-IP') || '');
      if (ip && await env.DB.prepare('SELECT 1 FROM ip_bans WHERE address=? AND active=1').bind(ip).first()) return errorResponse(403, 'Access from this address is blocked.', null);
      session = await sessionFor(request, env);
      if (path === '/groups' || path.startsWith('/groups/') || (path === '/messages/compose' && url.searchParams.has('group'))) {
        await env.DB.prepare('DELETE FROM groups WHERE id IN (SELECT id FROM groups WHERE starts_at <= ? ORDER BY starts_at LIMIT 100)').bind(groupCutoff()).run();
      }
      if (method === 'GET' && path === '/') {
        return response('Tamriel Community', `<section class="hero dual-hero"><div class="hero-inner"><span class="eyebrow">THE COMMUNITY OF TAMRIEL</span><h1>Find your people.<br><em>Forge your legend.</em></h1><p>Discover guilds, inspect characters and share the builds that carry you through the realms of ESO.</p><div class="actions"><a class="button" href="/guilds">Find a guild <span>→</span></a><a class="button secondary" href="/characters">Explore the armory</a></div><div class="hero-note">✦ &nbsp; Guild discovery &nbsp; · &nbsp; Character builds &nbsp; · &nbsp; Player communities</div></div><div class="crest" aria-hidden="true"><div>✧</div><span>TAMRIEL<br>COMMUNITY</span></div></section><section class="discovery-duo"><article class="discovery-card armory-card"><span class="eyebrow">TAMRIEL ARMORY</span><h2>Every legend has a loadout.</h2><p>Search public characters and inspect gear and build details.</p><a class="button" href="/characters">Explore characters <span>→</span></a></article><article class="discovery-card guild-card"><span class="eyebrow">TAMRIEL GUILDS</span><h2>Find the people worth playing with.</h2><p>Explore guilds by platform, region, alliance, focus and recruitment.</p><a class="button" href="/guilds">Find a guild <span>→</span></a></article></section><section class="intro"><span class="eyebrow">BUILT FOR THE ESO COMMUNITY</span><h2>Choose your path.</h2><div class="feature-grid"><article><span>01 / ARMORY</span><h3>Show your character</h3><p>Public profiles, gear and bar-aware build details.</p></article><article><span>02 / GUILDS</span><h3>Discover your community</h3><p>Find guilds with the focus and playstyle that fit you.</p></article><article><span>03 / TOGETHER</span><h3>Build your story</h3><p>Community discovery for the adventures ahead.</p></article></div></section>`, session);
      }
      if (method === 'GET' && (path === '/login' || path === '/register')) {
        const register = path === '/register';
        return response(register ? 'Join Tamriel Community' : 'Sign in', `${pageTitle(register ? 'YOUR ACCOUNT' : 'WELCOME BACK', register ? 'Begin your story.' : 'Sign in.', register ? 'Create a community account.' : 'Manage your characters and guild listings.')}<form method="post" class="panel auth-form" action="${path}">${field('username', 'Username', '', { required: true, max: 40 })}${field('password', 'Password', '', { type: 'password', required: true, max: 128 })}${register ? '<p class="muted">Use at least 12 characters. Do not reuse an ESO password. Set up a recovery code after registering.</p>' : field('code', 'Authenticator code (if enabled)', '', { max: 6 })}<button class="button">${register ? 'Create account' : 'Sign in'}</button>${register ? '' : '<p><a href="/recover">Recover account</a></p>'}</form>`, session);
      }
      if (method === 'GET' && path === '/recover') return response('Recover account', `${pageTitle('ACCOUNT RECOVERY', 'Recover your account.', 'Use a recovery code you saved earlier. There is no email recovery.')}<form method="post" action="/recover" class="panel auth-form">${field('username', 'Website username', '', { required: true, max: 40 })}${field('code', 'Recovery code', '', { type: 'password', required: true, max: 64 })}${field('password', 'New password', '', { type: 'password', required: true, max: 128 })}<p>Use at least 12 characters. A successful reset signs out all sessions and consumes the code.</p><button class="button">Reset password</button></form>`, session);
      if (method === 'GET' && path === '/account/recovery') {
        if (!session) return errorResponse(401, 'Please sign in first.', session);
        const enabled = (await env.DB.prepare('SELECT enabled FROM user_two_factor WHERE user_id=?').bind(session.id).first())?.enabled;
        return response('Recovery code', `${pageTitle('ACCOUNT RECOVERY', 'Create a recovery code.', 'Keep the code in a password manager or another safe place.')}<form method="post" action="/account/recovery" class="panel auth-form">${csrf(session)}${field('password', 'Current password', '', { type: 'password', required: true, max: 128 })}${enabled ? field('code', 'Authenticator code', '', { required: true, max: 6 }) : ''}<p>Creating a new code replaces any previous code. It is shown only once; anyone holding it can reset your password and disable two-factor authentication. Without a saved code, account recovery is unavailable.</p><button class="button">Create recovery code</button></form>`, session);
      }
      if (method === 'GET' && path === '/account/two-factor') {
        if (!session) return errorResponse(401, 'Please sign in first.', session);
        const enabled = (await env.DB.prepare('SELECT enabled FROM user_two_factor WHERE user_id=?').bind(session.id).first())?.enabled;
        return response('Two-factor authentication', twoFactorPage(session, enabled), session);
      }
      if (method === 'GET' && path === '/admin') {
        if (!session?.can_manage_users) return errorResponse(404, 'Page not found.', session);
        const q = (url.searchParams.get('q') || '').trim().slice(0, 40);
        const selectedRanks = [...new Set(url.searchParams.getAll('rank'))];
        const bannedOnly = url.searchParams.get('banned') === '1';
        if (selectedRanks.some(rank => !Object.hasOwn(rankLabels, rank))) return errorResponse(400, 'Invalid rank filter.', session);
        const rankFilter = selectedRanks.length ? `AND COALESCE(s.rank,'member') IN (${selectedRanks.map(() => '?').join(',')})` : '';
        const users = (await env.DB.prepare(`SELECT u.id, u.username, COALESCE(s.rank,'member') AS rank, COALESCE(s.manage_users,0) AS manage_users,
          COALESCE(s.review_reports,0) AS review_reports, COALESCE(s.moderate_content,0) AS moderate_content,
          COALESCE(b.active,0) AS banned FROM users u LEFT JOIN staff_access s ON s.user_id=u.id LEFT JOIN user_bans b ON b.user_id=u.id
          WHERE u.username LIKE ? AND EXISTS (SELECT 1 FROM staff_access a JOIN sessions x ON x.user_id=a.user_id
            WHERE a.user_id=? AND x.csrf=? AND x.expires>? AND (a.rank='owner' OR (a.rank IN ('administrator','web_admin') AND a.manage_users=1)))
          AND (?=0 OR b.active=1) ${rankFilter} ORDER BY u.username LIMIT 100`).bind(`%${q}%`, session.id, session.csrf, Date.now(), bannedOnly ? 1 : 0, ...selectedRanks).all()).results;
        return response('Administration', adminView(users, session, q, selectedRanks, bannedOnly), session);
      }
      if (method === 'GET' && path === '/admin/ip-bans') {
        if (session?.staff_rank !== 'owner') return errorResponse(404, 'Page not found.', session);
        const q = (url.searchParams.get('q') || '').trim().slice(0, 45);
        const entries = await env.DB.prepare('SELECT address,reason FROM ip_bans WHERE active=1 AND address LIKE ? ORDER BY updated_at DESC LIMIT 100').bind(`%${q}%`).all();
        return response('IP bans', ipBansView(entries.results, session, q), session);
      }
      if (method === 'GET' && path === '/admin/featured') {
        if (!session?.can_manage_users) return errorResponse(404, 'Page not found.', session);
        const q = (url.searchParams.get('q') || '').trim().slice(0, 120);
        const like = '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
        const guilds = await env.DB.prepare("SELECT id,name,featured,is_public,'guild' AS type FROM guilds WHERE name LIKE ? ESCAPE '\\' ORDER BY name LIMIT 100").bind(like).all();
        const events = await env.DB.prepare("SELECT e.id,e.name,e.featured,g.is_public,'event' AS type FROM guild_events e JOIN guilds g ON g.id=e.guild_id WHERE e.name LIKE ? ESCAPE '\\' ORDER BY e.name LIMIT 100").bind(like).all();
        const discords = await env.DB.prepare("SELECT id,name,featured,is_public,'discord' AS type FROM discord_communities WHERE name LIKE ? ESCAPE '\\' ORDER BY name LIMIT 100").bind(like).all();
        return response('Featured listings', featuredAdminView([...guilds.results, ...events.results, ...discords.results], session, q), session);
      }
      if (method === 'GET' && path === '/admin/achievement-catalog') {
        if (!session?.can_manage_users) return errorResponse(404, 'Page not found.', session);
        const group = url.searchParams.get('group') || '';
        const characterId = url.searchParams.get('character') || '';
        if (!['Trials', 'Arenas', 'Dungeons'].includes(group) || (characterId && !/^[a-f0-9-]{36}$/.test(characterId))) return errorResponse(400, 'Invalid entry request.', session);
        return response('Add achievement entry', achievementCatalogForm(group, characterId, session), session);
      }
      if (method === 'GET' && path === '/moderation') {
        if (!session?.is_moderator) return errorResponse(404, 'Page not found.', session);
        const reports = (await env.DB.prepare(`SELECT r.*, sender.username AS sender, reporter.username AS reporter FROM message_reports r
          JOIN users sender ON sender.id=r.sender_id JOIN users reporter ON reporter.id=r.reporter_id
          WHERE r.status='Pending' AND r.sender_id!=? AND r.reporter_id!=?
          AND EXISTS (SELECT 1 FROM staff_access a JOIN sessions x ON x.user_id=a.user_id WHERE a.user_id=? AND x.csrf=? AND x.expires>? AND (a.rank='owner' OR a.review_reports=1))
          ORDER BY r.created, r.id LIMIT 100`).bind(session.id, session.id, session.id, session.csrf, Date.now()).all()).results;
        const contentReports = (await env.DB.prepare(`SELECT r.*, subject.username AS subject, reporter.username AS reporter FROM content_reports r
          JOIN users subject ON subject.id=r.subject_id JOIN users reporter ON reporter.id=r.reporter_id
          WHERE r.status='Pending' AND r.subject_id!=? AND r.reporter_id!=?
          AND EXISTS (SELECT 1 FROM staff_access a JOIN sessions x ON x.user_id=a.user_id WHERE a.user_id=? AND x.csrf=? AND x.expires>? AND (a.rank='owner' OR a.review_reports=1))
          ORDER BY r.created, r.id LIMIT 100`).bind(session.id, session.id, session.id, session.csrf, Date.now()).all()).results;
        const holds = session.can_moderate_content ? (await env.DB.prepare(`SELECT h.*, r.title, u.username AS subject FROM moderation_holds h
          JOIN users u ON u.id=h.subject_id LEFT JOIN content_reports r ON r.id=h.report_id
          WHERE h.released IS NULL AND h.subject_id!=? AND (r.reporter_id IS NULL OR r.reporter_id!=?)
          AND EXISTS (SELECT 1 FROM staff_access a JOIN sessions x ON x.user_id=a.user_id WHERE a.user_id=? AND x.csrf=? AND x.expires>?
            AND (a.rank='owner' OR (a.review_reports=1 AND a.moderate_content=1))
            AND (CASE a.rank WHEN 'owner' THEN 6 WHEN 'administrator' THEN 5 WHEN 'web_admin' THEN 4 WHEN 'senior_moderator' THEN 3 WHEN 'moderator' THEN 2 WHEN 'steward' THEN 1 ELSE 0 END) >
              COALESCE((SELECT CASE rank WHEN 'owner' THEN 6 WHEN 'administrator' THEN 5 WHEN 'web_admin' THEN 4 WHEN 'senior_moderator' THEN 3 WHEN 'moderator' THEN 2 WHEN 'steward' THEN 1 ELSE 0 END FROM staff_access WHERE user_id=h.subject_id),0))
          ORDER BY h.created LIMIT 100`).bind(session.id, session.id, session.id, session.csrf, Date.now()).all()).results : [];
        return response('Moderation', moderationView(reports, contentReports, holds, session), session);
      }
      if (method === 'GET' && path === '/report') {
        if (!session) return errorResponse(401, 'Please sign in first.', session);
        const reviewers = (await env.DB.prepare("SELECT EXISTS(SELECT 1 FROM staff_access WHERE rank='owner' OR review_reports=1) AS available").first()).available;
        let suggested = '';
        try {
          const previous = new URL(request.headers.get('Referer') || '');
          if (previous.origin === url.origin && /^\/(characters|guilds|groups|communities)\/[a-f0-9-]+\/?$/.test(previous.pathname)) suggested = previous.href;
        } catch { /* No usable referring page. */ }
        return response('Report content', `${pageTitle('COMMUNITY SAFETY', 'Report public content.', 'Paste a public character, guild, group, or Discord community page URL from this site.')}<form method="post" action="/report" class="panel form-grid">${csrf(session)}${field('target', 'Public page URL', suggested, { required: true, max: 2048 })}${field('reason', 'Reason for report', '', { textarea: true, required: true, max: 1000 })}<p>A snapshot of the profile summary or listing description, Discord invite where applicable, and your reason will be shared with reviewers. It does not include equipment, builds, showcases, or guild-house instructions; describe the concern in your reason. It remains if the listing is removed, but is deleted if either account is deleted. Review is not guaranteed or immediate.${reviewers ? '' : ' No reviewers are currently assigned.'}</p><button class="button">Submit report</button></form>`, session);
      }
      if (method === 'GET' && path === '/messages/compose') {
        if (!session) return errorResponse(401, 'Please sign in to send a message.', session);
        const characterId = url.searchParams.get('character') || '', guildId = url.searchParams.get('guild') || '', groupId = url.searchParams.get('group') || '';
        if (groupId) {
          if (characterId || guildId) return errorResponse(404, 'Group recipient not found.', session);
          const candidate = url.searchParams.get('candidate');
          if (candidate !== null && !/^[1-9]\d{0,14}$/.test(candidate)) return errorResponse(404, 'Group recipient not found.', session);
          const target = candidate === null
            ? await env.DB.prepare('SELECT g.title, u.username FROM groups g JOIN users u ON u.id=g.owner_id WHERE g.id=? AND g.owner_id!=? AND g.starts_at>?').bind(groupId, session.id, groupCutoff()).first()
            : await env.DB.prepare('SELECT g.title, u.username FROM groups g JOIN group_registrations r ON r.group_id=g.id JOIN users u ON u.id=r.user_id WHERE g.id=? AND g.owner_id=? AND r.sequence=? AND u.id!=? AND g.starts_at>?').bind(groupId, session.id, Number(candidate), session.id, groupCutoff()).first();
          if (!target) return errorResponse(404, 'Group recipient not found.', session);
          return response('Send message', `${pageTitle('PRIVATE MESSAGES', 'Send a message.', `Message ${target.username} about ${target.title}.`)}<form method="post" action="/messages/send" class="panel form-grid">${csrf(session)}<input type="hidden" name="recipient" value="${esc(target.username)}">${field('body', 'Message', '', { textarea: true, required: true, max: 2000 })}<p>Messages are not end-to-end encrypted. The recipient can report this message to moderators.</p><button class="button">Send message</button></form>`, session);
        }
        if (!!characterId === !!guildId) return errorResponse(404, 'Public profile not found.', session);
        const table = characterId ? 'characters' : 'guilds', id = characterId || guildId;
        const target = await env.DB.prepare(`SELECT id, name FROM ${table} WHERE id=? AND is_public=1 AND owner_id!=?`).bind(id, session.id).first();
        if (!target) return errorResponse(404, 'Public profile not found.', session);
        return response('Send message', `${pageTitle('PRIVATE MESSAGES', 'Send player a message.', `Message the owner of ${target.name}.`)}<form method="post" action="/messages/send" class="panel form-grid">${csrf(session)}<input type="hidden" name="${characterId ? 'character_id' : 'guild_id'}" value="${esc(target.id)}">${field('body', 'Message', '', { textarea: true, required: true, max: 2000 })}<p>Messages are not end-to-end encrypted. The recipient can report this message to moderators.</p><button class="button">Send message</button></form>`, session);
      }
      if (method === 'GET' && path === '/messages') {
        if (!session) return errorResponse(401, 'Please sign in first.', session);
        const pageValue = url.searchParams.get('page') || '0';
        if (!/^\d{1,6}$/.test(pageValue)) return errorResponse(400, 'Invalid page.', session);
        const page = Number(pageValue);
        const messages = (await env.DB.prepare('SELECT m.*, u.username FROM private_messages m JOIN users u ON u.id=m.sender_id WHERE m.recipient_id=? ORDER BY m.sent_at DESC, m.id DESC LIMIT 101 OFFSET ?').bind(session.id, page * 100).all()).results;
        const blocks = (await env.DB.prepare('SELECT u.id, u.username FROM message_blocks b JOIN users u ON u.id=b.blocked_id WHERE b.blocker_id=? ORDER BY u.username').bind(session.id).all()).results;
        const moderatorsAvailable = (await env.DB.prepare("SELECT EXISTS(SELECT 1 FROM staff_access WHERE rank='owner' OR review_reports=1) AS available").first()).available;
        return response('Messages', inboxView(messages.slice(0, 100), blocks, session, page, messages.length > 100, moderatorsAvailable), session);
      }
      if (method === 'GET' && path === '/dashboard' && session) {
        const characters = await env.DB.prepare('SELECT * FROM characters WHERE owner_id = ? ORDER BY name').bind(session.id).all();
        const guilds = await env.DB.prepare('SELECT * FROM guilds WHERE owner_id = ? ORDER BY name').bind(session.id).all();
        const characterCards = characters.results.map(c => `<a class="profile-card" href="/characters/${c.id}"><span class="avatar">${esc(c.name[0]?.toUpperCase())}</span><div><h3>${esc(c.name)}</h3><p>${esc(c.platform)} · ${esc(c.region)} · ${c.is_public ? 'Public' : 'Private'}</p></div><b>↗</b></a>`).join('');
        const guildCards = guilds.results.map(g => `<a class="guild-card" href="/guilds/${g.id}" style="--guild-accent:${esc(g.accent)}"><div class="guild-emblem">${esc(g.name[0]?.toUpperCase())}</div><div><h3>${esc(g.name)}</h3><p>${g.is_public ? 'Public' : 'Private'} · ${esc(g.recruitment)} recruitment</p></div><b>↗</b></a>`).join('');
        return response('My account', `${pageTitle('YOUR COMMUNITY', `Welcome, ${session.username}.`, 'Manage characters and guild listings.')}<div class="actions"><a class="button" href="/characters/new">Add character</a><a class="button secondary" href="/guilds/new">Add guild</a><form method="post" action="/logout"><input type="hidden" name="csrf" value="${esc(session.csrf)}"><button class="button secondary">Sign out</button></form></div><div class="section-title"><h2>Characters</h2></div><div class="profile-list">${characterCards || notice('No characters yet.')}</div><div class="section-title"><h2>Guilds</h2></div><div class="guild-list">${guildCards || notice('No guild listings yet.')}</div>`, session);
      }
      if (method === 'GET' && path === '/applications' && session) {
        const applications = await env.DB.prepare(`SELECT a.*, g.name AS guild_name FROM guild_applications a
          JOIN guilds g ON g.id = a.guild_id WHERE a.applicant_id = ? ORDER BY a.updated DESC`).bind(session.id).all();
        const guilds = await env.DB.prepare(`SELECT id, name FROM guilds WHERE is_public = 1 AND recruitment != 'Closed'
          AND owner_id != ? ORDER BY name`).bind(session.id).all();
        const cards = applications.results.map(a => `<article class="panel"><h3>${esc(a.guild_name)}</h3><p>Status: ${esc(a.status)} · Updated ${stamp(a.updated)} UTC</p><p class="preserve">${esc(a.message)}</p>${a.status === 'Pending' ? `<form method="post" action="/applications/${a.id}/withdraw">${csrf(session)}<button class="button secondary">Withdraw</button></form>` : ''}</article>`).join('');
        const form = guilds.results.length ? `<form class="panel form-grid" method="post" action="/applications">${csrf(session)}<label>Guild<select name="guild_id">${guilds.results.map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')}</select></label>${field('message', 'Application message', '', { textarea: true, required: true, max: 2000 })}<p class="muted full">Shared privately with the guild listing owner. Avoid sensitive personal information. Submitted applications cannot be edited; withdraw and apply again if needed.</p><button class="button">Submit application</button></form>` : notice('No public guilds are currently accepting applications.');
        return response('My applications', `${pageTitle('TAMRIEL GUILDS', 'My applications.', 'Apply to a public guild and check your application status.')}<div class="details-grid">${cards || notice('No applications yet.')}</div><h2>Apply to a guild</h2>${form}`, session);
      }
      if (method === 'GET' && path === '/account/delete' && session) {
        return response('Delete account', `${pageTitle('ACCOUNT', 'Delete your account?', 'This cannot be undone.')}<div class="panel"><p>This permanently deletes your account, sessions, characters, builds, equipment, achievements, crafting and collection showcases, guild bookmarks, guild listings, Discord communities, groups, events, registrations and applications. Applications and registrations submitted to your guilds, groups and events will also be deleted. Messages you sent or received will be deleted, including from other users' inboxes; reports involving your account will also be deleted.</p><form method="post" action="/account/delete" class="form-grid">${csrf(session)}${field('confirmation', 'Type DELETE to confirm', '', { required: true })}<div class="actions"><button class="button">Permanently delete account</button><a class="button secondary" href="/dashboard">Cancel</a></div></form></div>`, session);
      }
      if (method === 'GET' && path === '/account' && session) return response('Account settings', `${pageTitle('ACCOUNT', 'Account settings.', 'Choose what you share on your character profiles.')}<form class="panel form-grid" method="post" action="/account">${csrf(session)}${field('discord', 'Public Discord name (optional)', session.discord)}<p class="muted full">Displayed on all your public character profiles. Leave blank to hide it. Private profiles remain private.</p><button class="button">Save settings</button></form><p><a href="/account/recovery">Manage recovery code</a> · <a href="/account/two-factor">Two-factor authentication</a></p>`, session);
      if (method === 'GET' && path === '/recruitment' && session) {
        const applications = await env.DB.prepare(`SELECT a.*, g.name AS guild_name, u.username FROM guild_applications a
          JOIN guilds g ON g.id = a.guild_id JOIN users u ON u.id = a.applicant_id
          WHERE g.owner_id = ? ORDER BY a.updated DESC`).bind(session.id).all();
        const cards = applications.results.map(a => `<article class="panel"><h3>${esc(a.guild_name)} · ${esc(a.username)}</h3><p>Status: ${esc(a.status)} · Updated ${stamp(a.updated)} UTC</p><p class="preserve">${esc(a.message)}</p>${a.status === 'Pending' ? `<form method="post" action="/applications/${a.id}/decision" class="actions">${csrf(session)}<button class="button" name="decision" value="Accepted">Accept</button><button class="button secondary" name="decision" value="Declined">Decline</button></form>` : ''}</article>`).join('');
        return response('Recruitment', `${pageTitle('GUILD MANAGEMENT', 'Recruitment.', 'Only the listing owner can review applications. Decisions do not add players in ESO.')}<div class="details-grid">${cards || notice('No applications for your guilds.')}</div>`, session);
      }
      if (method === 'GET' && path === '/events') {
        const events = await env.DB.prepare(`SELECT e.*, g.name AS guild_name FROM guild_events e JOIN guilds g ON g.id=e.guild_id
          WHERE (g.is_public=1 OR g.owner_id=?) AND e.starts_at>? ORDER BY e.featured DESC, e.starts_at LIMIT 100`).bind(session?.id || '', new Date().toISOString()).all();
        const cards = events.results.map(e => `<a class="profile-card" href="/events/${e.id}"><div>${e.featured ? '<span class="eyebrow">Featured</span>' : ''}<h3>${esc(e.name)}</h3><p>${esc(e.guild_name)} · ${stamp(e.starts_at)} UTC · ${e.capacity} places</p></div><b>↗</b></a>`).join('');
        return response('Events', `${pageTitle('TAMRIEL GUILDS', 'Upcoming events.', 'Community-hosted events and waitlists. Times are UTC.')}<div class="actions">${session ? '<a class="button" href="/events/new">Create event</a><a class="button secondary" href="/events/mine">My registrations</a>' : '<a class="button" href="/login">Sign in to register</a>'}</div><div class="profile-list">${cards || notice('No upcoming events.')}</div>`, session);
      }
      if (method === 'GET' && path === '/groups') {
        const platform = url.searchParams.get('platform') || '', region = url.searchParams.get('region') || '';
        const groups = await env.DB.prepare(`SELECT * FROM groups WHERE is_open=1 AND starts_at>?
          AND (?='' OR platform=?) AND (?='' OR region=?) ORDER BY starts_at LIMIT 100`).bind(new Date().toISOString(), platform, platform, region, region).all();
        const cards = groups.results.map(g => `<a class="profile-card" href="/groups/${g.id}"><div><h3>${esc(g.title)}</h3><p>${esc(g.platform)} · ${esc(g.region)} · ${stamp(g.starts_at)} UTC · ${g.capacity} places</p></div><b>↗</b></a>`).join('');
        return response('Group finder', `${pageTitle('TAMRIEL COMMUNITY', 'Find a group.', 'Discover player-created groups. Times are UTC.')}${groupExpiryNotice}<form method="get" class="filters panel">${select('platform', 'Platform', platforms, platform, true)}${select('region', 'Region', regions, region, true)}<button class="button">Search</button></form><div class="actions">${session ? '<a class="button" href="/groups/new">Create group</a><a class="button secondary" href="/groups/mine">My groups</a>' : '<a class="button" href="/login">Sign in to join</a>'}</div><div class="profile-list">${cards || notice('No upcoming groups match this search.')}</div>`, session);
      }
      if (method === 'GET' && path === '/groups/new' && session) {
        return response('Create group', `${pageTitle('GROUP FINDER', 'Create a group.', 'Listings are public and player-submitted. Times are UTC.')}${groupExpiryNotice}<form class="panel form-grid" method="post" action="/groups/new">${csrf(session)}${field('title', 'Group title', '', { required: true })}${field('description', 'Description', '', { textarea: true, max: 2000 })}${select('platform', 'Platform', platforms)}${select('region', 'Region', regions)}${field('starts_at', 'Start time (UTC)', '', { type: 'datetime-local', required: true })}${field('capacity', 'Capacity (1–100)', '4', { type: 'number', required: true })}<p class="muted full">Only the owner can see the full roster; players can see their own registration. Overflow registrations are waitlisted in order. No notifications are sent.</p><button class="button">Create group</button></form>`, session);
      }
      if (method === 'GET' && path === '/groups/mine' && session) {
        const owned = await env.DB.prepare('SELECT * FROM groups WHERE owner_id=? AND starts_at>? ORDER BY starts_at DESC').bind(session.id, groupCutoff()).all();
        const registrations = await env.DB.prepare(`SELECT g.*, r.role, (SELECT COUNT(*) FROM group_registrations earlier
          WHERE earlier.group_id=r.group_id AND earlier.sequence<=r.sequence) AS position
          FROM group_registrations r JOIN groups g ON g.id=r.group_id WHERE r.user_id=? AND g.starts_at>? ORDER BY g.starts_at`).bind(session.id, groupCutoff()).all();
        const ownedCards = owned.results.map(g => `<a class="profile-card" href="/groups/${g.id}"><div><h3>${esc(g.title)}</h3><p>${stamp(g.starts_at)} UTC · ${g.is_open ? 'Open' : 'Closed'}</p></div><b>↗</b></a>`).join('');
        const cards = registrations.results.map(g => `<article class="panel"><h3><a href="/groups/${g.id}">${esc(g.title)}</a></h3><p>${stamp(g.starts_at)} UTC · ${esc(g.role)} · ${g.position <= g.capacity ? 'Registered' : `Waitlisted · position ${g.position - g.capacity}`}</p><form method="post" action="/groups/${g.id}/cancel">${csrf(session)}<button class="button secondary">Cancel registration</button></form></article>`).join('');
        return response('My groups', `${pageTitle('GROUP FINDER', 'My groups.', 'Manage your listings and registrations.')}${groupExpiryNotice}<h2>Your listings</h2><div class="profile-list">${ownedCards || notice('No group listings.')}</div><h2>Your registrations</h2><div class="details-grid">${cards || notice('No group registrations.')}</div>`, session);
      }
      const groupMatch = path.match(/^\/groups\/([a-f0-9-]+)$/);
      if (method === 'GET' && groupMatch) {
        const g = await env.DB.prepare('SELECT groups.*, users.username FROM groups JOIN users ON users.id=groups.owner_id WHERE groups.id=? AND groups.starts_at>?').bind(groupMatch[1], groupCutoff()).first();
        if (!g) return errorResponse(404, 'Group not found.', session);
        const registrations = await env.DB.prepare('SELECT r.*, u.username FROM group_registrations r JOIN users u ON u.id=r.user_id WHERE r.group_id=? ORDER BY r.sequence').bind(g.id).all();
        const index = registrations.results.findIndex(r => r.user_id === session?.id), owner = session && session.id === g.owner_id;
        const roster = owner ? `<h2>Registrations</h2>${registrations.results.map((r, i) => `<p>${esc(r.username)} · ${esc(r.role)} · ${i < g.capacity ? 'Registered' : `Waitlist ${i + 1 - g.capacity}`}${r.user_id !== session.id ? ` · <a class="button secondary" href="/messages/compose?group=${g.id}&amp;candidate=${r.sequence}">Message ${esc(r.username)}</a>` : ''}</p>`).join('') || notice('No registrations yet.')}<form method="post" action="/groups/${g.id}/status">${csrf(session)}<button class="button secondary" name="open" value="${g.is_open ? '0' : '1'}">${g.is_open ? 'Close registration' : 'Reopen registration'}</button></form><form method="post" action="/groups/${g.id}/delete">${csrf(session)}<label class="check"><input type="checkbox" name="confirm" value="1" required> Permanently delete this group and its registrations</label><button class="button secondary">Delete group</button></form>` : '';
        const signup = session && g.is_open && g.starts_at > new Date().toISOString() ? `<form method="post" action="/groups/${g.id}/register" class="panel form-grid">${csrf(session)}${select('role', 'Role', eventRoles, index >= 0 ? registrations.results[index].role : 'Flexible')}<button class="button">${index >= 0 ? 'Update role' : 'Join group'}</button></form>` : '';
        return response(g.title, `${pageTitle('GROUP FINDER', g.title, `${g.platform} · ${g.region} · ${stamp(g.starts_at)} UTC`)}${groupExpiryNotice}<div class="panel"><p>Organized by ${esc(g.username)}</p><p class="preserve">${esc(g.description)}</p><p>${g.is_open ? 'Open' : 'Closed'} · Capacity: ${g.capacity} · Registrations: ${registrations.results.length}</p>${index >= 0 ? `<p>${index < g.capacity ? 'Registered' : `Waitlisted · position ${index + 1 - g.capacity}`}</p><a href="/groups/mine">Manage registration</a>` : ''}${session && !owner ? `<div class="actions"><a class="button secondary" href="/messages/compose?group=${g.id}">Message group leader</a></div>` : ''}</div>${signup}${roster}`, session);
      }
      if (method === 'GET' && path === '/events/new' && session) {
        const guilds = await env.DB.prepare('SELECT id, name FROM guilds WHERE owner_id=? ORDER BY name').bind(session.id).all();
        const form = guilds.results.length ? `<form class="panel form-grid" method="post" action="/events/new">${csrf(session)}<label>Guild<select name="guild_id">${guilds.results.map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')}</select></label>${field('name', 'Event name', '', { required: true })}${field('description', 'Description', '', { textarea: true, max: 2000 })}${field('starts_at', 'Start time (UTC)', '', { type: 'datetime-local', required: true })}${field('capacity', 'Capacity (1–100)', '12', { type: 'number', required: true })}<p class="muted full">Events appear publicly only while the guild listing is public. Players beyond capacity join a first-come waitlist.</p><button class="button">Create event</button></form>` : notice('Create a guild listing before adding an event.');
        return response('Create event', `${pageTitle('GUILD MANAGEMENT', 'Create event.', 'Times are entered in UTC.')}${form}`, session);
      }
      if (method === 'GET' && path === '/events/mine' && session) {
        const registrations = await env.DB.prepare(`SELECT e.id, e.name, e.starts_at, e.capacity, g.name AS guild_name, r.role,
          (SELECT COUNT(*) FROM event_registrations earlier WHERE earlier.event_id=r.event_id AND earlier.sequence<=r.sequence) AS position
          FROM event_registrations r JOIN guild_events e ON e.id=r.event_id JOIN guilds g ON g.id=e.guild_id
          WHERE r.user_id=? ORDER BY e.starts_at`).bind(session.id).all();
        const cards = registrations.results.map(r => `<article class="panel"><h3>${esc(r.name)}</h3><p>${esc(r.guild_name)} · ${stamp(r.starts_at)} UTC · ${esc(r.role)}</p><p>${r.position <= r.capacity ? 'Registered' : `Waitlisted · position ${r.position - r.capacity}`}</p><form method="post" action="/events/${r.id}/cancel">${csrf(session)}<button class="button secondary">Cancel registration</button></form></article>`).join('');
        return response('My event registrations', `${pageTitle('TAMRIEL GUILDS', 'My registrations.', 'Your status updates automatically when someone ahead of you cancels; no notifications are sent.')}<div class="details-grid">${cards || notice('No event registrations.')}</div>`, session);
      }
      const eventEditMatch = path.match(/^\/events\/([a-f0-9-]+)\/edit$/);
      if (method === 'GET' && eventEditMatch && session) {
        const event = await env.DB.prepare(`SELECT e.* FROM guild_events e JOIN guilds g ON g.id=e.guild_id WHERE e.id=? AND g.owner_id=?`).bind(eventEditMatch[1], session.id).first();
        if (!event) return errorResponse(404, 'Event not found.', session);
        return response('Edit event', `${pageTitle('GUILD MANAGEMENT', 'Edit event.', 'Times are UTC; participants are not notified of changes.')}<form class="panel form-grid" method="post" action="/events/${event.id}/edit">${csrf(session)}${field('name', 'Event name', event.name, { required: true })}${field('description', 'Description', event.description, { textarea: true, max: 2000 })}${field('starts_at', 'Start time (UTC)', event.starts_at.slice(0, 16), { type: 'datetime-local', required: true })}${field('capacity', 'Capacity (1–100)', event.capacity, { type: 'number', required: true })}<button class="button">Save event</button></form>`, session);
      }
      const eventMatch = path.match(/^\/events\/([a-f0-9-]+)$/);
      if (method === 'GET' && eventMatch) {
        const e = await env.DB.prepare(`SELECT e.*, g.name AS guild_name, g.owner_id, g.is_public FROM guild_events e JOIN guilds g ON g.id=e.guild_id WHERE e.id=?`).bind(eventMatch[1]).first();
        if (!e || (!e.is_public && e.owner_id !== session?.id)) return errorResponse(404, 'Event not found.', session);
        const registrations = await env.DB.prepare(`SELECT r.*, u.username FROM event_registrations r JOIN users u ON u.id=r.user_id WHERE r.event_id=? ORDER BY r.sequence`).bind(e.id).all();
        const index = registrations.results.findIndex(r => r.user_id === session?.id);
        const owner = session && session.id === e.owner_id;
        const roster = owner ? `<h2>Registrations</h2>${registrations.results.map((r, i) => `<p>${esc(r.username)} · ${esc(r.role)} · ${i < e.capacity ? 'Registered' : `Waitlist ${i + 1 - e.capacity}`}</p>`).join('') || notice('No registrations yet.')}<a class="button secondary" href="/events/${e.id}/edit">Edit event</a><form method="post" action="/events/${e.id}/delete">${csrf(session)}<label class="check"><input type="checkbox" name="confirm" value="1" required> Permanently delete this event and its registrations</label><button class="button secondary">Delete event</button></form>` : '';
        const signup = session && e.is_public && e.starts_at > new Date().toISOString() ? `<form method="post" action="/events/${e.id}/register" class="panel form-grid">${csrf(session)}${select('role', 'Role', eventRoles, index >= 0 ? registrations.results[index].role : 'Flexible')}<button class="button">${index >= 0 ? 'Update role' : 'Register'}</button></form>` : '';
        return response(e.name, `${pageTitle('GUILD EVENT', e.name, `${e.guild_name} · ${stamp(e.starts_at)} UTC`)}<div class="panel"><p class="preserve">${esc(e.description)}</p><p>Capacity: ${e.capacity} · Registrations: ${registrations.results.length}</p>${index >= 0 ? `<p>${index < e.capacity ? 'Registered' : `Waitlisted · position ${index + 1 - e.capacity}`}</p><a href="/events/mine">Manage registration</a>` : ''}</div>${signup}${roster}`, session);
      }
      if (method === 'GET' && path === '/characters') {
        const q = (url.searchParams.get('q') || '').trim();
        const platform = url.searchParams.get('platform') || '';
        const region = url.searchParams.get('region') || '';
        const alliance = url.searchParams.get('alliance') || '';
        const klass = url.searchParams.get('class') || '';
        const race = url.searchParams.get('race') || '';
        const allRanks = session && ['owner', 'administrator', 'web_admin'].includes(session.staff_rank) ? 1 : 0;
        const result = await env.DB.prepare(`SELECT * FROM characters WHERE is_public = 1
          AND (?=1 OR (NOT EXISTS (SELECT 1 FROM staff_access s WHERE s.user_id=characters.owner_id AND s.rank!='member') AND NOT EXISTS (SELECT 1 FROM user_bans b WHERE b.user_id=characters.owner_id AND b.active=1)))
          AND (? = '' OR name LIKE ? OR account_name LIKE ?)
          AND (? = '' OR platform = ?) AND (? = '' OR region = ?) AND (? = '' OR alliance = ?)
          AND (? = '' OR class = ?) AND (? = '' OR race = ?) ORDER BY name LIMIT 100`)
          .bind(allRanks, q, `%${q}%`, `%${q}%`, platform, platform, region, region, alliance, alliance, klass, klass, race, race).all();
        const cards = result.results.map(c => `<a class="profile-card" href="/characters/${c.id}"><span class="avatar">${esc(c.name[0]?.toUpperCase())}</span><div><h3>${esc(c.name)}</h3><p>${esc(c.account_name)} · ${esc(c.platform)} / ${esc(c.region)}</p><span>${esc(c.race)} · ${esc(c.class)} · ${esc(c.alliance)}</span></div><b>↗</b></a>`).join('');
        return response('Character search', `${pageTitle('TAMRIEL ARMORY', 'Find your fellow adventurers.', 'Search public, self-reported character profiles.')}<form class="filters panel" method="get">${field('q', 'Character or account name', q)}${select('platform', 'Platform', platforms, platform, true)}${select('region', 'Region', regions, region, true)}${select('alliance', 'Alliance', alliances, alliance, true)}${select('class', 'Class', classes, klass, true)}${select('race', 'Race', races, race, true)}<button class="button">Search</button></form><div class="section-title"><h2>Characters</h2><p>Showing up to 100 public profiles</p></div><div class="profile-list">${cards || notice('No public characters found.')}</div>`, session);
      }
      if (method === 'GET' && path === '/compare') {
        if (!session) return errorResponse(401, 'Sign in to compare with your character.', session);
        const targetId = url.searchParams.get('character') || '';
        const target = await env.DB.prepare('SELECT * FROM characters WHERE id=? AND is_public=1 AND owner_id!=?').bind(targetId, session.id).first();
        if (!target) return errorResponse(404, 'Character not found.', session);
        const ownId = url.searchParams.get('own') || '';
        const available = await env.DB.prepare('SELECT id, name, account_name FROM characters WHERE owner_id=? ORDER BY name').bind(session.id).all();
        const options = available.results.map(c => `<option value="${esc(c.id)}" ${c.id === ownId ? 'selected' : ''}>${esc(c.name)} · ${esc(c.account_name)}</option>`).join('');
        const form = available.results.length ? `<form method="get" class="panel form-grid"><input type="hidden" name="character" value="${esc(target.id)}"><label>Your character<select name="own" required><option value="">Select</option>${options}</select></label><button class="button">Compare</button></form>` : `<p class="notice">You have no characters yet. <a href="/characters/new">Add a character</a> to compare.</p>`;
        let comparison = '';
        if (ownId) {
          const own = await env.DB.prepare('SELECT * FROM characters WHERE id=? AND owner_id=?').bind(ownId, session.id).first();
          if (!own) return errorResponse(404, 'Character not found.', session);
          const characters = [];
          for (const c of [own, target]) {
            const gear = await env.DB.prepare('SELECT * FROM equipment WHERE character_id=? AND build_id IS NULL').bind(c.id).all();
            characters.push({ character: c, gear: gear.results });
          }
          comparison = `<div class="details-grid">${characters.map(({ character: c, gear }) => `<article class="panel"><h2><a href="/characters/${esc(c.id)}">${esc(c.name)}</a></h2><p>${esc(c.account_name)} · ${esc(c.platform)} · ${esc(c.region)}</p><p>${esc(c.race)} · ${esc(c.class)} · ${esc(c.alliance)}</p><p>Level ${c.level} · ${c.champion_points} CP · Mundus: ${esc(c.mundus || 'Not entered')}</p><p>Health: ${c.health || 'Not entered or zero'} · Magicka: ${c.magicka || 'Not entered or zero'} · Stamina: ${c.stamina || 'Not entered or zero'}</p>${['Front', 'Back'].map(bar => `<h3>${bar} bar sets</h3>${setCounts(gear, bar).map(([name, count]) => `<p>${esc(name)}: ${count}</p>`).join('') || '<p>Not entered</p>'}`).join('')}<p class="muted">Profile updated ${stamp(c.updated)} UTC</p></article>`).join('')}</div>`;
        }
        return response('Compare characters', `${pageTitle('TAMRIEL ARMORY', `Compare with ${target.name}.`, 'Choose your character to compare self-reported snapshots, not verified or calculated game stats.')}<p class="muted">Equipment shown is current character gear, not a build. No set effects or buffs are calculated.</p>${form}${comparison}`, session);
      }
      if (method === 'GET' && path === '/characters/new' && session) return response('Add character', `${pageTitle('TAMRIEL ARMORY', 'Add a character.', 'Profiles start private.')}${await characterForm(env, {}, session, '/characters/new')}`, session);
      const characterMatch = path.match(/^\/characters\/([a-f0-9-]+)(?:\/(.*))?$/);
      if (characterMatch) {
        const c = await env.DB.prepare('SELECT characters.*, users.discord FROM characters JOIN users ON users.id=characters.owner_id WHERE characters.id = ?').bind(characterMatch[1]).first();
        if (!c || (!c.is_public && !(session && c.owner_id === session.id))) return errorResponse(404, 'Character not found.', session);
        const tail = characterMatch[2] || '';
        if (method === 'GET' && !tail) {
          const builds = await env.DB.prepare('SELECT * FROM builds WHERE character_id = ? ORDER BY updated DESC').bind(c.id).all();
          const buildCards = builds.results.map(b => `<a class="profile-card" href="/characters/${c.id}/builds/${b.id}"><span class="avatar">✦</span><div><h3>${esc(b.name)}</h3><p>${esc(b.category || 'Build')} · Updated ${stamp(b.updated)}</p></div><b>↗</b></a>`).join('');
          const owner = session && c.owner_id === session.id;
          const equipment = await env.DB.prepare('SELECT * FROM equipment WHERE character_id = ? AND build_id IS NULL').bind(c.id).all();
          const achievements = await env.DB.prepare('SELECT * FROM achievements WHERE character_id = ? ORDER BY updated DESC, id').bind(c.id).all();
          const progress = await env.DB.prepare('SELECT completed FROM character_trial_progress WHERE character_id = ?').bind(c.id).first();
          const custom = await env.DB.prepare('SELECT id,category,name,details FROM achievement_catalog ORDER BY created,id').bind().all();
          return response(c.name, `<a class="back" href="/characters">← All characters</a>${pageTitle(`${c.platform} / ${c.region} · ${c.is_public ? 'PUBLIC' : 'PRIVATE'}`, c.name, `${c.account_name} · ${c.race} · ${c.class} · ${c.alliance}`)}<div class="meta">${esc(c.title)} · Level ${c.level} · ${c.champion_points} CP · Mundus: ${esc(c.mundus)} · Self-reported${c.discord ? ` · Discord: ${esc(c.discord)}` : ''}</div>${owner ? `<div class="actions"><a class="button secondary" href="/characters/${c.id}/edit">Edit profile</a><a class="button" href="/characters/${c.id}/builds/new">Create build</a></div>` : `<div class="actions">${session ? `<a class="button secondary" href="/compare?character=${c.id}">Compare with my character</a>` : '<a class="button secondary" href="/login">Sign in to compare</a>'}<a class="button secondary" href="/messages/compose?character=${c.id}">Send player a message</a></div>`}${equipmentHtml(c, null, equipment.results, owner, session)}${achievementsHtml(c.id, achievements.results, progress, owner, session, custom.results)}<section><div class="section-title"><div><span class="eyebrow">WAYS TO PLAY</span><h2>Builds</h2></div></div><div class="profile-list">${buildCards || notice('No builds added yet.')}</div></section>`, session);
        }
        if (method === 'GET' && tail === 'edit' && session && c.owner_id === session.id) return response('Edit character', `${pageTitle('TAMRIEL ARMORY', 'Edit character.', c.name)}${holdNotice(await env.DB.prepare("SELECT reason FROM moderation_holds WHERE content_type='character' AND content_id=? AND subject_id=? AND released IS NULL").bind(c.id, session.id).first())}${await characterForm(env, c, session, `/characters/${c.id}/edit`)}`, session);
        if (method === 'GET' && tail === 'builds/new' && session && c.owner_id === session.id) return response('Create build', `${pageTitle('TAMRIEL ARMORY', 'Create build.', c.name)}${buildForm({}, session, `/characters/${c.id}/builds/new`)}`, session);
        const buildEditMatch = tail.match(/^builds\/([a-f0-9-]+)\/edit$/);
        if (method === 'GET' && buildEditMatch && session && c.owner_id === session.id) {
          const b = await env.DB.prepare('SELECT * FROM builds WHERE id = ? AND character_id = ?').bind(buildEditMatch[1], c.id).first();
          if (b) return response('Edit build', `${pageTitle('TAMRIEL ARMORY', 'Edit build.', b.name)}${buildForm(b, session, `/characters/${c.id}/builds/${b.id}/edit`)}`, session);
        }
        const buildMatch = tail.match(/^builds\/([a-f0-9-]+)$/);
        if (method === 'GET' && buildMatch) {
          const b = await env.DB.prepare('SELECT * FROM builds WHERE id = ? AND character_id = ?').bind(buildMatch[1], c.id).first();
          if (!b) return errorResponse(404, 'Build not found.', session);
          const details = [['Category', b.category], ['Mundus', b.mundus], ['Skills', b.skills], ['Champion Points', b.champion_points], ['Food', b.food], ['Potions', b.potions], ['Attributes', b.attributes], ['Rotation', b.rotation], ['Strategy', b.strategy], ['Notes', b.notes]];
          const cards = details.map(([label, text]) => `<article class="panel"><h3>${esc(label)}</h3><p class="preserve">${esc(text || 'Not entered')}</p></article>`).join('');
          const owner = session && c.owner_id === session.id;
          const equipment = await env.DB.prepare('SELECT * FROM equipment WHERE character_id = ? AND build_id = ?').bind(c.id, b.id).all();
          return response(b.name, `<a class="back" href="/characters/${c.id}">← ${esc(c.name)}</a>${pageTitle('CHARACTER BUILD', b.name, `A build by ${c.name}`)}${owner ? `<div class="actions"><a class="button secondary" href="/characters/${c.id}/builds/${b.id}/edit">Edit build</a></div>` : ''}<div class="details-grid">${cards}</div>${equipmentHtml(c, b, equipment.results, owner, session)}`, session);
        }
      }
      if (method === 'GET' && path === '/guilds') {
        const q = (url.searchParams.get('q') || '').trim();
        const platform = url.searchParams.get('platform') || '';
        const region = url.searchParams.get('region') || '';
        const alliance = url.searchParams.get('alliance') || '';
        const focus = url.searchParams.get('focus') || '';
        const recruitmentStatus = url.searchParams.get('recruitment') || '';
        const result = await env.DB.prepare(`SELECT DISTINCT guilds.* FROM guilds LEFT JOIN guild_focuses ON guild_focuses.guild_id = guilds.id
          WHERE guilds.is_public = 1 AND (? = '' OR guilds.name LIKE ?)
          AND (? = '' OR guilds.platform = ?) AND (? = '' OR guilds.region = ?) AND (? = '' OR guilds.alliance = ?)
          AND (? = '' OR guild_focuses.focus = ?) AND (? = '' OR guilds.recruitment = ?)
          ORDER BY guilds.featured DESC, guilds.member_count DESC, guilds.name LIMIT 100`)
          .bind(q, `%${q}%`, platform, platform, region, region, alliance, alliance, focus, focus, recruitmentStatus, recruitmentStatus).all();
        const cards = result.results.map(g => `<a class="guild-card" href="/guilds/${g.id}" style="--guild-accent:${esc(g.accent)}"><div class="guild-emblem">${esc(g.name[0]?.toUpperCase())}</div><div>${g.featured ? '<span class="eyebrow">Featured</span>' : ''}<h3>${esc(g.name)}</h3><p>${esc(g.platform)} · ${esc(g.region)} · ${esc(g.alliance)}</p><span>${esc(g.member_count)} members · ${esc(g.recruitment)} recruitment · ${esc(g.activity)} activity</span></div><b>↗</b></a>`).join('');
        return response('Guild search', `${pageTitle('TAMRIEL GUILDS', 'Find your community.', 'Search community-submitted guild profiles.')}<form class="filters panel" method="get">${field('q', 'Guild name', q)}${select('platform', 'Platform', guildPlatforms, platform, true)}${select('region', 'Region', regions, region, true)}${select('alliance', 'Alliance', alliances, alliance, true)}${select('focus', 'Guild focus', guildFocuses, focus, true)}${select('recruitment', 'Recruitment', recruitment, recruitmentStatus, true)}<button class="button">Search guilds</button></form><div class="section-title"><h2>Guilds</h2><p>Showing up to 100 public listings</p></div><div class="guild-list">${cards || notice('No guilds match this search.')}</div><div class="actions">${session ? '<a class="button" href="/guilds/new">Add guild</a>' : '<a class="button" href="/register">Create an account to add a guild</a>'}</div>`, session);
      }
      if (method === 'GET' && path === '/guilds/new' && session) return response('Add guild', `${pageTitle('TAMRIEL GUILDS', 'Add your guild.', 'Create a public, community-submitted guild profile.')}${guildForm({}, session, '/guilds/new')}`, session);
      if (method === 'GET' && path === '/communities') {
        const q = (url.searchParams.get('q') || '').trim().slice(0, 120);
        const platform = url.searchParams.get('platform') || '', region = url.searchParams.get('region') || '';
        const like = '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
        const entries = await env.DB.prepare(`SELECT * FROM discord_communities WHERE is_public=1 AND name LIKE ? ESCAPE '\\'
          AND (?='' OR platform=? OR platform='Any') AND (?='' OR region=? OR region='Any')
          ORDER BY featured DESC, name COLLATE NOCASE LIMIT 100`).bind(like, platform, platform, region, region).all();
        return response('Discord directory', `${pageTitle('COMMUNITY DIRECTORY', 'Find a Discord community.', 'Browse independently operated, unverified community submissions.')}<form class="filters panel" method="get">${field('q', 'Community name', q)}${select('platform', 'Platform', guildPlatforms, platform, true)}${select('region', 'Region', ['North America', 'Europe'], region, true)}<button class="button">Search</button></form><p class="muted">Showing up to 100 public listings. Use your judgment when joining external communities.</p><div class="profile-list">${communityCards(entries.results, false) || notice('No communities found.')}</div><div class="actions">${session ? '<a class="button" href="/communities/new">Add community</a><a class="button secondary" href="/communities/mine">My communities</a>' : '<a class="button" href="/register">Create an account to add a community</a>'}</div>`, session);
      }
      if (method === 'GET' && (path === '/communities/new' || path === '/communities/mine')) {
        if (!session) return errorResponse(401, 'Please sign in first.', session);
        if (path === '/communities/new') return response('Add community', `${pageTitle('COMMUNITY DIRECTORY', 'Add a community.', 'Listings start private.')}${communityForm({}, session, path)}`, session);
        const entries = await env.DB.prepare('SELECT * FROM discord_communities WHERE owner_id=? ORDER BY name COLLATE NOCASE').bind(session.id).all();
        return response('My communities', `${pageTitle('COMMUNITY DIRECTORY', 'My communities.', 'Manage your directory listings.')}<div class="profile-list">${communityCards(entries.results, true) || notice('No community listings yet.')}</div><p><a class="button" href="/communities/new">Add community</a></p>`, session);
      }
      const communityMatch = path.match(/^\/communities\/([a-f0-9-]+)(?:\/(edit))?$/);
      if (method === 'GET' && communityMatch) {
        const entry = await env.DB.prepare('SELECT * FROM discord_communities WHERE id=?').bind(communityMatch[1]).first();
        const owns = session && entry?.owner_id === session.id;
        if (!entry || (!entry.is_public && !owns) || (communityMatch[2] && !owns)) return errorResponse(404, 'Community not found.', session);
        if (communityMatch[2]) return response('Edit community', `${pageTitle('COMMUNITY DIRECTORY', 'Edit community.', entry.name)}${holdNotice(await env.DB.prepare("SELECT reason FROM moderation_holds WHERE content_type='discord' AND content_id=? AND subject_id=? AND released IS NULL").bind(entry.id, session.id).first())}${communityForm(entry, session, path)}`, session);
        return response(entry.name, communityPage(entry, owns, session), session);
      }
      if (method === 'GET' && path === '/guild-bookmarks') {
        if (!session) return errorResponse(401, 'Sign in to view your bookmarks.', session);
        const bookmarks = await env.DB.prepare(`SELECT g.id, g.is_public, CASE WHEN g.is_public=1 THEN g.name END AS name,
          CASE WHEN g.is_public=1 THEN g.platform END AS platform, CASE WHEN g.is_public=1 THEN g.region END AS region
          FROM guild_bookmarks b JOIN guilds g ON g.id=b.guild_id WHERE b.user_id=? ORDER BY b.created DESC, g.id`).bind(session.id).all();
        return response('Saved guilds', guildBookmarksPage(bookmarks.results, session), session);
      }
      const guildMatch = path.match(/^\/guilds\/([a-f0-9-]+)(?:\/(.*))?$/);
      if (guildMatch) {
        const g = await env.DB.prepare('SELECT * FROM guilds WHERE id = ?').bind(guildMatch[1]).first();
        if (!g || (!g.is_public && !(session && g.owner_id === session.id))) return errorResponse(404, 'Guild not found.', session);
        const tail = guildMatch[2] || '';
        if (method === 'GET' && !tail) {
          const focusRows = await env.DB.prepare('SELECT focus FROM guild_focuses WHERE guild_id = ? ORDER BY focus').bind(g.id).all();
          const tags = focusRows.results.map(r => `<span class="tag">${esc(r.focus)}</span>`).join('');
          const accent = /^#[0-9a-f]{6}$/i.test(g.accent) ? g.accent : '#d8b77c';
          const owner = session && g.owner_id === session.id;
          const discordUrl = safeHttpUrl(g.discord), websiteUrl = safeHttpUrl(g.website);
          const bookmark = session && g.is_public && !owner
            ? guildBookmarkForm(g.id, !!await env.DB.prepare('SELECT 1 FROM guild_bookmarks WHERE user_id=? AND guild_id=?').bind(session.id, g.id).first(), session) : '';
          return response(g.name, `<a class="back" href="/guilds">← All guilds</a><section class="guild-profile" style="--guild-accent:${esc(accent)}"><div class="guild-banner"><div class="guild-emblem large">${esc(g.name[0]?.toUpperCase())}</div><div><span class="eyebrow">COMMUNITY-SUBMITTED GUILD</span><h1>${esc(g.name)}</h1><p>${esc(g.platform)} · ${esc(g.region)} · ${esc(g.alliance)}</p></div></div><div class="guild-stats"><article><span>Members</span><strong>${g.member_count}</strong></article><article><span>Recruitment</span><strong>${esc(g.recruitment)}</strong></article><article><span>Activity</span><strong>${esc(g.activity)}</strong></article><article><span>Minimum CP</span><strong>${g.min_cp}</strong></article></div><div class="guild-body"><article class="panel"><h2>About</h2><p class="preserve">${esc(g.description || 'No description provided.')}</p><div class="tag-list">${tags}</div>${guildHouse(g)}</article><aside class="panel"><h3>Guild details</h3><p>Language: ${esc(g.language)}</p><p>Beginner friendly: ${g.beginner_friendly ? 'Yes' : 'No'}</p><p>Voice chat: ${g.voice_required ? 'Required' : 'Not required'}</p>${discordUrl ? `<p><a href="${esc(discordUrl)}" rel="nofollow noopener" target="_blank">Discord invitation ↗</a></p>` : ''}${websiteUrl ? `<p><a href="${esc(websiteUrl)}" rel="nofollow noopener" target="_blank">Guild website ↗</a></p>` : ''}<p class="muted">Updated ${stamp(g.updated)} · Community-submitted</p>${bookmark}</aside></div>${owner ? `<div class="actions"><a class="button secondary" href="/guilds/${g.id}/edit">Edit guild</a></div>` : `<div class="actions"><a class="button secondary" href="/messages/compose?guild=${g.id}">Message guild owner</a></div>`}</section>`, session);
        }
        if (method === 'GET' && tail === 'edit' && session && g.owner_id === session.id) {
          const focusRows = await env.DB.prepare('SELECT focus FROM guild_focuses WHERE guild_id = ?').bind(g.id).all();
          g.focuses = focusRows.results.map(r => r.focus);
          return response('Edit guild', `${pageTitle('GUILD MANAGEMENT', 'Edit guild.', g.name)}${holdNotice(await env.DB.prepare("SELECT reason FROM moderation_holds WHERE content_type='guild' AND content_id=? AND subject_id=? AND released IS NULL").bind(g.id, session.id).first())}${guildForm(g, session, `/guilds/${g.id}/edit`)}`, session);
        }
      }
      if (method === 'GET' && path === '/guidelines') return response('Community Guidelines', `<article class="guidelines panel">${pageTitle('TAMRIEL COMMUNITY', 'Community Guidelines & Disclaimers', 'Play together. Respect each other. Keep Tamriel welcoming.')}<h3>1. Our Community</h3><p>Tamriel Guilds is independent and built to help ESO players discover guilds, recruit members, find groups and connect respectfully.</p><h3>2. Age and Conduct</h3><p>Users must meet applicable local age requirements and follow a PG-13 standard. Harassment, hate speech, threats, exploitation and impersonation are prohibited.</p><h3>3. Privacy and Safety</h3><p>Do not publish another person's private identifying information. Use good judgment when sharing account details or meeting community members.</p><h3>4. Listings and Moderation</h3><p>Guilds and profiles must be accurate and appropriate. Administrators may remove content or restrict accounts to maintain safety.</p><h3>5. Interaction Disclaimer</h3><p>Tamriel Community is not a party to relationships or interactions between users. All guild, profile and event information is community-submitted and should be independently evaluated.</p><h3>6. Third Parties</h3><p>External services are independently operated and not controlled by this project.</p></article>`, session);
      if (method === 'GET' && path === '/privacy') return response('Beta privacy notice', privacyNotice(), session);
      if (method === 'GET' && path === '/art-credits') return response('Art credits', `<article class="guidelines panel">${pageTitle('CREATOR RESOURCES', 'Art and visual credits', 'An independent community project.')}<p>This site uses original styling rather than third-party artwork. ESO, ZeniMax Online Studios, Bethesda, and their trademarks are third-party property. Tamriel Community is not affiliated with or endorsed by them.</p><p>ESO creator resources are available from the <a href="https://www.elderscrollsonline.com/en-us/community" rel="noopener noreferrer">official community page</a>. Their inclusion in a resource package does not establish permission for every use.</p></article>`, session);

      if (method === 'POST') {
        const origin = request.headers.get('Origin');
        if (origin && origin !== url.origin) return errorResponse(403, 'Invalid request origin.', session);
        if (!request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded')) return errorResponse(415, 'Unsupported request.', session);
        const params = await bodyParams(request);

        if (['/register', '/login', '/recover', '/account/recovery', '/admin/access', '/admin/ban', '/admin/ip-bans', '/admin/featured', '/admin/achievement-catalog'].includes(path) || path.startsWith('/moderation/holds/') || path.startsWith('/account/two-factor/')) {
          const window = Math.floor(Date.now() / 900000);
          const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
          const bucket = await sha256(`${window}:${ip}`);
          await env.DB.prepare('DELETE FROM auth_attempts WHERE window < ?').bind(window - 1).run();
          const attempt = await env.DB.prepare(`INSERT INTO auth_attempts (bucket, window, attempts) VALUES (?, ?, 1)
            ON CONFLICT(bucket) DO UPDATE SET attempts = attempts + 1 WHERE attempts < 20`).bind(bucket, window).run();
          if (!attempt.meta.changes) return errorResponse(429, 'Too many authentication attempts. Try again later.', session);
        }
        if (path === '/register') {
          const username = required(params, 'username', 40);
          const password = required(params, 'password', 128);
          if (password.length < 12) throw new InputError('Password must be at least 12 characters.');
          if (!/^[a-zA-Z0-9_.-]+$/.test(username)) throw new InputError('Invalid username.');
          const existing = await env.DB.prepare('SELECT id FROM users WHERE username = ?').bind(username).first();
          if (existing) throw new InputError('Username is unavailable.');
          const id = crypto.randomUUID();
          await env.DB.prepare('INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)').bind(id, username, await hashPassword(password)).run();
          const token = randomHex(32);
          const tokenHash = await sha256(token);
          const csrfToken = randomHex(32);
          await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, csrf, expires) VALUES (?, ?, ?, ?)').bind(tokenHash, id, csrfToken, Date.now() + 7 * 86400000).run();
          return redirect('/', `tamriel_session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${7 * 86400}`);
        }
        if (path === '/login') {
          const username = required(params, 'username', 40);
          const password = required(params, 'password', 128);
          const user = await env.DB.prepare('SELECT * FROM users WHERE username = ?').bind(username).first();
          const validPassword = await verifyPassword(password, user ? user.password_hash : '00000000000000000000000000000000:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=');
          if (!user || !validPassword) throw new InputError('Invalid username or password.');
          const factor = await env.DB.prepare('SELECT enabled FROM user_two_factor WHERE user_id=?').bind(user.id).first();
          const proof = factor?.enabled ? await consumeTwoFactor(env, user, (params.get('code') || '').trim(), null) : null;
          if (factor?.enabled && !proof) throw new InputError('Invalid username, password or authenticator code.');
          const token = randomHex(32);
          const tokenHash = await sha256(token);
          const csrfToken = randomHex(32);
          const createdSession = await env.DB.prepare(`INSERT INTO sessions (token_hash, user_id, csrf, expires)
            SELECT ?, id, ?, ? FROM users WHERE id=? AND password_hash=?
            AND NOT EXISTS (SELECT 1 FROM user_bans WHERE user_id=users.id AND active=1)
            AND ((? IS NULL AND NOT EXISTS (SELECT 1 FROM user_two_factor WHERE user_id=users.id AND enabled=1))
              OR (? IS NOT NULL AND EXISTS (SELECT 1 FROM user_two_factor WHERE user_id=users.id AND enabled=1 AND secret=? AND last_counter=?)))`)
            .bind(tokenHash, csrfToken, Date.now() + 7 * 86400000, user.id, user.password_hash, proof?.secret || null, proof?.secret || null, proof?.secret || null, proof?.counter ?? null).run();
          if (!createdSession.meta.changes) return errorResponse(400, 'Invalid username or password.', session);
          return redirect('/dashboard', `tamriel_session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${7 * 86400}`);
        }
        if (path === '/recover') {
          const username = required(params, 'username', 40), code = required(params, 'code', 64), password = required(params, 'password', 128);
          if (password.length < 12) throw new InputError('Password must be at least 12 characters.');
          if (!/^[a-f0-9]{64}$/.test(code)) return errorResponse(400, 'Invalid username or recovery code.', session);
          const tokenHash = await sha256(code), newHash = await hashPassword(password);
          const results = await env.DB.batch([
            env.DB.prepare(`UPDATE users SET password_hash=? WHERE id=(SELECT user_id FROM recovery_codes
              WHERE token_hash=? AND user_id=(SELECT id FROM users WHERE username=?))`).bind(newHash, tokenHash, username),
            env.DB.prepare(`DELETE FROM sessions WHERE user_id=(SELECT user_id FROM recovery_codes
              WHERE token_hash=? AND user_id=(SELECT id FROM users WHERE username=?))`).bind(tokenHash, username),
            env.DB.prepare(`DELETE FROM user_two_factor WHERE user_id=(SELECT user_id FROM recovery_codes
              WHERE token_hash=? AND user_id=(SELECT id FROM users WHERE username=?))`).bind(tokenHash, username),
            env.DB.prepare(`DELETE FROM recovery_codes WHERE token_hash=? AND user_id=(SELECT id FROM users WHERE username=?)`).bind(tokenHash, username)
          ]);
          if (!results[0].meta.changes) return errorResponse(400, 'Invalid username or recovery code.', session);
          return response('Password reset', `${notice('Password reset. All sessions were signed out, two-factor authentication was disabled, and this code was consumed. Sign in and create a new recovery code.')}<p><a href="/login">Sign in</a></p>`, null);
        }
        if (!session) return errorResponse(401, 'Please sign in first.', session);
        if (params.get('csrf') !== session.csrf) return errorResponse(403, 'Invalid request token.', session);
        if (path === '/account/two-factor/setup') {
          if (!/^[a-f0-9]{64}$/i.test(env.TWO_FACTOR_KEY || '')) return errorResponse(503, 'Two-factor authentication is not configured.', session);
          const user = await env.DB.prepare('SELECT password_hash FROM users WHERE id=?').bind(session.id).first();
          if (!user || !await verifyPassword(required(params, 'password', 128), user.password_hash)) return errorResponse(400, 'Invalid password.', session);
          if (!await env.DB.prepare('SELECT 1 FROM recovery_codes WHERE user_id=?').bind(session.id).first()) return errorResponse(400, 'Create a recovery code first.', session);
          const secret = crypto.getRandomValues(new Uint8Array(20));
          const encrypted = await encryptTwoFactor(secret, session.id, env.TWO_FACTOR_KEY);
          const result = await env.DB.prepare(`INSERT INTO user_two_factor (user_id,secret,pending_csrf,pending_until)
            SELECT id,?,?,? FROM users WHERE id=? AND password_hash=? AND EXISTS (SELECT 1 FROM sessions WHERE user_id=? AND csrf=? AND expires>?)
              AND EXISTS (SELECT 1 FROM recovery_codes WHERE user_id=users.id)
            ON CONFLICT(user_id) DO UPDATE SET secret=excluded.secret,pending_csrf=excluded.pending_csrf,pending_until=excluded.pending_until,last_counter=-1
            WHERE user_two_factor.enabled=0`).bind(encrypted, session.csrf, Date.now() + 600000, session.id, user.password_hash, session.id, session.csrf, Date.now()).run();
          if (!result.meta.changes) return errorResponse(403, 'Setup unavailable. Two-factor authentication may already be enabled.', session);
          return response('Add authenticator', `${pageTitle('ACCOUNT SECURITY', 'Add your authenticator.', 'Enter this key manually in your authenticator app.')}<div class="panel"><p>Key: <code>${base32(secret)}</code></p><p>Choose time-based, six digits, 30 seconds. This key is shown only now and expires in 10 minutes if not confirmed. Keep it secret.</p><form method="post" action="/account/two-factor/confirm" class="form-grid">${csrf(session)}${field('code', 'Authenticator code', '', { required: true, max: 6 })}<button class="button">Confirm and enable</button></form></div>`, session);
        }
        if (path === '/account/two-factor/confirm') {
          if (!await twoFactorAttempt(env, session.id)) return errorResponse(429, 'Too many authenticator attempts. Try later.', session);
          const pending = await env.DB.prepare('SELECT * FROM user_two_factor WHERE user_id=? AND enabled=0 AND pending_csrf=? AND pending_until>?').bind(session.id, session.csrf, Date.now()).first();
          if (!pending) return errorResponse(400, 'Setup expired or unavailable.', session);
          const counter = await twoFactorCounter(await decryptTwoFactor(pending.secret, session.id, env.TWO_FACTOR_KEY), (params.get('code') || '').trim());
          if (counter === null) return errorResponse(400, 'Invalid authenticator code.', session);
          const result = await env.DB.prepare(`UPDATE user_two_factor SET enabled=1, pending_csrf=NULL, pending_until=NULL, last_counter=?
            WHERE user_id=? AND enabled=0 AND secret=? AND pending_csrf=? AND pending_until>?
            AND EXISTS (SELECT 1 FROM sessions WHERE user_id=? AND csrf=? AND expires>?)
            AND EXISTS (SELECT 1 FROM recovery_codes WHERE user_id=?)`).bind(counter, session.id, pending.secret, session.csrf, Date.now(), session.id, session.csrf, Date.now(), session.id).run();
          if (!result.meta.changes) return errorResponse(403, 'Setup expired or unavailable.', session);
          await env.DB.prepare('DELETE FROM two_factor_attempts WHERE user_id=?').bind(session.id).run();
          await env.DB.prepare('DELETE FROM sessions WHERE user_id=? AND csrf!=?').bind(session.id, session.csrf).run();
          return response('Two-factor enabled', `${notice('Two-factor authentication enabled. Other sessions were signed out. Wait for a new code before signing in again.')}<p><a href="/account/two-factor">Account security</a></p>`, session);
        }
        if (path === '/account/two-factor/disable') {
          const user = await env.DB.prepare('SELECT id,password_hash FROM users WHERE id=?').bind(session.id).first();
          if (!user || !await verifyPassword(required(params, 'password', 128), user.password_hash)) return errorResponse(400, 'Invalid password.', session);
          const proof = await consumeTwoFactor(env, user, (params.get('code') || '').trim(), session);
          if (!proof) return errorResponse(400, 'Invalid or already used authenticator code.', session);
          const result = await env.DB.prepare(`DELETE FROM user_two_factor WHERE user_id=? AND enabled=1 AND secret=? AND last_counter=?
            AND EXISTS (SELECT 1 FROM users WHERE id=? AND password_hash=?) AND EXISTS (SELECT 1 FROM sessions WHERE user_id=? AND csrf=? AND expires>?)`)
            .bind(session.id, proof.secret, proof.counter, session.id, user.password_hash, session.id, session.csrf, Date.now()).run();
          if (!result.meta.changes) return errorResponse(403, 'Two-factor authentication could not be disabled.', session);
          await env.DB.prepare('DELETE FROM sessions WHERE user_id=? AND csrf!=?').bind(session.id, session.csrf).run();
          return response('Two-factor disabled', notice('Two-factor authentication disabled. Other sessions were signed out.'), session);
        }
        if (path === '/report') {
          const targetInput = required(params, 'target', 2048), reason = required(params, 'reason', 1000);
          let target;
          try { target = new URL(targetInput, url.origin); } catch { return errorResponse(400, 'Invalid public page URL.', session); }
          const match = target.pathname.match(/^\/(characters|guilds|groups|communities)\/([a-f0-9-]+)\/?$/);
          if (target.origin !== url.origin || !match) return errorResponse(400, 'Provide a public character, guild, group, or Discord community URL from this site.', session);
          const window = Math.floor(Date.now() / 3600000);
          const attempt = await env.DB.prepare(`INSERT INTO report_attempts (user_id, window, attempts) VALUES (?, ?, 1)
            ON CONFLICT(user_id) DO UPDATE SET window=excluded.window, attempts=CASE WHEN report_attempts.window=excluded.window THEN report_attempts.attempts+1 ELSE 1 END
            WHERE report_attempts.window!=excluded.window OR report_attempts.attempts<10`).bind(session.id, window).run();
          if (!attempt.meta.changes) return errorResponse(429, 'Report limit reached. Try again later.', session);
          const spec = reportTargets[match[1]];
          const result = await env.DB.prepare(`INSERT INTO content_reports (id, reporter_id, subject_id, content_type, content_id, title, snapshot, reason, created)
            SELECT ?, ?, owner_id, ?, id, ${spec.title}, ${spec.snapshot}, ?, ? FROM ${spec.table}
            WHERE id=? AND ${spec.publicFilter} AND owner_id!=? ON CONFLICT DO NOTHING`)
            .bind(crypto.randomUUID(), session.id, spec.type, reason, new Date().toISOString(), match[2], session.id).run();
          if (!result.meta.changes) return errorResponse(404, 'Public content not found or already reported.', session);
          return response('Report submitted', `${notice('Report submitted for review.')}<p><a href="/">Return home</a></p>`, session);
        }
        const holdAction = path.match(/^\/moderation\/holds\/([a-f0-9-]+)(\/release)?$/);
        if (holdAction) {
          if (!session.can_moderate_content) return errorResponse(404, 'Page not found.', session);
          const reason = required(params, 'reason', 1000), password = required(params, 'password', 128);
          const actor = await env.DB.prepare('SELECT password_hash FROM users WHERE id=?').bind(session.id).first();
          if (!actor || !await verifyPassword(password, actor.password_hash)) return errorResponse(400, 'Invalid password.', session);
          const now = new Date().toISOString();
          const result = holdAction[2]
            ? await env.DB.prepare(releaseHoldSql).bind(session.id, now, reason, holdAction[1], session.id, session.id, session.id, actor.password_hash, session.csrf, Date.now()).run()
            : await env.DB.prepare(createHoldSql).bind(crypto.randomUUID(), session.id, reason, now, holdAction[1], session.id, session.id, session.id, actor.password_hash, session.csrf, Date.now()).run();
          if (!result.meta.changes) return errorResponse(403, 'Hold action unavailable or not permitted.', session);
          return redirect('/moderation');
        }
        const contentModeration = path.match(/^\/moderation\/content\/([a-f0-9-]+)$/);
        if (contentModeration) {
          if (!session.is_moderator) return errorResponse(404, 'Page not found.', session);
          const status = choice(params, 'status', ['Reviewed', 'Dismissed']);
          const result = await env.DB.prepare(`UPDATE content_reports SET status=?, reviewer_id=?, reviewed=?
            WHERE id=? AND status='Pending' AND subject_id!=? AND reporter_id!=?
            AND EXISTS (SELECT 1 FROM staff_access a JOIN sessions x ON x.user_id=a.user_id WHERE a.user_id=? AND x.csrf=? AND x.expires>? AND (a.rank='owner' OR a.review_reports=1))`).bind(status, session.id, new Date().toISOString(), contentModeration[1], session.id, session.id, session.id, session.csrf, Date.now()).run();
          if (!result.meta.changes) return errorResponse(404, 'Pending report not found.', session);
          return redirect('/moderation');
        }
        if (path === '/admin/access') {
          if (!session.can_manage_users) return errorResponse(404, 'Page not found.', session);
          const userId = required(params, 'user_id', 64), rank = choice(params, 'rank', ['member', 'steward', 'moderator', 'senior_moderator', 'web_admin', 'administrator']);
          const manage = params.get('manage_users') === '1' ? 1 : 0, review = params.get('review_reports') === '1' ? 1 : 0, moderate = params.get('moderate_content') === '1' ? 1 : 0;
          if ((rank === 'member' && (manage || review || moderate)) || (!['administrator', 'web_admin'].includes(rank) && manage) || (moderate && !review)) return errorResponse(400, 'Invalid permissions for this rank.', session);
          const password = required(params, 'password', 128), actor = await env.DB.prepare('SELECT password_hash FROM users WHERE id=?').bind(session.id).first();
          if (!actor || !(await verifyPassword(password, actor.password_hash))) return errorResponse(400, 'Invalid password.', session);
          const result = await env.DB.prepare(staffUpdateSql).bind(rank, manage, review, moderate, new Date().toISOString(), session.id, userId, actor.password_hash, session.csrf, Date.now(), rank, review, moderate).run();
          if (!result.meta.changes) return errorResponse(403, 'You cannot make this change.', session);
          return response('Permissions updated', `${notice('Permissions updated.')}<p><a href="/admin">Return to administration</a></p>`, session);
        }
        if (path === '/admin/featured') {
          if (!session.can_manage_users) return errorResponse(404, 'Page not found.', session);
          const type = choice(params, 'type', ['guild', 'event', 'discord']), id = required(params, 'id', 64);
          const featured = Number(choice(params, 'featured', ['0', '1']));
          const actor = await env.DB.prepare('SELECT password_hash FROM users WHERE id=?').bind(session.id).first();
          if (!actor || !(await verifyPassword(required(params, 'password', 128), actor.password_hash))) return errorResponse(400, 'Invalid password.', session);
          const result = await env.DB.prepare(`UPDATE ${featuredTables[type]} SET featured=?,featured_by=?,featured_at=? WHERE id=?
            AND EXISTS (SELECT 1 FROM staff_access a JOIN users u ON u.id=a.user_id JOIN sessions x ON x.user_id=a.user_id
              WHERE a.user_id=? AND u.password_hash=? AND x.csrf=? AND x.expires>?
              AND (a.rank='owner' OR (a.rank IN ('administrator','web_admin') AND a.manage_users=1)))`)
            .bind(featured, session.id, new Date().toISOString(), id, session.id, actor.password_hash, session.csrf, Date.now()).run();
          if (!result.meta.changes) return errorResponse(404, 'Listing not found or action unavailable.', session);
          return redirect('/admin/featured');
        }
        if (path === '/admin/ban' || path === '/admin/ip-bans') {
          if (!session.can_manage_users || (path === '/admin/ip-bans' && session.staff_rank !== 'owner')) return errorResponse(404, 'Page not found.', session);
          const active = Number(choice(params, 'active', ['0', '1'])), reason = required(params, 'reason', 1000);
          const actor = await env.DB.prepare('SELECT password_hash FROM users WHERE id=?').bind(session.id).first();
          if (!actor || !(await verifyPassword(required(params, 'password', 128), actor.password_hash))) return errorResponse(400, 'Invalid password.', session);
          let result;
          if (path === '/admin/ban') {
            const target = required(params, 'user_id', 64);
            result = await env.DB.prepare(accountBanSql).bind(active, reason, new Date().toISOString(), session.id, target, actor.password_hash, session.csrf, Date.now()).run();
          } else {
            const address = canonicalIp(required(params, 'address', 45));
            if (!address || (active && (!ip || address === ip))) return errorResponse(400, 'Invalid address or cannot safely block your current address.', session);
            result = await env.DB.prepare(ipBanSql).bind(address, active, reason, new Date().toISOString(), session.id, actor.password_hash, session.csrf, Date.now()).run();
          }
          if (!result.meta.changes) return errorResponse(403, 'Ban action unavailable or not permitted.', session);
          return redirect(path === '/admin/ban' ? '/admin' : '/admin/ip-bans');
        }
        if (path === '/admin/achievement-catalog') {
          if (!session.can_manage_users) return errorResponse(404, 'Page not found.', session);
          const group = choice(params, 'group', ['Trials', 'Arenas', 'Dungeons']), name = required(params, 'name', 120);
          const characterId = optional(params, 'character', 36);
          if (characterId && !/^[a-f0-9-]{36}$/.test(characterId)) return errorResponse(400, 'Invalid entry request.', session);
          const details = group === 'Trials'
            ? [optional(params, 'partial_1'), optional(params, 'partial_2'), optional(params, 'hard_mode'), optional(params, 'trifecta'), null]
            : group === 'Arenas' ? [null, null, null, optional(params, 'trifecta'), 'No-death'] : [null, null, null, required(params, 'trifecta')];
          if (trialProgressGroups.find(item => item[0] === group)[1].some(row => row[1].toLowerCase() === name.toLowerCase())) return errorResponse(400, 'That activity already exists.', session);
          const actor = await env.DB.prepare('SELECT password_hash FROM users WHERE id=?').bind(session.id).first();
          if (!actor || !(await verifyPassword(required(params, 'password', 128), actor.password_hash))) return errorResponse(400, 'Invalid password.', session);
          const result = await env.DB.prepare(`INSERT INTO achievement_catalog (id,category,name,details,created_by,created)
            SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM staff_access a JOIN users u ON u.id=a.user_id JOIN sessions x ON x.user_id=a.user_id
              WHERE a.user_id=? AND u.password_hash=? AND x.csrf=? AND x.expires>?
              AND (a.rank='owner' OR (a.rank IN ('administrator','web_admin') AND a.manage_users=1)))
            AND NOT EXISTS (SELECT 1 FROM achievement_catalog WHERE category=? AND name=? COLLATE NOCASE)`)
            .bind(`custom-${crypto.randomUUID()}`, group, name, JSON.stringify(details), session.id, new Date().toISOString(), session.id, actor.password_hash, session.csrf, Date.now(), group, name).run();
          if (!result.meta.changes) return errorResponse(400, 'Entry already exists or action unavailable.', session);
          return redirect(characterId ? `/characters/${characterId}#achievements` : '/admin');
        }
        if (path === '/account/recovery') {
          const password = required(params, 'password', 128);
          const user = await env.DB.prepare('SELECT id,password_hash FROM users WHERE id=?').bind(session.id).first();
          if (!user || !(await verifyPassword(password, user.password_hash))) return errorResponse(400, 'Invalid password.', session);
          const factor = await env.DB.prepare('SELECT enabled FROM user_two_factor WHERE user_id=?').bind(session.id).first();
          const proof = factor?.enabled ? await consumeTwoFactor(env, user, (params.get('code') || '').trim(), session) : null;
          if (factor?.enabled && !proof) return errorResponse(400, 'Invalid or already used authenticator code.', session);
          const code = randomHex(32);
          const result = await env.DB.prepare(`INSERT INTO recovery_codes (user_id, token_hash, created)
            SELECT id, ?, ? FROM users WHERE id=? AND password_hash=?
            AND EXISTS (SELECT 1 FROM sessions WHERE user_id=? AND csrf=? AND expires>?)
            AND ((? IS NULL AND NOT EXISTS (SELECT 1 FROM user_two_factor WHERE user_id=users.id AND enabled=1))
              OR (? IS NOT NULL AND EXISTS (SELECT 1 FROM user_two_factor WHERE user_id=users.id AND enabled=1 AND secret=? AND last_counter=?)))
            ON CONFLICT(user_id) DO UPDATE SET token_hash=excluded.token_hash, created=excluded.created`)
            .bind(await sha256(code), new Date().toISOString(), session.id, user.password_hash, session.id, session.csrf, Date.now(), proof?.secret || null, proof?.secret || null, proof?.secret || null, proof?.counter ?? null).run();
          if (!result.meta.changes) return errorResponse(403, 'Session or password changed. Sign in again.', session);
          return response('Recovery code', `${pageTitle('ACCOUNT RECOVERY', 'Save your recovery code.', 'It will not be shown again. Keep it secret.')}<div class="panel"><p><code>${esc(code)}</code></p><p>Creating a new code replaces this one. After using it, create another.</p><a href="/account">Return to account settings</a></div>`, session);
        }
        const moderationAction = path.match(/^\/moderation\/([a-f0-9-]+)$/);
        if (moderationAction) {
          if (!session.is_moderator) return errorResponse(404, 'Page not found.', session);
          const status = choice(params, 'status', ['Reviewed', 'Dismissed']);
          const result = await env.DB.prepare(`UPDATE message_reports SET status=?, reviewer_id=?, reviewed=?
            WHERE id=? AND status='Pending' AND sender_id!=? AND reporter_id!=?
            AND EXISTS (SELECT 1 FROM staff_access a JOIN sessions x ON x.user_id=a.user_id WHERE a.user_id=? AND x.csrf=? AND x.expires>? AND (a.rank='owner' OR a.review_reports=1))`).bind(status, session.id, new Date().toISOString(), moderationAction[1], session.id, session.id, session.id, session.csrf, Date.now()).run();
          if (!result.meta.changes) return errorResponse(404, 'Pending report not found.', session);
          return redirect('/moderation');
        }
        const messageReport = path.match(/^\/messages\/([a-f0-9-]+)\/report$/);
        if (messageReport) {
          const reason = required(params, 'reason', 1000), window = Math.floor(Date.now() / 3600000);
          const attempt = await env.DB.prepare(`INSERT INTO report_attempts (user_id, window, attempts) VALUES (?, ?, 1)
            ON CONFLICT(user_id) DO UPDATE SET window=excluded.window, attempts=CASE WHEN report_attempts.window=excluded.window THEN report_attempts.attempts+1 ELSE 1 END
            WHERE report_attempts.window!=excluded.window OR report_attempts.attempts<10`).bind(session.id, window).run();
          if (!attempt.meta.changes) return errorResponse(429, 'Report limit reached. Try again later.', session);
          const result = await env.DB.prepare(`INSERT INTO message_reports (id, message_id, reporter_id, sender_id, message_body, reason, created)
            SELECT ?, id, recipient_id, sender_id, body, ?, ? FROM private_messages WHERE id=? AND recipient_id=?
            ON CONFLICT(message_id) DO NOTHING`).bind(crypto.randomUUID(), reason, new Date().toISOString(), messageReport[1], session.id).run();
          if (!result.meta.changes) return errorResponse(404, 'Message not found or already reported.', session);
          return response('Report submitted', `${notice('Report submitted for review.')}<p><a href="/messages">Return to your inbox</a></p>`, session);
        }
        if (path === '/messages/send') {
          const characterId = optional(params, 'character_id', 64), guildId = optional(params, 'guild_id', 64);
          if (characterId && guildId) return errorResponse(400, 'Choose one recipient.', session);
          const recipient = characterId || guildId || required(params, 'recipient', 40), body = required(params, 'body', 2000);
          const window = Math.floor(Date.now() / 3600000);
          const attempt = await env.DB.prepare(`INSERT INTO message_attempts (user_id, window, attempts) VALUES (?, ?, 1)
            ON CONFLICT(user_id) DO UPDATE SET window=excluded.window, attempts=CASE WHEN message_attempts.window=excluded.window THEN message_attempts.attempts+1 ELSE 1 END
            WHERE message_attempts.window!=excluded.window OR message_attempts.attempts<20`).bind(session.id, window).run();
          if (!attempt.meta.changes) return errorResponse(429, 'Message limit reached. Try again later.', session);
          const recipientCondition = characterId ? 'u.id=(SELECT owner_id FROM characters WHERE id=? AND is_public=1)' : guildId ? 'u.id=(SELECT owner_id FROM guilds WHERE id=? AND is_public=1)' : 'u.username=?';
          const result = await env.DB.prepare(`INSERT INTO private_messages (id, sender_id, recipient_id, body, sent_at)
            SELECT ?, ?, u.id, ?, ? FROM users u WHERE ${recipientCondition} AND u.id!=?
            AND NOT EXISTS (SELECT 1 FROM message_blocks b WHERE (b.blocker_id=u.id AND b.blocked_id=?) OR (b.blocker_id=? AND b.blocked_id=u.id))`)
            .bind(crypto.randomUUID(), session.id, body, new Date().toISOString(), recipient, session.id, session.id, session.id).run();
          if (!result.meta.changes) return errorResponse(400, 'Unable to deliver message.', session);
          if (characterId || guildId) return response('Message sent', `${notice('Message sent.')}<p><a href="/messages">Go to your inbox</a></p>`, session);
          return redirect('/messages');
        }
        const messageAction = path.match(/^\/messages\/([a-f0-9-]+)\/(read|delete|block)$/);
        if (messageAction) {
          const [, id, action] = messageAction;
          let result;
          if (action === 'read') result = await env.DB.prepare('UPDATE private_messages SET read_at=COALESCE(read_at, ?) WHERE id=? AND recipient_id=?').bind(new Date().toISOString(), id, session.id).run();
          else if (action === 'delete') result = await env.DB.prepare('DELETE FROM private_messages WHERE id=? AND recipient_id=?').bind(id, session.id).run();
          else result = await env.DB.prepare('INSERT OR IGNORE INTO message_blocks (blocker_id, blocked_id) SELECT recipient_id, sender_id FROM private_messages WHERE id=? AND recipient_id=?').bind(id, session.id).run();
          if (!result.meta.changes) return errorResponse(404, 'Message not found or sender already blocked.', session);
          return redirect('/messages');
        }
        if (path === '/messages/unblock') {
          const result = await env.DB.prepare('DELETE FROM message_blocks WHERE blocker_id=? AND blocked_id=?').bind(session.id, required(params, 'user_id', 64)).run();
          if (!result.meta.changes) return errorResponse(404, 'Blocked user not found.', session);
          return redirect('/messages');
        }
        if (path === '/logout') {
          await env.DB.prepare('DELETE FROM sessions WHERE csrf = ?').bind(session.csrf).run();
          return redirect('/', 'tamriel_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0');
        }
        if (path === '/account/delete') {
          if (params.get('confirmation') !== 'DELETE') return errorResponse(400, 'Type DELETE to confirm account deletion.', session);
          await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(session.id).run();
          return redirect('/', 'tamriel_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0');
        }
        if (path === '/account') {
          await env.DB.prepare('UPDATE users SET discord = ? WHERE id = ?').bind(optional(params, 'discord'), session.id).run();
          return redirect('/account');
        }
        if (path === '/events/new') {
          const guildId = required(params, 'guild_id', 64), capacity = integer(params, 'capacity', 100);
          if (!capacity) throw new InputError('Capacity must be between 1 and 100.');
          const id = crypto.randomUUID();
          const result = await env.DB.prepare(`INSERT INTO guild_events (id, guild_id, name, description, starts_at, capacity, created)
            SELECT ?, id, ?, ?, ?, ?, ? FROM guilds WHERE id=? AND owner_id=?`).bind(id, required(params, 'name'), optional(params, 'description', 2000), eventStart(params), capacity, new Date().toISOString(), guildId, session.id).run();
          if (!result.meta.changes) return errorResponse(404, 'Guild not found.', session);
          return redirect(`/events/${id}`);
        }
        const eventEdit = path.match(/^\/events\/([a-f0-9-]+)\/edit$/);
        if (eventEdit) {
          const capacity = integer(params, 'capacity', 100);
          if (!capacity) throw new InputError('Capacity must be between 1 and 100.');
          const result = await env.DB.prepare(`UPDATE guild_events SET name=?, description=?, starts_at=?, capacity=?
            WHERE id=? AND guild_id IN (SELECT id FROM guilds WHERE owner_id=?)`).bind(required(params, 'name'), optional(params, 'description', 2000), eventStart(params), capacity, eventEdit[1], session.id).run();
          if (!result.meta.changes) return errorResponse(404, 'Event not found.', session);
          return redirect(`/events/${eventEdit[1]}`);
        }
        const eventAction = path.match(/^\/events\/([a-f0-9-]+)\/(register|cancel|delete)$/);
        if (eventAction) {
          const [, id, action] = eventAction;
          let result;
          if (action === 'register') {
            result = await env.DB.prepare(`INSERT INTO event_registrations (event_id, user_id, role, created)
              SELECT e.id, ?, ?, ? FROM guild_events e JOIN guilds g ON g.id=e.guild_id
              WHERE e.id=? AND g.is_public=1 AND e.starts_at>?
              ON CONFLICT(event_id, user_id) DO UPDATE SET role=excluded.role`).bind(session.id, choice(params, 'role', eventRoles), new Date().toISOString(), id, new Date().toISOString()).run();
          } else if (action === 'cancel') {
            result = await env.DB.prepare('DELETE FROM event_registrations WHERE event_id=? AND user_id=?').bind(id, session.id).run();
          } else {
            if (params.get('confirm') !== '1') throw new InputError('Confirm event deletion.');
            result = await env.DB.prepare('DELETE FROM guild_events WHERE id=? AND guild_id IN (SELECT id FROM guilds WHERE owner_id=?)').bind(id, session.id).run();
          }
          if (!result.meta.changes) return errorResponse(404, 'Event or registration not found.', session);
          return redirect(action === 'register' ? `/events/${id}` : action === 'cancel' ? '/events/mine' : '/events');
        }
          if (path === '/groups/new') {
            const capacity = integer(params, 'capacity', 100);
            if (!capacity) throw new InputError('Capacity must be between 1 and 100.');
            const id = crypto.randomUUID();
            await env.DB.prepare(`INSERT INTO groups (id, owner_id, title, description, platform, region, starts_at, capacity, created)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, session.id, required(params, 'title'), optional(params, 'description', 2000),
              choice(params, 'platform', platforms), choice(params, 'region', regions), eventStart(params), capacity, new Date().toISOString()).run();
            return redirect(`/groups/${id}`);
          }
          const groupAction = path.match(/^\/groups\/([a-f0-9-]+)\/(register|cancel|status|delete)$/);
          if (groupAction) {
            const [, id, action] = groupAction;
            let result;
            if (action === 'register') {
              result = await env.DB.prepare(`INSERT INTO group_registrations (group_id, user_id, role, created)
                SELECT id, ?, ?, ? FROM groups WHERE id=? AND is_open=1 AND starts_at>?
                ON CONFLICT(group_id, user_id) DO UPDATE SET role=excluded.role`).bind(session.id, choice(params, 'role', eventRoles), new Date().toISOString(), id, new Date().toISOString()).run();
            } else if (action === 'cancel') {
              result = await env.DB.prepare('DELETE FROM group_registrations WHERE group_id=? AND user_id=? AND group_id IN (SELECT id FROM groups WHERE starts_at>?)').bind(id, session.id, groupCutoff()).run();
            } else if (action === 'status') {
              const open = choice(params, 'open', ['0', '1']);
              result = await env.DB.prepare('UPDATE groups SET is_open=? WHERE id=? AND owner_id=? AND starts_at>?').bind(Number(open), id, session.id, groupCutoff()).run();
            } else {
              if (params.get('confirm') !== '1') throw new InputError('Confirm group deletion.');
              result = await env.DB.prepare('DELETE FROM groups WHERE id=? AND owner_id=?').bind(id, session.id).run();
            }
            if (!result.meta.changes) return errorResponse(404, 'Group or registration not found.', session);
            return redirect(action === 'register' || action === 'status' ? `/groups/${id}` : action === 'cancel' ? '/groups/mine' : '/groups');
          }
        if (path === '/applications') {
          const guildId = required(params, 'guild_id', 64);
          const message = required(params, 'message', 2000);
          const now = new Date().toISOString();
          const result = await env.DB.prepare(`INSERT INTO guild_applications (id, guild_id, applicant_id, message, status, created, updated)
            SELECT ?, id, ?, ?, 'Pending', ?, ? FROM guilds
            WHERE id = ? AND is_public = 1 AND recruitment != 'Closed' AND owner_id != ?
            ON CONFLICT(guild_id, applicant_id) DO UPDATE SET message=excluded.message, status='Pending',
              created=excluded.created, updated=excluded.updated WHERE guild_applications.status='Withdrawn'`)
            .bind(crypto.randomUUID(), session.id, message, now, now, guildId, session.id).run();
          if (!result.meta.changes) return errorResponse(400, 'Guild is unavailable or you already have an application.', session);
          return redirect('/applications');
        }
        const applicationAction = path.match(/^\/applications\/([a-f0-9-]+)\/(withdraw|decision)$/);
        if (applicationAction) {
          const [, id, action] = applicationAction;
          const now = new Date().toISOString();
          const result = action === 'withdraw'
            ? await env.DB.prepare(`UPDATE guild_applications SET status='Withdrawn', updated=?
                WHERE id=? AND applicant_id=? AND status='Pending'`).bind(now, id, session.id).run()
            : await env.DB.prepare(`UPDATE guild_applications SET status=?, updated=?
                WHERE id=? AND status='Pending' AND guild_id IN (SELECT id FROM guilds WHERE owner_id=?)`)
              .bind(choice(params, 'decision', ['Accepted', 'Declined']), now, id, session.id).run();
          if (!result.meta.changes) return errorResponse(404, 'Application not found or no longer pending.', session);
          return redirect(action === 'withdraw' ? '/applications' : '/recruitment');
        }
        const progressAction = path.match(/^\/characters\/([a-f0-9-]+)\/achievements\/progress$/);
        if (progressAction) {
          const c = await env.DB.prepare('SELECT id, owner_id FROM characters WHERE id = ?').bind(progressAction[1]).first();
          if (!c || c.owner_id !== session.id) return errorResponse(404, 'Character not found.', session);
          const selected = params.getAll('completed');
          const custom = await env.DB.prepare('SELECT id,category,name,details FROM achievement_catalog ORDER BY created,id').bind().all();
          const keys = progressKeys(progressGroups(custom.results));
          if (params.get('progress_form') !== '1' || selected.length > keys.size || selected.some(key => !keys.has(key)) || new Set(selected).size !== selected.length) throw new InputError('Invalid achievement progress.');
          await env.DB.prepare(`INSERT INTO character_trial_progress (character_id, completed, updated) VALUES (?, ?, ?)
            ON CONFLICT(character_id) DO UPDATE SET completed=excluded.completed, updated=excluded.updated`).bind(c.id, JSON.stringify(selected), new Date().toISOString()).run();
          return redirect(`/characters/${c.id}#achievements`);
        }
        const achievementAction = path.match(/^\/characters\/([a-f0-9-]+)\/achievements(?:\/([a-f0-9-]+)\/(edit|delete))?$/);
        if (achievementAction) {
          const [, characterId, achievementId, action] = achievementAction;
          const c = await env.DB.prepare('SELECT id, owner_id FROM characters WHERE id = ?').bind(characterId).first();
          if (!c || c.owner_id !== session.id) return errorResponse(404, 'Character not found.', session);
          if (achievementId && !await env.DB.prepare('SELECT id FROM achievements WHERE id = ? AND character_id = ?').bind(achievementId, c.id).first()) return errorResponse(404, 'Achievement not found.', session);
          if (action === 'delete') await env.DB.prepare('DELETE FROM achievements WHERE id = ? AND character_id = ?').bind(achievementId, c.id).run();
          else {
            const values = [required(params, 'name'), choice(params, 'scope', ['Unknown', 'Account-wide', 'Character-specific']), optional(params, 'notes', 1000), new Date().toISOString()];
            if (achievementId) await env.DB.prepare('UPDATE achievements SET name = ?, scope = ?, notes = ?, updated = ? WHERE id = ? AND character_id = ?').bind(...values, achievementId, c.id).run();
            else await env.DB.prepare('INSERT INTO achievements (name, scope, notes, updated, id, character_id) VALUES (?, ?, ?, ?, ?, ?)').bind(...values, crypto.randomUUID(), c.id).run();
          }
          return redirect(`/characters/${c.id}`);
        }
        const showcaseAction = path.match(/^\/characters\/([a-f0-9-]+)\/showcases\/(crafting|collection)(?:\/([a-f0-9-]+)\/(edit|delete))?$/);
        if (showcaseAction) {
          const [, characterId, kind, entryId, action] = showcaseAction;
          const c = await env.DB.prepare('SELECT id, owner_id FROM characters WHERE id = ?').bind(characterId).first();
          if (!c || c.owner_id !== session.id) return errorResponse(404, 'Character not found.', session);
          if (entryId && !await env.DB.prepare('SELECT id FROM character_showcases WHERE id = ? AND character_id = ? AND kind = ?').bind(entryId, c.id, kind).first()) return errorResponse(404, 'Entry not found.', session);
          if (action === 'delete') await env.DB.prepare('DELETE FROM character_showcases WHERE id = ? AND character_id = ? AND kind = ?').bind(entryId, c.id, kind).run();
          else {
            const values = [required(params, 'name'), choice(params, 'scope', ['Unknown', 'Account-wide', 'Character-specific']), optional(params, 'notes', 1000), new Date().toISOString()];
            if (entryId) await env.DB.prepare('UPDATE character_showcases SET name = ?, scope = ?, notes = ?, updated = ? WHERE id = ? AND character_id = ? AND kind = ?').bind(...values, entryId, c.id, kind).run();
            else await env.DB.prepare('INSERT INTO character_showcases (name, scope, notes, updated, id, character_id, kind) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(...values, crypto.randomUUID(), c.id, kind).run();
          }
          return redirect(`/characters/${c.id}`);
        }
        if (path === '/characters/new') {
          const id = crypto.randomUUID();
          await env.DB.prepare(`INSERT INTO characters (id, owner_id, name, account_name, platform, region, alliance, class, race, title, level, champion_points, mundus, health, magicka, stamina, is_public, updated)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, session.id,
            required(params, 'name'), required(params, 'account_name'), choice(params, 'platform', platforms), choice(params, 'region', regions),
            choice(params, 'alliance', alliances), choice(params, 'class', classes), choice(params, 'race', races),
            optional(params, 'title'), integer(params, 'level', 50), integer(params, 'champion_points', 3600),
            optional(params, 'mundus'), integer(params, 'health', 100000), integer(params, 'magicka', 100000),
            integer(params, 'stamina', 100000), params.get('is_public') === '1' ? 1 : 0, new Date().toISOString()).run();
          return redirect(`/characters/${id}`);
        }
        const characterEdit = path.match(/^\/characters\/([a-f0-9-]+)\/edit$/);
        if (characterEdit) {
          const c = await env.DB.prepare('SELECT * FROM characters WHERE id = ?').bind(characterEdit[1]).first();
          if (!c || c.owner_id !== session.id) return errorResponse(404, 'Character not found.', session);
          await env.DB.prepare(`UPDATE characters SET name=?, account_name=?, platform=?, region=?, alliance=?, class=?, race=?, title=?, level=?, champion_points=?, mundus=?, health=?, magicka=?, stamina=?, is_public=?, updated=? WHERE id=? AND owner_id=?`).bind(
            required(params, 'name'), required(params, 'account_name'), choice(params, 'platform', platforms), choice(params, 'region', regions),
            choice(params, 'alliance', alliances), choice(params, 'class', classes), choice(params, 'race', races),
            optional(params, 'title'), integer(params, 'level', 50), integer(params, 'champion_points', 3600),
            optional(params, 'mundus'), integer(params, 'health', 100000), integer(params, 'magicka', 100000),
            integer(params, 'stamina', 100000), params.get('is_public') === '1' ? 1 : 0, new Date().toISOString(), c.id, session.id).run();
          return redirect(`/characters/${c.id}`);
        }
        const buildCreate = path.match(/^\/characters\/([a-f0-9-]+)\/builds\/new$/);
        if (buildCreate) {
          const c = await env.DB.prepare('SELECT * FROM characters WHERE id = ?').bind(buildCreate[1]).first();
          if (!c || c.owner_id !== session.id) return errorResponse(404, 'Character not found.', session);
          const id = crypto.randomUUID();
          await env.DB.prepare(`INSERT INTO builds (id, character_id, name, category, skills, champion_points, mundus, food, potions, consumables, attributes, rotation, strategy, notes, updated)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, c.id, required(params, 'name'), optional(params, 'category', 40),
            optional(params, 'skills', 4000), optional(params, 'champion_points', 4000), optional(params, 'mundus'), optional(params, 'food'),
            optional(params, 'potions'), optional(params, 'consumables', 4000), optional(params, 'attributes', 4000),
            optional(params, 'rotation', 4000), optional(params, 'strategy', 4000), optional(params, 'notes', 4000), new Date().toISOString()).run();
          return redirect(`/characters/${c.id}/builds/${id}`);
        }
        const buildEdit = path.match(/^\/characters\/([a-f0-9-]+)\/builds\/([a-f0-9-]+)\/edit$/);
        if (buildEdit) {
          const b = await env.DB.prepare('SELECT * FROM builds WHERE id = ? AND character_id = ?').bind(buildEdit[2], buildEdit[1]).first();
          const c = await env.DB.prepare('SELECT * FROM characters WHERE id = ?').bind(buildEdit[1]).first();
          if (!b || !c || c.owner_id !== session.id) return errorResponse(404, 'Build not found.', session);
          await env.DB.prepare(`UPDATE builds SET name=?, category=?, skills=?, champion_points=?, mundus=?, food=?, potions=?, consumables=?, attributes=?, rotation=?, strategy=?, notes=?, updated=? WHERE id=? AND character_id=?`).bind(
            required(params, 'name'), optional(params, 'category', 40), optional(params, 'skills', 4000),
            optional(params, 'champion_points', 4000), optional(params, 'mundus'), optional(params, 'food'),
            optional(params, 'potions'), optional(params, 'consumables', 4000), optional(params, 'attributes', 4000),
            optional(params, 'rotation', 4000), optional(params, 'strategy', 4000), optional(params, 'notes', 4000),
            new Date().toISOString(), b.id, c.id).run();
          return redirect(`/characters/${c.id}/builds/${b.id}`);
        }
        const communityAction = path.match(/^\/communities\/([a-f0-9-]+)\/(edit|delete)$/);
        if (path === '/communities/new' || communityAction) {
          const entry = communityAction ? await env.DB.prepare('SELECT * FROM discord_communities WHERE id=? AND owner_id=?').bind(communityAction[1], session.id).first() : null;
          if (communityAction && !entry) return errorResponse(404, 'Community not found.', session);
          if (communityAction && communityAction[2] === 'delete') {
            if (params.get('confirm') !== '1') return errorResponse(400, 'Confirm deletion first.', session);
            const result = await env.DB.prepare('DELETE FROM discord_communities WHERE id=? AND owner_id=?').bind(entry.id, session.id).run();
            if (!result.meta.changes) return errorResponse(404, 'Community not found.', session);
            return redirect('/communities/mine');
          }
          const invite = discordInvite(required(params, 'invite', 2048));
          if (!invite) return errorResponse(400, 'Provide an HTTPS Discord invite URL.', session);
          const values = [required(params, 'name'), optional(params, 'description', 2000), invite,
            choice(params, 'platform', ['Any', ...guildPlatforms]), choice(params, 'region', ['Any', 'North America', 'Europe']),
            params.get('is_public') === '1' ? 1 : 0, new Date().toISOString()];
          const id = entry ? entry.id : crypto.randomUUID();
          if (entry) {
            const result = await env.DB.prepare('UPDATE discord_communities SET name=?, description=?, invite=?, platform=?, region=?, is_public=?, updated=? WHERE id=? AND owner_id=?').bind(...values, id, session.id).run();
            if (!result.meta.changes) return errorResponse(404, 'Community not found.', session);
          } else await env.DB.prepare('INSERT INTO discord_communities (name, description, invite, platform, region, is_public, updated, id, owner_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(...values, id, session.id).run();
          return redirect(`/communities/${id}`);
        }
        const bookmarkAction = path.match(/^\/guild-bookmarks\/([a-f0-9-]+)\/(add|remove)$/);
        if (bookmarkAction) {
          const [, id, action] = bookmarkAction;
          if (action === 'remove') {
            await env.DB.prepare('DELETE FROM guild_bookmarks WHERE user_id=? AND guild_id=?').bind(session.id, id).run();
            return redirect('/guild-bookmarks');
          }
          const result = await env.DB.prepare(`INSERT INTO guild_bookmarks (user_id, guild_id, created)
            SELECT ?, id, ? FROM guilds WHERE id=? AND is_public=1 AND owner_id!=?
            AND (SELECT COUNT(*) FROM guild_bookmarks WHERE user_id=?)<100
            ON CONFLICT(user_id, guild_id) DO NOTHING`).bind(session.id, new Date().toISOString(), id, session.id, session.id).run();
          if (!result.meta.changes && !await env.DB.prepare('SELECT 1 FROM guild_bookmarks b JOIN guilds g ON g.id=b.guild_id WHERE b.user_id=? AND b.guild_id=? AND g.is_public=1').bind(session.id, id).first()) return errorResponse(400, 'Guild is unavailable or your bookmark limit is reached.', session);
          return redirect(`/guilds/${id}`);
        }
        if (path === '/guilds/new') {
          const id = crypto.randomUUID();
          const accent = optional(params, 'accent', 7) || '#d8b77c';
          await env.DB.prepare(`INSERT INTO guilds (id, owner_id, name, description, platform, region, alliance, member_count, activity, recruitment, language, voice_required, beginner_friendly, min_cp, discord, website, accent, is_public, house_name, house_visit, updated)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, session.id,
            required(params, 'name'), optional(params, 'description', 6000), choice(params, 'platform', guildPlatforms),
            choice(params, 'region', regions), choice(params, 'alliance', alliances), integer(params, 'member_count', 100000),
            choice(params, 'activity', activities), choice(params, 'recruitment', recruitment), optional(params, 'language', 40),
            params.get('voice_required') === '1' ? 1 : 0, params.get('beginner_friendly') === '1' ? 1 : 0,
            integer(params, 'min_cp', 3600), optionalUrl(params, 'discord'), optionalUrl(params, 'website'),
            /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#d8b77c', params.get('is_public') === '1' ? 1 : 0,
            optional(params, 'house_name', 120), optional(params, 'house_visit', 2000), new Date().toISOString()).run();
          for (const focus of [...new Set(params.getAll('focus'))].filter(v => guildFocuses.includes(v))) {
            await env.DB.prepare('INSERT INTO guild_focuses (guild_id, focus) VALUES (?, ?)').bind(id, focus).run();
          }
          return redirect(`/guilds/${id}`);
        }
        const equipmentCreate = path.match(/^\/characters\/([a-f0-9-]+)(?:\/builds\/([a-f0-9-]+))?\/equipment(\/delete)?$/);
        if (equipmentCreate) {
          const c = await env.DB.prepare('SELECT * FROM characters WHERE id = ?').bind(equipmentCreate[1]).first();
          if (!c || c.owner_id !== session.id) return errorResponse(404, 'Character not found.', session);
          const buildId = equipmentCreate[2] || null;
          if (buildId) {
            const b = await env.DB.prepare('SELECT * FROM builds WHERE id = ? AND character_id = ?').bind(buildId, c.id).first();
            if (!b) return errorResponse(404, 'Build not found.', session);
          }
          const slot = choice(params, 'slot', equipmentSlots);
          const target = buildId ? `/characters/${c.id}/builds/${buildId}` : `/characters/${c.id}`;
          const filter = buildId ? 'build_id = ?' : 'build_id IS NULL';
          const args = buildId ? [c.id, buildId, slot] : [c.id, slot];
          const remove = env.DB.prepare(`DELETE FROM equipment WHERE character_id = ? AND ${filter} AND slot = ?`).bind(...args);
          if (equipmentCreate[3]) {
            await remove.run();
            return redirect(target);
          }
          const twoHanded = params.get('two_handed') === '1';
          if (twoHanded && !['Front main hand', 'Back main hand'].includes(slot)) throw new InputError('Only a main-hand weapon can be two-handed.');
          const items = buildId
            ? await env.DB.prepare('SELECT * FROM equipment WHERE character_id = ? AND build_id = ?').bind(c.id, buildId).all()
            : await env.DB.prepare('SELECT * FROM equipment WHERE character_id = ? AND build_id IS NULL').bind(c.id).all();
          const bar = slot.split(' ')[0];
          if (twoHanded && items.results.some(i => i.slot === `${bar} off hand`)) throw new InputError('Remove the off-hand item before equipping a two-handed weapon.');
          if (slot.endsWith('off hand') && items.results.some(i => i.slot === `${bar} main hand` && i.two_handed)) throw new InputError('Remove the two-handed weapon before equipping an off-hand item.');
          const insert = env.DB.prepare(`INSERT INTO equipment (id, character_id, build_id, slot, name, set_name, item_type, quality, trait, enchantment, details, two_handed)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(crypto.randomUUID(), c.id, buildId, slot, required(params, 'name'),
            optional(params, 'set_name'), optional(params, 'item_type'), optional(params, 'quality'), optional(params, 'trait'),
            optional(params, 'enchantment'), optional(params, 'details', 1000), twoHanded ? 1 : 0);
          await env.DB.batch([remove, insert]);
          return redirect(target);
        }
        const guildEdit = path.match(/^\/guilds\/([a-f0-9-]+)\/edit$/);
        if (guildEdit) {
          const g = await env.DB.prepare('SELECT * FROM guilds WHERE id = ?').bind(guildEdit[1]).first();
          if (!g || g.owner_id !== session.id) return errorResponse(404, 'Guild not found.', session);
          const accent = optional(params, 'accent', 7) || '#d8b77c';
          await env.DB.prepare(`UPDATE guilds SET name=?, description=?, platform=?, region=?, alliance=?, member_count=?, activity=?, recruitment=?, language=?, voice_required=?, beginner_friendly=?, min_cp=?, discord=?, website=?, accent=?, is_public=?, house_name=?, house_visit=?, updated=? WHERE id=? AND owner_id=?`).bind(
            required(params, 'name'), optional(params, 'description', 6000), choice(params, 'platform', guildPlatforms),
            choice(params, 'region', regions), choice(params, 'alliance', alliances), integer(params, 'member_count', 100000),
            choice(params, 'activity', activities), choice(params, 'recruitment', recruitment), optional(params, 'language', 40),
            params.get('voice_required') === '1' ? 1 : 0, params.get('beginner_friendly') === '1' ? 1 : 0,
            integer(params, 'min_cp', 3600), optionalUrl(params, 'discord'), optionalUrl(params, 'website'),
            /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#d8b77c', params.get('is_public') === '1' ? 1 : 0,
            optional(params, 'house_name', 120), optional(params, 'house_visit', 2000),
            new Date().toISOString(), g.id, session.id).run();
          await env.DB.prepare('DELETE FROM guild_focuses WHERE guild_id = ?').bind(g.id).run();
          for (const focus of [...new Set(params.getAll('focus'))].filter(v => guildFocuses.includes(v))) {
            await env.DB.prepare('INSERT INTO guild_focuses (guild_id, focus) VALUES (?, ?)').bind(g.id, focus).run();
          }
          return redirect(`/guilds/${g.id}`);
        }
      }
      return errorResponse(404, 'Page not found.', session);
    } catch (error) {
      if (error.message?.includes('content_on_hold')) return errorResponse(403, 'This listing is on hold and cannot be published.', session);
      if (error instanceof InputError) return errorResponse(400, error.message, session);
      console.error(error);
      return errorResponse(500, 'An unexpected error occurred.', session);
    }
  }
};
