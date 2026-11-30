'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { openDatabase, createApp } = require('./server');

async function exerciseAchievements(request, region, db) {
  async function get(path, cookie = '') {
    const response = await request(path, { headers: { cookie } });
    return { status: response.status, text: await response.text() };
  }
  async function post(path, data, cookie = '') {
    const response = await request(path, {
      method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(data), redirect: 'manual'
    });
    return { status: response.status, location: response.headers.get('location'), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  }
  const csrf = text => text.match(/name="csrf" value="([^"]+)"/)[1];
  const owner = await post('/register', { username: 'owner', password: 'a secure password' });
  const other = await post('/register', { username: 'other', password: 'another safe password' });
  assert.equal(owner.status, 303);
  const token = csrf((await get('/dashboard', owner.cookie)).text);
  const otherToken = csrf((await get('/dashboard', other.cookie)).text);
  assert.equal((await post('/account', { csrf: token, discord: '<discord-name>' }, owner.cookie)).status, 303);
  const character = { csrf: token, name: 'Test character', account_name: '@owner', platform: 'PC/Mac', region, alliance: 'Aldmeri Dominion', class: 'Arcanist', race: 'Khajiit' };
  const profile = (await post('/characters/new', character, owner.cookie)).location;
  assert.ok(profile);
  const characterId = profile.split('/').pop();
  db.prepare('INSERT INTO character_trial_progress (character_id, completed, updated) VALUES (?, ?, ?)').run(characterId, JSON.stringify(['blackrose-prison:4', 'vateshran-hollows:4']), new Date().toISOString());
  assert.equal((await post(`${profile}/showcases/crafting`, { csrf: token, name: '<Alchemy>', scope: 'Character-specific', notes: '<learned>' }, owner.cookie)).status, 303);
  assert.equal((await post(`${profile}/showcases/collection`, { csrf: token, name: 'Collected mount', scope: 'Account-wide', notes: 'Self-reported' }, owner.cookie)).status, 303);
  assert.equal((await post(`${profile}/showcases/crafting`, { csrf: otherToken, name: 'Stolen', scope: 'Unknown' }, other.cookie)).status, 404);
  assert.equal((await post(`${profile}/showcases/crafting`, { csrf: token, name: 'Invalid', scope: 'Verified' }, owner.cookie)).status, 400);
  assert.equal((await post(`${profile}/showcases/collection`, { csrf: token, name: 'Too long', scope: 'Unknown', notes: 'x'.repeat(1001) }, owner.cookie)).status, 400);
  assert.equal((await post(`${profile}/achievements`, { csrf: token, name: '<My achievement>', scope: 'Account-wide', notes: '<script>not executable</script>' }, owner.cookie)).status, 303);
  assert.equal((await get(profile)).status, 404);
  assert.equal((await get(profile, other.cookie)).status, 404);
  const ownPage = await get(profile, owner.cookie);
  for (const activity of ['Hel Ra Citadel', 'Aetherian Archive', 'Sanctum Ophidia', 'Maw of Lorkhaj', 'Halls of Fabrication', 'Asylum Sanctorium', 'Cloudrest', 'Sunspire', 'Kyne&#39;s Aegis', 'Rockgrove', 'Lucent Citadel', 'Ossein Cage', 'Blackrose Prison', 'Maelstrom Arena', 'Vateshran Hollows']) {
    assert.ok(ownPage.text.includes(activity), `Missing ${activity}`);
  }
  assert.doesNotMatch(ownPage.text, /Dreadsail Reef|Sanity&#39;s Edge/);
  const trialsTable = ownPage.text.split('<caption>Trials</caption>')[1].split('</table>')[0];
  const arenasTable = ownPage.text.split('<caption>Arenas</caption>')[1].split('</table>')[0];
  assert.match(trialsTable, /<th scope="col">Trifecta<\/th>/);
  assert.match(trialsTable, /<th scope="col">Partial HM 1<\/th>/);
  assert.match(trialsTable, /<th scope="col">Partial HM 2<\/th>/);
  assert.match(trialsTable, /<th scope="col">Hard mode<\/th>/);
  assert.doesNotMatch(trialsTable, /<th scope="col">No-death<\/th>/);
  assert.match(arenasTable, /<th scope="col">No-death<\/th>/);
  assert.match(arenasTable, /<th scope="col">Trifecta<\/th>/);
  assert.doesNotMatch(arenasTable, /<th scope="col">(?:Partial HM 1|Partial HM 2|Hard mode)<\/th>/);
  for (const id of ['blackrose-prison', 'maelstrom-arena', 'vateshran-hollows']) assert.match(arenasTable, new RegExp(`value="${id}:5"`));
  assert.match(arenasTable, /value="blackrose-prison:4"[^>]* checked/);
  assert.match(arenasTable, /value="vateshran-hollows:4"[^>]* checked/);
  assert.match(arenasTable, /Unchained/);
  assert.match(arenasTable, /Spirit Slayer/);
  assert.doesNotMatch(arenasTable, /value="maelstrom-arena:4"/);
  const dungeonTable = ownPage.text.split('<caption>Dungeons</caption>')[1].split('</table>')[0];
  assert.match(dungeonTable, /<th scope="col">Dungeon trifectas<\/th>/);
  for (const [id, name, achievement] of [
    ['fang-lair', 'Fang Lair', 'Leave No Bone Unbroken'],
    ['scalecaller-peak', 'Scalecaller Peak', 'Mountain God'],
    ['moon-hunter-keep', 'Moon Hunter Keep', 'Pure Lunacy'],
    ['march-of-sacrifices', 'March of Sacrifices', 'Apex Predator'],
    ['frostvault', 'Frostvault', 'Relentless Raider'],
    ['depths-of-malatar', 'Depths of Malatar', 'Depths Defier'],
    ['lair-of-maarselok', 'Lair of Maarselok', 'Nature&#39;s Wrath'],
    ['moongrave-fane', 'Moongrave Fane', 'Defanged the Devourer'],
    ['icereach', 'Icereach', 'Storm Foe'],
    ['unhallowed-grave', 'Unhallowed Grave', 'Bonecaller&#39;s Bane'],
    ['stone-garden', 'Stone Garden', 'True Genius'],
    ['castle-thorn', 'Castle Thorn', 'Bane of Thorns'],
    ['black-drake-villa', 'Black Drake Villa', 'Ardent Bibliophile'],
    ['the-cauldron', 'The Cauldron', 'Subterranean Smasher'],
    ['red-petal-bastion', 'Red Petal Bastion', 'of the Silver Rose'],
    ['dread-cellar', 'Dread Cellar', 'the Dreaded'],
    ['coral-aerie', 'Coral Aerie', 'Coral Caretaker'],
    ['shipwrights-regret', 'Shipwright&#39;s Regret', 'Privateer'],
    ['earthen-root-enclave', 'Earthen Root Enclave', 'Invaders&#39; Bane'],
    ['graven-deep', 'Graven Deep', 'Fist of Tava'],
    ['bal-sunnar', 'Bal Sunnar', 'Temporal Tempest'],
    ['scriveners-hall', 'Scrivener&#39;s Hall', 'Curator&#39;s Champion'],
    ['oathsworn-pit', 'Oathsworn Pit', 'Oathsworn'],
    ['bedlam-veil', 'Bedlam Veil', 'Bedlam&#39;s Disciple'],
    ['exiled-redoubt', 'Exiled Redoubt', 'Revenge Breaker'],
    ['lep-seclusa', 'Lep Seclusa', 'Sic Semper'],
    ['naj-caldeesh', 'Naj-Caldeesh', 'Key to the Stone'],
    ['black-gem-foundry', 'Black Gem Foundry', 'Cut Above the Rest']
  ]) {
    const row = dungeonTable.split(`<th scope="row">${name}</th>`)[1].split('</tr>')[0];
    assert.match(row, new RegExp(`value="${id}:4"`));
    assert.ok(row.includes(achievement));
    assert.doesNotMatch(row, / checked/);
  }
  const progressPath = `${profile}/achievements/progress`;
  const progress = new URLSearchParams({ csrf: token, progress_form: '1' });
  for (const key of ['sunspire:1', 'sunspire:3', 'blackrose-prison:4', 'blackrose-prison:5', 'maelstrom-arena:5', 'vateshran-hollows:4', 'vateshran-hollows:5', 'fang-lair:4', 'scalecaller-peak:4']) progress.append('completed', key);
  assert.equal((await post(progressPath, progress, owner.cookie)).status, 303);
  assert.deepEqual(JSON.parse(db.prepare('SELECT completed FROM character_trial_progress WHERE character_id=?').get(characterId).completed).filter(key => ['blackrose-prison:4', 'vateshran-hollows:4'].includes(key)), ['blackrose-prison:4', 'vateshran-hollows:4']);
  assert.equal((await post(progressPath, { csrf: otherToken, progress_form: '1', completed: 'sunspire:0' }, other.cookie)).status, 404);
  assert.equal((await post(progressPath, { csrf: 'wrong', progress_form: '1' }, owner.cookie)).status, 403);
  assert.equal((await post(progressPath, { csrf: token, progress_form: '1', completed: 'sunspire:99' }, owner.cookie)).status, 400);
  assert.equal((await post(progressPath, { csrf: token, progress_form: '1', completed: 'maelstrom-arena:3' }, owner.cookie)).status, 400);
  assert.equal((await post(progressPath, { csrf: token, progress_form: '1', completed: 'maelstrom-arena:4' }, owner.cookie)).status, 400);
  assert.equal((await post(progressPath, { csrf: token }, owner.cookie)).status, 400);
  const duplicate = new URLSearchParams({ csrf: token, progress_form: '1' });
  duplicate.append('completed', 'sunspire:1'); duplicate.append('completed', 'sunspire:1');
  assert.equal((await post(progressPath, duplicate, owner.cookie)).status, 400);
  const savedProgress = (await get(profile, owner.cookie)).text;
  assert.match(savedProgress, /value="sunspire:1"[^>]* checked/);
  assert.match(savedProgress, /value="sunspire:3"[^>]* checked/);
  assert.match(savedProgress, /value="blackrose-prison:5"[^>]* checked/);
  assert.match(savedProgress, /value="maelstrom-arena:5"[^>]* checked/);
  assert.match(savedProgress, /value="vateshran-hollows:5"[^>]* checked/);
  assert.match(savedProgress, /value="blackrose-prison:4"[^>]* checked/);
  assert.match(savedProgress, /value="vateshran-hollows:4"[^>]* checked/);
  assert.match(savedProgress, /value="fang-lair:4"[^>]* checked/);
  assert.match(savedProgress, /value="scalecaller-peak:4"[^>]* checked/);
  assert.match(ownPage.text, /&lt;My achievement&gt;/);
  assert.match(ownPage.text, /&lt;script&gt;not executable&lt;\/script&gt;/);
  assert.match(ownPage.text, /Manually entered and unverified/);
  assert.doesNotMatch(ownPage.text, /<h2>Crafting<\/h2>|<h2>Collections<\/h2>|&lt;Alchemy&gt;|Collected mount/);
  const craftingPath = `${profile}/showcases/crafting/${db.prepare("SELECT id FROM character_showcases WHERE character_id=? AND kind='crafting'").get(characterId).id}`;
  const collectionPath = `${profile}/showcases/collection/${db.prepare("SELECT id FROM character_showcases WHERE character_id=? AND kind='collection'").get(characterId).id}`;
  assert.equal((await post(`${craftingPath}/edit`, { csrf: otherToken, name: 'Stolen', scope: 'Unknown' }, other.cookie)).status, 404);
  assert.equal((await post(`${craftingPath.replace('/crafting/', '/collection/')}/delete`, { csrf: token }, owner.cookie)).status, 404);
  assert.equal((await post(`${craftingPath}/edit`, { csrf: token, name: 'Updated crafting', scope: 'Unknown', notes: '' }, owner.cookie)).status, 303);
  const achievementPath = ownPage.text.match(/action="([^"]+\/achievements\/[a-f0-9-]+)\/edit"/)[1];
  assert.equal((await post(`${achievementPath}/edit`, { csrf: otherToken, name: 'Stolen', scope: 'Unknown' }, other.cookie)).status, 404);
  assert.equal((await post(`${achievementPath}/delete`, { csrf: 'wrong' }, owner.cookie)).status, 403);
  assert.equal((await post(`${achievementPath}/edit`, { csrf: token, name: 'Revised', scope: 'Character-specific' }, owner.cookie)).status, 303);
  assert.equal((await post(`${profile}/achievements`, { csrf: token, name: 'Bad scope', scope: 'Verified' }, owner.cookie)).status, 400);
  assert.equal((await post(`${profile}/edit`, { ...character, is_public: '1' }, owner.cookie)).status, 303);
  const publicPage = await get(profile);
  assert.equal(publicPage.status, 200);
  const publicProgress = publicPage.text.split('<div class="trial-progress">')[1].split('<p class="muted">Manually entered')[0];
  assert.equal((publicProgress.match(/aria-label="Marked completed">X/g) || []).length, 9);
  const publicDungeonTable = publicProgress.split('<caption>Dungeons</caption>')[1].split('</table>')[0];
  assert.equal((publicDungeonTable.match(/aria-label="Marked completed">X/g) || []).length, 2);
  assert.doesNotMatch(publicProgress, /type="checkbox"|Save achievement progress/);
  assert.match(publicProgress, /Not marked completed/);
  assert.match(publicProgress, /Not applicable/);
  assert.equal((await post(progressPath, { csrf: otherToken, progress_form: '1', completed: 'sunspire:0' }, other.cookie)).status, 404);
  assert.equal((await post(progressPath, { csrf: token, progress_form: '1' }, owner.cookie)).status, 303);
  assert.doesNotMatch((await get(profile)).text, /aria-label="Marked completed">X/);
  assert.deepEqual(JSON.parse(db.prepare('SELECT completed FROM character_trial_progress WHERE character_id=?').get(characterId).completed), []);
  assert.match(publicPage.text, /Revised/);
  assert.match(publicPage.text, /Character-specific/);
  assert.match(publicPage.text, /Discord: &lt;discord-name&gt;/);
  assert.doesNotMatch(publicPage.text, /Updated crafting|Collected mount/);
  assert.equal(db.prepare('SELECT count(*) AS n FROM character_showcases WHERE character_id=?').get(characterId).n, 2);
  assert.doesNotMatch(publicPage.text, /Edit crafting entry/);
  assert.equal((await post(`${collectionPath}/delete`, { csrf: token }, owner.cookie)).status, 303);
  assert.doesNotMatch((await get(profile)).text, /Collected mount/);
  assert.doesNotMatch(publicPage.text, /Edit achievement/);
  assert.equal((await post('/account', { csrf: token, discord: '' }, owner.cookie)).status, 303);
  assert.doesNotMatch((await get(profile)).text, /discord-name/);
  assert.equal((await post(`${achievementPath}/delete`, { csrf: otherToken }, other.cookie)).status, 404);
  assert.equal((await post(`${achievementPath}/delete`, { csrf: token }, owner.cookie)).status, 303);
  assert.doesNotMatch((await get(profile)).text, /Revised/);
  assert.equal((await post(`${profile}/edit`, character, owner.cookie)).status, 303);
  assert.equal((await get(profile)).status, 404);
  assert.equal((await post(`${profile}/equipment`, { csrf: token, slot: 'Head', name: 'Helm', set_name: 'Alpha' }, owner.cookie)).status, 303);
  assert.equal((await post(`${profile}/equipment`, { csrf: token, slot: 'Front main hand', name: 'Staff', set_name: 'Alpha', two_handed: '1' }, owner.cookie)).status, 303);
  assert.equal((await post(`${profile}/equipment`, { csrf: token, slot: 'Back main hand', name: 'Sword', set_name: 'Beta' }, owner.cookie)).status, 303);
  assert.equal((await post(`${profile}/equipment`, { csrf: token, slot: 'Front off hand', name: 'Shield' }, owner.cookie)).status, 400);
  assert.equal((await post(`${profile}/equipment`, { csrf: token, slot: 'Head', name: '', set_name: 'Alpha' }, owner.cookie)).status, 400);
  const gearPage = (await get(profile, owner.cookie)).text;
  assert.match(gearPage, /Helm/);
  assert.match(gearPage, /<h3>Front bar<\/h3><p>Alpha <b>3<\/b><\/p>/);
  assert.match(gearPage, /<h3>Back bar<\/h3><p>Alpha <b>1<\/b><\/p><p>Beta <b>1<\/b><\/p>/);
  assert.equal((await post(`${profile}/equipment/delete`, { csrf: token, slot: 'Front main hand' }, owner.cookie)).status, 303);
  assert.equal((await post(`${profile}/equipment`, { csrf: token, slot: 'Front off hand', name: 'Shield' }, owner.cookie)).status, 303);
  const otherCharacter = { ...character, csrf: otherToken, name: 'Other hero', account_name: '@other', is_public: '1' };
  const otherProfile = (await post('/characters/new', otherCharacter, other.cookie)).location;
  const otherId = otherProfile.split('/').pop();
  const comparisonPath = `/compare?character=${otherId}&own=${characterId}`;
  assert.equal((await get(comparisonPath)).status, 401);
  assert.equal((await get(comparisonPath, other.cookie)).status, 404);
  assert.match((await get(otherProfile, owner.cookie)).text, /Compare with my character/);
  assert.match((await get(otherProfile, owner.cookie)).text, /Send player a message/);
  assert.match((await get(otherProfile)).text, /Send player a message/);
  assert.equal((await get(`/messages/compose?character=${otherId}`)).status, 401);
  assert.equal((await get(`/messages/compose?character=${otherId}`, other.cookie)).status, 404);
  assert.equal((await post('/messages/send', { csrf: otherToken, character_id: otherId, body: 'Self message' }, other.cookie)).status, 400);
  assert.match((await get(`/messages/compose?character=${otherId}`, owner.cookie)).text, /Message the owner of Other hero/);
  assert.equal((await post('/messages/send', { csrf: token, character_id: otherId, body: 'Hello from the profile' }, owner.cookie)).status, 200);
  const inbox = (await get('/messages', other.cookie)).text;
  assert.match(inbox, /Hello from the profile/);
  const received = inbox.match(/action="(\/messages\/[a-f0-9-]+)\/block"/)[1];
  assert.equal((await post(`${received}/block`, { csrf: otherToken }, other.cookie)).status, 303);
  assert.equal((await post('/messages/send', { csrf: token, character_id: otherId, body: 'Blocked' }, owner.cookie)).status, 400);
  assert.doesNotMatch((await get(otherProfile, other.cookie)).text, /Compare with my character/);
  assert.doesNotMatch((await get(otherProfile, other.cookie)).text, /Send player a message/);
  assert.match((await get(`/compare?character=${otherId}`, owner.cookie)).text, /Your character/);
  assert.equal((await get(`/compare?character=${otherId}&own=${otherId}`, owner.cookie)).status, 404);
  const ownComparison = await get(comparisonPath, owner.cookie);
  assert.equal(ownComparison.status, 200);
  assert.match(ownComparison.text, /Alpha: 1/);
  assert.match(ownComparison.text, /Other hero/);
  assert.match(ownComparison.text, /No set effects or buffs are calculated/);
  assert.equal((await post(`${otherProfile}/edit`, { ...otherCharacter, is_public: '0' }, other.cookie)).status, 303);
  assert.equal((await get(comparisonPath, owner.cookie)).status, 404);
  assert.equal((await get(`/messages/compose?character=${otherId}`, owner.cookie)).status, 404);
  assert.equal((await post('/messages/send', { csrf: token, character_id: otherId, body: 'Private now' }, owner.cookie)).status, 400);
}

async function exerciseRecruitment(request, db) {
  async function get(url, cookie = '') {
    const r = await request(url, { headers: { cookie } });
    return { status: r.status, text: await r.text() };
  }
  async function post(url, data, cookie = '') {
    const r = await request(url, { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data), redirect: 'manual' });
    return { status: r.status, location: r.headers.get('location'), cookie: r.headers.get('set-cookie')?.split(';')[0] };
  }
  const accounts = [];
  for (const username of ['recruiter', 'applicant', 'outsider']) {
    const account = await post('/register', { username, password: 'a secure password' });
    const page = await get('/dashboard', account.cookie);
    accounts.push({ cookie: account.cookie, csrf: page.text.match(/name="csrf" value="([^"]+)"/)[1] });
  }
  const [owner, applicant, outsider] = accounts;
  const guildData = { csrf: owner.csrf, name: 'Recruiting guild', platform: 'PC/Mac', region: 'North America', alliance: 'Aldmeri Dominion', activity: 'Active', recruitment: 'Open', language: 'English', is_public: '1', house_name: '<House>', house_visit: 'Visit <owner>\nAsk first' };
  const guild = await post('/guilds/new', guildData, owner.cookie);
  assert.equal(guild.status, 303);
  const guildId = guild.location.split('/').pop();
  assert.equal((await get('/guild-bookmarks')).status, 401);
  assert.match((await get(guild.location, applicant.cookie)).text, /Bookmark guild/);
  assert.equal((await post(`/guild-bookmarks/${guildId}/add`, { csrf: 'wrong' }, applicant.cookie)).status, 403);
  assert.equal((await post(`/guild-bookmarks/${guildId}/add`, { csrf: owner.csrf }, owner.cookie)).status, 400);
  assert.equal((await post(`/guild-bookmarks/${guildId}/add`, { csrf: applicant.csrf }, applicant.cookie)).status, 303);
  assert.equal((await post(`/guild-bookmarks/${guildId}/add`, { csrf: applicant.csrf }, applicant.cookie)).status, 303);
  const ownerId = db.prepare('SELECT id FROM users WHERE username=?').get('recruiter').id;
  const applicantId = db.prepare('SELECT id FROM users WHERE username=?').get('applicant').id;
  const temporaryGuilds = [];
  for (let i = 0; i < 100; i++) {
    const id = crypto.randomUUID();
    temporaryGuilds.push(id);
    db.prepare('INSERT INTO guilds (id, owner_id, name, platform, region, alliance, updated) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, ownerId, `Bookmark limit ${id}`, 'PC/Mac', 'North America', 'Aldmeri Dominion', new Date().toISOString());
    if (i < 99) db.prepare('INSERT INTO guild_bookmarks (user_id, guild_id, created) VALUES (?, ?, ?)').run(applicantId, id, new Date().toISOString());
  }
  assert.equal((await post(`/guild-bookmarks/${temporaryGuilds[99]}/add`, { csrf: applicant.csrf }, applicant.cookie)).status, 400);
  assert.equal((await post(`/guild-bookmarks/${guildId}/add`, { csrf: applicant.csrf }, applicant.cookie)).status, 303);
  for (const id of temporaryGuilds) {
    db.prepare('DELETE FROM guild_bookmarks WHERE user_id=? AND guild_id=?').run(applicantId, id);
    db.prepare('DELETE FROM guilds WHERE id=?').run(id);
  }
  assert.match((await get('/guild-bookmarks', applicant.cookie)).text, /Recruiting guild/);
  assert.doesNotMatch((await get('/guild-bookmarks', outsider.cookie)).text, /Recruiting guild/);
  assert.match((await get(guild.location, applicant.cookie)).text, /Remove bookmark/);
  const housePage = await get(guild.location);
  assert.match(housePage.text, /Guild house/);
  assert.match(housePage.text, /&lt;House&gt;/);
  assert.match(housePage.text, /Visit &lt;owner&gt;\nAsk first/);
  assert.match(housePage.text, /not verified/);
  assert.equal((await post(`${guild.location}/edit`, { ...guildData, csrf: outsider.csrf, house_name: 'Stolen' }, outsider.cookie)).status, 404);
  assert.equal((await post(`${guild.location}/edit`, { ...guildData, house_visit: 'x'.repeat(2001) }, owner.cookie)).status, 400);
  assert.equal((await post(`${guild.location}/edit`, { ...guildData, house_name: 'Updated house' }, owner.cookie)).status, 303);
  assert.match((await get(guild.location)).text, /Updated house/);
  assert.match((await get(guild.location, applicant.cookie)).text, /Message guild owner/);
  assert.doesNotMatch((await get(guild.location, owner.cookie)).text, /Message guild owner/);
  assert.equal((await get(`/messages/compose?guild=${guildId}`, owner.cookie)).status, 404);
  assert.match((await get(`/messages/compose?guild=${guildId}`, applicant.cookie)).text, /Message the owner of Recruiting guild/);
  assert.equal((await post('/messages/send', { csrf: applicant.csrf, guild_id: guildId, body: 'Hello guild owner' }, applicant.cookie)).status, 200);
  assert.match((await get('/messages', owner.cookie)).text, /Hello guild owner/);
  assert.equal((await post('/messages/send', { csrf: applicant.csrf, guild_id: guildId, character_id: guildId, body: 'Invalid' }, applicant.cookie)).status, 400);
  assert.equal((await get('/applications')).status, 404);
  const data = { csrf: applicant.csrf, guild_id: guildId, message: '<Private application>' };
  assert.equal((await post('/applications', { ...data, csrf: 'bad' }, applicant.cookie)).status, 403);
  assert.equal((await post('/applications', { ...data, csrf: owner.csrf }, owner.cookie)).status, 400);
  assert.equal((await post('/applications', data, applicant.cookie)).status, 303);
  assert.equal((await post('/applications', data, applicant.cookie)).status, 400);
  const mine = await get('/applications', applicant.cookie);
  assert.match(mine.text, /&lt;Private application&gt;/);
  const applicationId = mine.text.match(/\/applications\/([a-f0-9-]+)\/withdraw/)[1];
  assert.doesNotMatch((await get('/applications', outsider.cookie)).text, /Private application/);
  assert.doesNotMatch((await get('/recruitment', outsider.cookie)).text, /Private application/);
  assert.match((await get('/recruitment', owner.cookie)).text, /&lt;Private application&gt;/);
  assert.equal((await post(`/applications/${applicationId}/decision`, { csrf: outsider.csrf, decision: 'Accepted' }, outsider.cookie)).status, 404);
  assert.equal((await post(`/applications/${applicationId}/withdraw`, { csrf: outsider.csrf }, outsider.cookie)).status, 404);
  assert.equal((await post(`/applications/${applicationId}/withdraw`, { csrf: applicant.csrf }, applicant.cookie)).status, 303);
  assert.match((await get('/recruitment', owner.cookie)).text, /Withdrawn/);
  assert.equal((await post('/applications', { ...data, message: 'Reapplied' }, applicant.cookie)).status, 303);
  assert.equal((await post(`/applications/${applicationId}/decision`, { csrf: owner.csrf, decision: 'Accepted' }, owner.cookie)).status, 303);
  assert.match((await get('/applications', applicant.cookie)).text, /Accepted/);
  assert.equal((await post(`/applications/${applicationId}/withdraw`, { csrf: applicant.csrf }, applicant.cookie)).status, 404);
  const startsAt = new Date(Date.now() + 86400000 * 10).toISOString().slice(0, 16);
  const eventData = { csrf: owner.csrf, guild_id: guildId, name: 'Private roster test', starts_at: startsAt, capacity: '1' };
  assert.equal((await post('/events/new', { ...eventData, starts_at: '2025-02-31T12:00' }, owner.cookie)).status, 400);
  assert.equal((await post('/events/new', { ...eventData, csrf: outsider.csrf }, outsider.cookie)).status, 404);
  const event = await post('/events/new', eventData, owner.cookie);
  assert.equal(event.status, 303);
  assert.equal((await post(`${event.location}/register`, { csrf: applicant.csrf, role: 'Tank' }, applicant.cookie)).status, 303);
  assert.equal((await post(`${event.location}/register`, { csrf: outsider.csrf, role: 'Healer' }, outsider.cookie)).status, 303);
  assert.match((await get('/events/mine', outsider.cookie)).text, /Waitlisted · position 1/);
  assert.doesNotMatch((await get(event.location)).text, /applicant · Tank/);
  assert.match((await get(event.location, owner.cookie)).text, /applicant · Tank · Registered/);
  assert.equal((await post(`${event.location}/register`, { csrf: outsider.csrf, role: 'Flexible' }, outsider.cookie)).status, 303);
  assert.match((await get('/events/mine', outsider.cookie)).text, /Waitlisted · position 1/);
  assert.equal((await post(`${event.location}/edit`, { ...eventData, csrf: outsider.csrf, capacity: '2' }, outsider.cookie)).status, 404);
  assert.equal((await post(`${event.location}/edit`, { ...eventData, capacity: '2' }, owner.cookie)).status, 303);
  assert.match((await get('/events/mine', outsider.cookie)).text, /Registered/);
  assert.equal((await post(`${event.location}/edit`, eventData, owner.cookie)).status, 303);
  assert.match((await get('/events/mine', outsider.cookie)).text, /Waitlisted · position 1/);
  assert.equal((await post(`${event.location}/cancel`, { csrf: applicant.csrf }, applicant.cookie)).status, 303);
  assert.match((await get('/events/mine', outsider.cookie)).text, /Registered/);
  assert.equal((await post(`${event.location}/delete`, { csrf: outsider.csrf, confirm: '1' }, outsider.cookie)).status, 404);
  assert.equal((await post(`${guild.location}/edit`, { ...guildData, is_public: '0' }, owner.cookie)).status, 303);
  assert.equal((await get(guild.location)).status, 404);
  assert.equal((await get(guild.location, outsider.cookie)).status, 404);
  assert.match((await get(guild.location, owner.cookie)).text, /&lt;House&gt;/);
  const savedPrivate = (await get('/guild-bookmarks', applicant.cookie)).text;
  assert.match(savedPrivate, /Unavailable guild/);
  assert.doesNotMatch(savedPrivate, /Recruiting guild|&lt;House&gt;/);
  assert.equal((await post(`/guild-bookmarks/${guildId}/add`, { csrf: outsider.csrf }, outsider.cookie)).status, 400);
  assert.equal((await post(`/guild-bookmarks/${guildId}/remove`, { csrf: outsider.csrf }, outsider.cookie)).status, 303);
  assert.match((await get('/guild-bookmarks', applicant.cookie)).text, /Unavailable guild/);
  assert.equal((await post(`/guild-bookmarks/${guildId}/remove`, { csrf: applicant.csrf }, applicant.cookie)).status, 303);
  assert.doesNotMatch((await get('/guild-bookmarks', applicant.cookie)).text, /Unavailable guild/);
  assert.equal((await get(`/messages/compose?guild=${guildId}`, applicant.cookie)).status, 404);
  assert.equal((await post('/messages/send', { csrf: applicant.csrf, guild_id: guildId, body: 'Private guild' }, applicant.cookie)).status, 400);
  assert.equal((await post('/report', { csrf: applicant.csrf, target: guild.location, reason: 'Private guild' }, applicant.cookie)).status, 404);
  assert.equal((await get(event.location, outsider.cookie)).status, 404);
  assert.equal((await post(`${event.location}/register`, { csrf: applicant.csrf, role: 'Tank' }, applicant.cookie)).status, 404);
  assert.equal((await post(`${event.location}/cancel`, { csrf: outsider.csrf }, outsider.cookie)).status, 303);
  assert.equal((await post(`${event.location}/delete`, { csrf: owner.csrf, confirm: '1' }, owner.cookie)).status, 303);
  const groupData = { csrf: owner.csrf, title: '<Trial group>', platform: 'PC/Mac', region: 'North America', starts_at: startsAt, capacity: '1' };
  assert.equal((await post('/groups/new', { ...groupData, capacity: '0' }, owner.cookie)).status, 400);
  const group = await post('/groups/new', groupData, owner.cookie);
  assert.equal(group.status, 303);
  assert.match((await get('/groups')).text, /12 hours after the scheduled start/);
  assert.match((await get('/groups/new', owner.cookie)).text, /12 hours after the scheduled start/);
  const groupId = group.location.split('/').pop();
  assert.match((await get('/groups?platform=PC%2FMac&region=North+America')).text, /&lt;Trial group&gt;/);
  assert.doesNotMatch((await get('/groups?region=Europe')).text, /Trial group/);
  assert.equal((await post(`${group.location}/register`, { csrf: applicant.csrf, role: 'Tank' }, applicant.cookie)).status, 303);
  assert.equal((await post(`${group.location}/register`, { csrf: outsider.csrf, role: 'Healer' }, outsider.cookie)).status, 303);
  const applicantSequence = db.prepare('SELECT sequence FROM group_registrations WHERE group_id=? AND user_id=?').get(groupId, applicantId).sequence;
  assert.match((await get(group.location, applicant.cookie)).text, /Message group leader/);
  assert.doesNotMatch((await get(group.location)).text, /Message group leader/);
  assert.doesNotMatch((await get(group.location, owner.cookie)).text, /Message group leader/);
  assert.match((await get(group.location, owner.cookie)).text, /Message applicant/);
  assert.doesNotMatch((await get(group.location, outsider.cookie)).text, /Message applicant/);
  const leaderCompose = await get(`/messages/compose?group=${groupId}`, applicant.cookie);
  assert.match(leaderCompose.text, /Message recruiter about &lt;Trial group&gt;/);
  assert.match(leaderCompose.text, /name="recipient" value="recruiter"/);
  assert.equal((await post('/messages/send', { csrf: applicant.csrf, recipient: 'recruiter', body: 'Question for group leader' }, applicant.cookie)).status, 303);
  assert.match((await get('/messages', owner.cookie)).text, /Question for group leader/);
  const candidateCompose = await get(`/messages/compose?group=${groupId}&candidate=${applicantSequence}`, owner.cookie);
  assert.match(candidateCompose.text, /name="recipient" value="applicant"/);
  assert.equal((await post('/messages/send', { csrf: owner.csrf, recipient: 'applicant', body: 'Hello group candidate' }, owner.cookie)).status, 303);
  assert.match((await get('/messages', applicant.cookie)).text, /Hello group candidate/);
  assert.equal((await get(`/messages/compose?group=${groupId}&candidate=${applicantSequence}`, outsider.cookie)).status, 404);
  assert.equal((await get(`/messages/compose?group=${groupId}&candidate=0`, owner.cookie)).status, 404);
  assert.equal((await get(`/messages/compose?group=${groupId}`, owner.cookie)).status, 404);
  assert.match((await get('/groups/mine', outsider.cookie)).text, /Waitlisted · position 1/);
  assert.doesNotMatch((await get(group.location)).text, /applicant · Tank/);
  assert.match((await get(group.location, owner.cookie)).text, /applicant · Tank · Registered/);
  assert.equal((await post(`${group.location}/status`, { csrf: outsider.csrf, open: '0' }, outsider.cookie)).status, 404);
  assert.equal((await post(`${group.location}/status`, { csrf: owner.csrf, open: '0' }, owner.cookie)).status, 303);
  assert.doesNotMatch((await get('/groups')).text, /Trial group/);
  assert.equal((await post(`${group.location}/register`, { csrf: outsider.csrf, role: 'Healer' }, outsider.cookie)).status, 404);
  assert.equal((await post(`${group.location}/cancel`, { csrf: applicant.csrf }, applicant.cookie)).status, 303);
  assert.equal((await get(`/messages/compose?group=${groupId}&candidate=${applicantSequence}`, owner.cookie)).status, 404);
  assert.match((await get('/groups/mine', outsider.cookie)).text, /Registered/);
  assert.equal((await post(`${group.location}/status`, { csrf: owner.csrf, open: '1' }, owner.cookie)).status, 303);
  assert.equal((await post(`${group.location}/delete`, { csrf: outsider.csrf, confirm: '1' }, outsider.cookie)).status, 404);
  assert.equal((await post(`${group.location}/delete`, { csrf: owner.csrf, confirm: '1' }, owner.cookie)).status, 303);
  assert.equal((await get(group.location)).status, 404);
  const expiredId = crypto.randomUUID(), retainedId = crypto.randomUUID();
  const insertGroup = db.prepare('INSERT INTO groups (id,owner_id,title,platform,region,starts_at,capacity,created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  insertGroup.run(expiredId, ownerId, 'Expired group', 'PC/Mac', 'North America', new Date(Date.now() - 12 * 3600000 - 1000).toISOString(), 4, new Date().toISOString());
  insertGroup.run(retainedId, ownerId, 'Recent group', 'PC/Mac', 'North America', new Date(Date.now() - 12 * 3600000 + 60000).toISOString(), 4, new Date().toISOString());
  db.prepare('INSERT INTO group_registrations (group_id,user_id,role,created) VALUES (?, ?, ?, ?)').run(expiredId, applicantId, 'Tank', new Date().toISOString());
  assert.equal((await get(`/groups/${expiredId}`, owner.cookie)).status, 404);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM group_registrations WHERE group_id=?').get(expiredId).count, 0);
  assert.equal((await get(`/groups/${retainedId}`, owner.cookie)).status, 200);
  assert.match((await get('/groups/mine', owner.cookie)).text, /Recent group/);
  assert.equal((await post(`${guild.location}/edit`, { ...guildData, recruitment: 'Closed' }, owner.cookie)).status, 303);
  assert.equal((await post('/applications', { ...data, csrf: outsider.csrf }, outsider.cookie)).status, 400);
  assert.equal((await post('/account/delete', { csrf: 'bad', confirmation: 'DELETE' }, applicant.cookie)).status, 403);
  assert.equal((await post('/account/delete', { csrf: applicant.csrf, confirmation: 'delete' }, applicant.cookie)).status, 400);
  assert.equal((await post('/account/delete', { csrf: applicant.csrf, confirmation: 'DELETE' }, applicant.cookie)).status, 303);
  assert.equal((await get('/dashboard', applicant.cookie)).status, 404);
  assert.doesNotMatch((await get('/recruitment', owner.cookie)).text, /Reapplied/);
  assert.equal((await post('/account/delete', { csrf: owner.csrf, confirmation: 'DELETE' }, owner.cookie)).status, 303);
  assert.equal((await get(guild.location)).status, 404);
  assert.equal((await get('/dashboard', outsider.cookie)).status, 200);
}

async function exerciseMessages(request) {
  async function get(url, cookie = '') {
    const r = await request(url, { headers: { cookie } });
    return { status: r.status, text: await r.text() };
  }
  async function post(url, data, cookie = '') {
    const r = await request(url, { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data), redirect: 'manual' });
    return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] };
  }
  const signedOut = await get('/');
  assert.doesNotMatch(signedOut.text, /href="\/messages"/);
  assert.equal((await get('/messages')).status, 401);
  const sender = await post('/register', { username: 'mail_sender', password: 'a secure password' });
  const recipient = await post('/register', { username: 'mail_recipient', password: 'a secure password' });
  const stranger = await post('/register', { username: 'mail_stranger', password: 'a secure password' });
  const token = async user => (await get('/dashboard', user.cookie)).text.match(/name="csrf" value="([^"]+)"/)[1];
  const a = await token(sender), b = await token(recipient), c = await token(stranger);
  assert.match((await get('/', recipient.cookie)).text, /0 unread messages/);
  assert.equal((await post('/messages/send', { csrf: 'bad', recipient: 'mail_recipient', body: 'ignored' }, sender.cookie)).status, 403);
  assert.equal((await post('/messages/send', { csrf: a, recipient: 'mail_recipient', body: 'x'.repeat(2001) }, sender.cookie)).status, 400);
  assert.equal((await post('/messages/send', { csrf: a, recipient: 'mail_recipient', body: '<script>hello</script>' }, sender.cookie)).status, 303);
  assert.match((await get('/', recipient.cookie)).text, /1 unread messages/);
  assert.match((await get('/', stranger.cookie)).text, /0 unread messages/);
  const inbox = (await get('/messages', recipient.cookie)).text;
  assert.match(inbox, /&lt;script&gt;hello&lt;\/script&gt;/);
  assert.doesNotMatch((await get('/messages', stranger.cookie)).text, /hello/);
  const message = inbox.match(/action="(\/messages\/[a-f0-9-]+)\/read"/)[1];
  assert.equal((await post(`${message}/read`, { csrf: c }, stranger.cookie)).status, 404);
  assert.equal((await post(`${message}/delete`, { csrf: c }, stranger.cookie)).status, 404);
  assert.equal((await post(`${message}/block`, { csrf: c }, stranger.cookie)).status, 404);
  assert.equal((await post(`${message}/read`, { csrf: b }, recipient.cookie)).status, 303);
  assert.match((await get('/', recipient.cookie)).text, /0 unread messages/);
  assert.equal((await post(`${message}/block`, { csrf: b }, recipient.cookie)).status, 303);
  assert.equal((await post('/messages/send', { csrf: a, recipient: 'mail_recipient', body: 'blocked' }, sender.cookie)).status, 400);
  const blockedId = (await get('/messages', recipient.cookie)).text.match(/name="user_id" value="([^"]+)"/)[1];
  assert.equal((await post('/messages/unblock', { csrf: b, user_id: blockedId }, recipient.cookie)).status, 303);
  assert.equal((await post(`${message}/delete`, { csrf: b }, recipient.cookie)).status, 303);
  assert.doesNotMatch((await get('/messages', recipient.cookie)).text, /hello/);
  assert.equal((await get('/messages?page=invalid', recipient.cookie)).status, 400);
  assert.equal((await post('/messages/send', { csrf: b, recipient: 'mail_sender', body: 'reply' }, recipient.cookie)).status, 303);
  assert.match((await get('/messages', sender.cookie)).text, /reply/);
  for (let i = 0; i < 18; i++) assert.equal((await post('/messages/send', { csrf: a, recipient: 'mail_recipient', body: `message ${i}` }, sender.cookie)).status, 303);
  assert.equal((await post('/messages/send', { csrf: a, recipient: 'mail_recipient', body: 'over limit' }, sender.cookie)).status, 429);
  assert.equal((await post('/account/delete', { csrf: a, confirmation: 'DELETE' }, sender.cookie)).status, 303);
  assert.doesNotMatch((await get('/messages', recipient.cookie)).text, /mail_sender|message 0|hello/);
  assert.match((await get('/', recipient.cookie)).text, /0 unread messages/);
}

async function exerciseReporting(request, db, region) {
  async function get(url, cookie = '') {
    const r = await request(url, { headers: { cookie } });
    return { status: r.status, text: await r.text() };
  }
  async function post(url, data, cookie = '') {
    const r = await request(url, { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data), redirect: 'manual' });
    return { status: r.status, text: await r.text(), location: r.headers.get('location'), cookie: r.headers.get('set-cookie')?.split(';')[0] };
  }
  async function register(username) {
    const user = await post('/register', { username, password: 'a secure password' });
    assert.equal(user.status, 303);
    user.csrf = (await get('/dashboard', user.cookie)).text.match(/name="csrf" value="([^"]+)"/)[1];
    return user;
  }
  const sender = await register('report_sender'), recipient = await register('report_recipient'), moderator = await register('report_moderator');
  assert.equal((await post('/messages/send', { csrf: sender.csrf, recipient: 'report_recipient', body: '<bad message>' }, sender.cookie)).status, 303);
  const inbox = (await get('/messages', recipient.cookie)).text;
  assert.match(inbox, /No moderators are currently assigned/);
  const message = inbox.match(/action="(\/messages\/[a-f0-9-]+)\/report"/)[1];
  assert.equal((await get('/moderation', sender.cookie)).status, 404);
  assert.equal((await post(`${message}/report`, { csrf: sender.csrf, reason: 'not mine' }, sender.cookie)).status, 404);
  assert.equal((await post(`${message}/report`, { csrf: 'invalid', reason: 'reason' }, recipient.cookie)).status, 403);
  const submitted = await post(`${message}/report`, { csrf: recipient.csrf, reason: '<abuse>' }, recipient.cookie);
  assert.equal(submitted.status, 200);
  assert.match(submitted.text, /Report submitted/);
  assert.equal((await post(`${message}/report`, { csrf: recipient.csrf, reason: 'again' }, recipient.cookie)).status, 404);
  assert.equal((await post(`${message}/delete`, { csrf: recipient.csrf }, recipient.cookie)).status, 303);
  db.prepare("INSERT INTO staff_access (user_id, rank, review_reports, updated_at) SELECT id, 'moderator', 1, ? FROM users WHERE username=?").run(new Date().toISOString(), 'report_moderator');
  const queue = await get('/moderation', moderator.cookie);
  assert.equal(queue.status, 200);
  assert.match(queue.text, /&lt;bad message&gt;/);
  assert.match(queue.text, /&lt;abuse&gt;/);
  const action = queue.text.match(/action="(\/moderation\/[a-f0-9-]+)"/)[1];
  assert.equal((await post(action, { csrf: recipient.csrf, status: 'Reviewed' }, recipient.cookie)).status, 404);
  assert.equal((await post(action, { csrf: 'bad', status: 'Reviewed' }, moderator.cookie)).status, 403);
  db.prepare("INSERT INTO staff_access (user_id, rank, review_reports, updated_at) SELECT id, 'moderator', 1, ? FROM users WHERE username=?").run(new Date().toISOString(), 'report_sender');
  assert.doesNotMatch((await get('/moderation', sender.cookie)).text, /&lt;bad message&gt;/);
  assert.equal((await post(action, { csrf: sender.csrf, status: 'Reviewed' }, sender.cookie)).status, 404);
  assert.equal((await post(action, { csrf: moderator.csrf, status: 'Reviewed' }, moderator.cookie)).status, 303);
  assert.doesNotMatch((await get('/moderation', moderator.cookie)).text, /&lt;bad message&gt;/);
  assert.equal(db.prepare('SELECT status FROM message_reports').get().status, 'Reviewed');
  const character = await post('/characters/new', { csrf: sender.csrf, name: '<Reported hero>', account_name: '@report', platform: 'PC/Mac', region, alliance: 'Aldmeri Dominion', class: 'Arcanist', race: 'Khajiit', is_public: '1' }, sender.cookie);
  const guild = await post('/guilds/new', { csrf: sender.csrf, name: 'Reported guild', description: '<guild text>', platform: 'PC/Mac', region: 'North America', alliance: 'Aldmeri Dominion', activity: 'Active', recruitment: 'Open', language: 'English', is_public: '1' }, sender.cookie);
  const startsAt = new Date(Date.now() + 86400000).toISOString().slice(0, 16);
  const group = await post('/groups/new', { csrf: sender.csrf, title: 'Reported group', description: '<group text>', platform: 'PC/Mac', region: 'North America', starts_at: startsAt, capacity: '4' }, sender.cookie);
  for (const target of [character, guild, group]) assert.equal(target.status, 303);
  assert.equal((await get('/report')).status, 401);
  assert.equal((await post('/report', { csrf: 'bad', target: guild.location, reason: 'unsafe' }, recipient.cookie)).status, 403);
  assert.equal((await post('/report', { csrf: recipient.csrf, target: `https://example.invalid${guild.location}`, reason: 'unsafe' }, recipient.cookie)).status, 400);
  assert.equal((await post('/report', { csrf: sender.csrf, target: guild.location, reason: 'own listing' }, sender.cookie)).status, 404);
  for (const target of [character, guild, group]) assert.equal((await post('/report', { csrf: recipient.csrf, target: target.location, reason: '<reason>' }, recipient.cookie)).status, 200);
  assert.equal((await post('/report', { csrf: recipient.csrf, target: guild.location, reason: 'duplicate' }, recipient.cookie)).status, 404);
  const contentQueue = await get('/moderation', moderator.cookie);
  assert.match(contentQueue.text, /&lt;Reported hero&gt;/);
  assert.match(contentQueue.text, /&lt;guild text&gt;/);
  assert.match(contentQueue.text, /&lt;group text&gt;/);
  assert.match(contentQueue.text, /&lt;reason&gt;/);
  const contentAction = contentQueue.text.match(/action="(\/moderation\/content\/[a-f0-9-]+)"/)[1];
  assert.equal((await post(contentAction, { csrf: recipient.csrf, status: 'Reviewed' }, recipient.cookie)).status, 404);
  assert.equal((await post(contentAction, { csrf: moderator.csrf, status: 'Reviewed' }, moderator.cookie)).status, 303);
  assert.equal((await post('/account/delete', { csrf: sender.csrf, confirmation: 'DELETE' }, sender.cookie)).status, 303);
  assert.equal(db.prepare('SELECT count(*) AS n FROM message_reports').get().n, 0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM content_reports').get().n, 0);
  db.prepare('DELETE FROM staff_access').run();
  assert.equal((await get('/moderation', moderator.cookie)).status, 404);
}

async function exerciseCommunities(request, db) {
  async function get(url, cookie = '') {
    const r = await request(url, { headers: { cookie } });
    return { status: r.status, text: await r.text() };
  }
  async function post(url, data, cookie = '') {
    const r = await request(url, { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data), redirect: 'manual' });
    return { status: r.status, location: r.headers.get('location'), cookie: r.headers.get('set-cookie')?.split(';')[0] };
  }
  async function register(username) {
    const account = await post('/register', { username, password: 'a secure password' });
    assert.equal(account.status, 303);
    account.csrf = (await get('/dashboard', account.cookie)).text.match(/name="csrf" value="([^"]+)"/)[1];
    return account;
  }
  const owner = await register('discord_owner'), reporter = await register('discord_reporter'), reviewer = await register('discord_reviewer');
  db.prepare("INSERT INTO staff_access (user_id, rank, review_reports, updated_at) SELECT id, 'moderator', 1, ? FROM users WHERE username=?").run(new Date().toISOString(), 'discord_reviewer');
  const data = { csrf: owner.csrf, name: '<Community>', description: '<community description>', invite: 'https://discord.gg/example', platform: 'Any', region: 'Europe' };
  for (const invite of ['javascript:alert(1)', 'http://discord.gg/example', 'https://discord.gg.evil.test/example', 'https://evil.test@discord.gg/example', 'https://discord.com/not-invite/example', 'https://discord.gg/example?x=1']) {
    assert.equal((await post('/communities/new', { ...data, invite }, owner.cookie)).status, 400);
  }
  const created = await post('/communities/new', data, owner.cookie);
  assert.equal(created.status, 303);
  const community = created.location;
  assert.equal((await get(community)).status, 404);
  assert.doesNotMatch((await get('/communities')).text, /&lt;Community&gt;/);
  assert.match((await get('/communities/mine', owner.cookie)).text, /&lt;Community&gt;/);
  assert.equal((await post(`${community}/edit`, { ...data, csrf: reporter.csrf, is_public: '1' }, reporter.cookie)).status, 404);
  assert.equal((await post(`${community}/delete`, { csrf: owner.csrf }, owner.cookie)).status, 400);
  assert.equal((await post(`${community}/edit`, { ...data, is_public: '1', invite: 'https://discord.com/invite/example' }, owner.cookie)).status, 303);
  const publicPage = await get(community);
  assert.match(publicPage.text, /&lt;Community&gt;/);
  assert.match(publicPage.text, /&lt;community description&gt;/);
  assert.match(publicPage.text, /https:\/\/discord\.com\/invite\/example/);
  assert.match((await get('/communities?platform=PC%2FMac&region=Europe')).text, /&lt;Community&gt;/);
  assert.doesNotMatch((await get('/communities?region=North+America')).text, /&lt;Community&gt;/);
  assert.equal((await post('/report', { csrf: reporter.csrf, target: community, reason: 'unsafe invite' }, reporter.cookie)).status, 200);
  const queue = await get('/moderation', reviewer.cookie);
  assert.match(queue.text, /discord: &lt;Community&gt;/);
  assert.match(queue.text, /https:\/\/discord\.com\/invite\/example/);
  assert.equal((await post(`${community}/edit`, data, owner.cookie)).status, 303);
  assert.equal((await get(community, reporter.cookie)).status, 404);
  assert.equal((await post('/report', { csrf: reviewer.csrf, target: community, reason: 'private' }, reviewer.cookie)).status, 404);
  assert.equal((await post(`${community}/delete`, { csrf: owner.csrf, confirm: '1' }, owner.cookie)).status, 303);
  assert.equal((await get(community, owner.cookie)).status, 404);
  assert.match((await get('/moderation', reviewer.cookie)).text, /discord: &lt;Community&gt;/);
}

test('scheduled group cleanup deletes expired groups and registrations in bounded batches', async () => {
  const db = openDatabase(':memory:');
  try {
    db.prepare('INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)').run('owner', 'cleanup-owner', 'hash');
    db.prepare('INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)').run('player', 'cleanup-player', 'hash');
    const insert = db.prepare('INSERT INTO groups (id,owner_id,title,platform,region,starts_at,capacity,created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    const expired = new Date(Date.now() - 12 * 3600000 - 1000).toISOString();
    const retained = new Date(Date.now() - 12 * 3600000 + 60000).toISOString();
    for (let i = 0; i < 101; i++) insert.run(`expired-${i}`, 'owner', 'Expired', 'PC/Mac', 'North America', expired, 4, expired);
    insert.run('retained', 'owner', 'Retained', 'PC/Mac', 'North America', retained, 4, retained);
    db.prepare('INSERT INTO group_registrations (group_id,user_id,role,created) VALUES (?, ?, ?, ?)').run('expired-0', 'player', 'Tank', expired);
    const source = fs.readFileSync(path.join(__dirname, 'group-cleanup', 'index.js'), 'utf8');
    const worker = (await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)).default;
    let queries = 0;
    await worker.scheduled({}, { DB: { prepare(sql) { return { bind(...args) { return { async run() { queries++; return { meta: db.prepare(sql).run(...args) }; } }; } }; } } });
    assert.equal(queries, 2);
    assert.deepEqual(db.prepare('SELECT id FROM groups').all().map(row => row.id), ['retained']);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM group_registrations').get().count, 0);
  } finally { db.close(); }
});

test('trial progress migration preserves existing achievements and cascades with character deletion', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('PRAGMA foreign_keys = ON');
    db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0001_initial.sql'), 'utf8'));
    db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0002_achievements.sql'), 'utf8'));
    db.prepare('INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)').run('owner', 'owner', 'hash');
    db.prepare('INSERT INTO characters (id, owner_id, name, account_name, platform, region, alliance, class, race, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run('character', 'owner', 'Hero', '@owner', 'PC/Mac', 'North America', 'Aldmeri Dominion', 'Arcanist', 'Khajiit', '2026-01-01');
    db.prepare('INSERT INTO achievements (id, character_id, name, scope, updated) VALUES (?, ?, ?, ?, ?)').run('manual', 'character', 'Original entry', 'Unknown', '2026-01-01');
    db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0018_trial_progress.sql'), 'utf8'));
    db.prepare('INSERT INTO character_trial_progress (character_id, completed, updated) VALUES (?, ?, ?)').run('character', '["sunspire:1"]', '2026-01-01');
    assert.equal(db.prepare('SELECT name FROM achievements WHERE id=?').get('manual').name, 'Original entry');
    db.prepare('DELETE FROM characters WHERE id=?').run('character');
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM character_trial_progress').get().count, 0);
  } finally { db.close(); }
});

test('Discord migration preserves existing report history', () => {
  const db = new DatabaseSync(':memory:');
  try {
    for (const file of fs.readdirSync(path.join(__dirname, 'migrations')).filter(name => /^\d+.*\.sql$/.test(name) && name < '0015').sort()) {
      db.exec(fs.readFileSync(path.join(__dirname, 'migrations', file), 'utf8'));
    }
    db.prepare('INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)').run('reporter', 'reporter', 'hash');
    db.prepare('INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)').run('subject', 'subject', 'hash');
    db.prepare("INSERT INTO content_reports (id, reporter_id, subject_id, content_type, content_id, title, snapshot, reason, created) VALUES (?, ?, ?, 'guild', ?, ?, ?, ?, ?)").run('report', 'reporter', 'subject', 'guild', 'Title', 'Snapshot', 'Reason', '2026-01-01');
    db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0015_discord_directory.sql'), 'utf8'));
    assert.deepEqual({ ...db.prepare('SELECT content_type, title, snapshot, status FROM content_reports WHERE id=?').get('report') }, { content_type: 'guild', title: 'Title', snapshot: 'Snapshot', status: 'Pending' });
    db.prepare("INSERT INTO content_reports (id, reporter_id, subject_id, content_type, content_id, title, snapshot, reason, created) VALUES (?, ?, ?, 'discord', ?, ?, ?, ?, ?)").run('new-report', 'reporter', 'subject', 'community', 'Title', 'Invite', 'Reason', '2026-01-01');
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM content_reports').get().count, 2);
  } finally { db.close(); }
});

test('local achievement and recruitment workflows enforce privacy and ownership', async t => {
  const db = openDatabase(':memory:');
  const server = http.createServer(createApp(db));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); db.close(); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const request = (path, options) => fetch(origin + path, options);
  await exerciseAchievements(request, 'NA', db);
  await exerciseRecruitment(request, db);
  await exerciseMessages(request);
  await exerciseReporting(request, db, 'NA');
  await exerciseCommunities(request, db);
});

test('Pages Worker achievement and recruitment workflows enforce privacy and ownership', async t => {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0001_initial.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0002_achievements.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0003_guild_applications.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0004_auth_throttle.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0005_guild_events.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0006_group_finder.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0007_private_messages.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0008_message_reports.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0009_recovery_codes.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0010_staff_permissions.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0011_content_reports.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0012_guild_houses.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0013_character_showcases.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0014_guild_bookmarks.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0015_discord_directory.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0016_content_moderation.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0017_two_factor.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0018_trial_progress.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0019_featured_listings.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0020_achievement_catalog.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0021_staff_ranks.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(__dirname, 'migrations', '0022_bans.sql'), 'utf8'));
  t.after(() => db.close());
  const env = {
    DB: {
      prepare(sql) {
        return {
          async first() { return db.prepare(sql).get() || null; },
          bind(...args) {
            return {
              async first() { return db.prepare(sql).get(...args) || null; },
              async all() { return { results: db.prepare(sql).all(...args) }; },
              async run() { return { meta: db.prepare(sql).run(...args) }; }
            };
          }
        };
      },
      async batch(statements) {
        db.exec('BEGIN');
        try {
          const results = [];
          for (const statement of statements) results.push(await statement.run());
          db.exec('COMMIT');
          return results;
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
      }
    }
  };
  const source = fs.readFileSync(path.join(__dirname, 'dist', '_worker.js'), 'utf8');
  const worker = (await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)).default;
  const request = (url, options) => worker.fetch(new Request(`https://example.test${url}`, options), env);
  assert.equal((await request('/assets/eso/ESO_2025KeyArt.jpg')).status, 404);
  assert.equal((await request('/assets/eso/ESO_Community_Group.png')).status, 404);
  const privacy = await request('/privacy');
  assert.equal(privacy.status, 200);
  assert.match(await privacy.text(), /not end-to-end encrypted/);
  await exerciseAchievements(request, 'North America', db);
  await exerciseRecruitment(request, db);
  await exerciseMessages(request);
  await exerciseReporting(request, db, 'North America');
  await exerciseCommunities(request, db);

  const registration = await request('/register', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ username: 'guildowner', password: 'a secure password' }) });
  const cookie = registration.headers.get('set-cookie').split(';')[0];
  const dashboard = await (await request('/dashboard', { headers: { cookie } })).text();
  const csrf = dashboard.match(/name="csrf" value="([^"]+)"/)[1];
  const guild = { csrf, name: 'Test Guild', platform: 'PC/Mac', region: 'North America', alliance: 'Aldmeri Dominion', activity: 'Active', recruitment: 'Open', language: 'English', is_public: '1' };
  const postGuild = (url, values) => request(url, { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(values) });
  assert.equal((await postGuild('/guilds/new', { ...guild, website: 'javascript:alert(1)' })).status, 400);
  const created = await postGuild('/guilds/new', { ...guild, website: 'https://example.org' });
  assert.equal(created.status, 303);
  const guildPath = created.headers.get('location');
  assert.equal((await postGuild(`${guildPath}/edit`, { ...guild, discord: 'javascript:alert(1)' })).status, 400);
  db.prepare('UPDATE guilds SET website = ? WHERE id = ?').run('javascript:alert(1)', guildPath.split('/').pop());
  const publicGuild = await (await request(guildPath)).text();
  assert.doesNotMatch(publicGuild, /href="javascript:/i);
  const credentials = new URLSearchParams({ username: 'no-such-user', password: 'a secure password' });
  for (let i = 0; i < 20; i++) {
    const r = await request('/login', { method: 'POST', headers: { 'CF-Connecting-IP': '192.0.2.42', 'content-type': 'application/x-www-form-urlencoded' }, body: credentials });
    assert.equal(r.status, 400);
  }
  const blocked = await request('/login', { method: 'POST', headers: { 'CF-Connecting-IP': '192.0.2.42', 'content-type': 'application/x-www-form-urlencoded' }, body: credentials });
  assert.equal(blocked.status, 429);
  const otherIp = await request('/login', { method: 'POST', headers: { 'CF-Connecting-IP': '192.0.2.43', 'content-type': 'application/x-www-form-urlencoded' }, body: credentials });
  assert.equal(otherIp.status, 400);
});
