# Tamriel Community Platform - Ordered Project Breakdown

## Executive summary

This repository contains a beta implementation of a unified ESO community
platform, including a character and build armory and basic guild discovery.
ESO, ZeniMax and Bethesda intellectual property remain third-party; the
platform must not imply official affiliation or verified game data.

## Audit conclusions

1. The original request combined two overlapping products: a character armory
   and a guild/community network.
2. The current beta includes basic guild features, but not the complete
   guild and community platform.
3. The app should use a single account system and separate public entities:
   users, player profiles, characters, guilds, guild memberships, applications,
   recruitment listings, events, groups, and moderation records.
4. ESO has no established public character armory API for arbitrary live
   lookups. Character, achievement and equipment values are therefore
   user-submitted or imported snapshots until a separately licensed integration
   is validated.
5. ESO add-ons can expose client-side information and SavedVariables, but
   real-time web synchronization is not supported by the add-on API. A future
   PC/Mac exporter must remain opt-in and user-reviewed.

## Reference priority

The source hierarchy for future game-data work should be:

1. Official ESO patch notes and official ESO resources for current rules.
2. ESO-Hub and UESP for navigation and cross-referencing of publicly presented
   data.
3. Hyperioxes and AlcastHQ for build presentation concepts and creator
   updates, without copying proprietary text or media.
4. ESO Logs, with explicit consent, for combat-log data rather than a complete
   character or equipment authority.

UESP should be treated as a valuable long-standing secondary reference. Its
pages can be outdated, so its claims must be checked against current official
patch notes before balancing, set, skill or update-sensitive data is published.

## Completed in the working implementation

- SQLite persistence with foreign keys.
- Local account registration and login with salted password hashing.
- Seven-day HTTP-only sessions and CSRF checks.
- Public/private character profiles.
- Owner-authorized profile and build editing and deletion.
- Search by character name or account name, plus platform, region, alliance,
  class and race.
- Character title, level, Champion Points, Mundus Stone, attributes and portrait
  reference fields.
- Equipment across shared armor/jewelry slots and front/back weapon bars.
- Bar-aware set counting and two-handed weapon piece rules.
- Multiple builds, build categories, skills, CP, equipment, consumables,
  rotation and notes.
- Community Guidelines/Code of Conduct at `/guidelines`.
- Automated tests for password handling, privacy, search, persistence,
  equipment rules and policy rendering.
- Documentation of ESO API limitations and unsupported integrations.

## Explicitly not yet implemented

- Guild officer permissions and advanced recruitment workflows (basic guild
  profiles, directory and private owner-reviewed applications exist).
- Player recruitment cards.
- Officer recruitment dashboards and notifications.
- Event officer management, notifications and role-specific limits
  (guild-owned events, registration and capacity waitlists exist).
- Advanced group-finder controls and role-specific limits (public listings,
  role selection and capacity waitlists exist).
- Guild rankings and leaderboards.
- Guild management roles and officer permissions.
- Advanced character/build comparison and achievement/crafting/collection catalogs.
  Basic side-by-side character comparison and unverified manual achievement,
  crafting and collection showcases are available.
- Discussion boards, push notifications and follows (a basic private inbox,
  page-load unread count and private guild bookmarks exist).
- Image uploads, comprehensive moderation enforcement and email recovery
  (single-use recovery codes, optional authenticator-app two-factor, staff ranks, reports and reversible holds on
  reported character, guild and Discord listings exist, but require a staffed
  operational process; holds do not suspend accounts or cover groups).
- Any official or unofficial live ESO synchronization.

## Recommended implementation order

### Phase 1 - Consolidated platform foundation

Create the relational schema and navigation for both products:

- users and privacy settings
- player profiles
- characters and character snapshots
- guilds and officer permissions
- guild focus, platform and region
- recruitment listings and applications
- events and registrations
- group listings and role interests
- bookmarks, follows and notifications
- moderation actions and reports

Add public-origin configuration and production-ready auth, email verification,
password reset, distributed rate limits, upload validation and database backup
procedures before deployment.

### Phase 2 - Tamriel Armory

Complete character search and profile details, add a gear database and item
quality presentation, implement build comparison, and add user-reviewed
import/export snapshots. Achievement, crafting and collection features should
store source and snapshot metadata and never present user submission as proof.

### Phase 3 - Guild discovery

Implement guild registration, public guild profiles, combined filters, looking-
for-guild player cards, featured and recently active listings, and shareable
URLs.

### Phase 4 - Recruitment

Implement application states, guild pipeline permissions, bookmarks,
withdrawals, notifications, and the applicant/recruiter dashboards.

### Phase 5 - Community and events

Implement event registration, waitlists, group finder, announcements,
discussion boards, follows and community news.

### Phase 6 - Rankings and advanced features

Implement verified-versus-community statistics, leaderboards, analytics,
moderation tooling, caching, SEO, image assets, and optional integrations.

## Truth and safety rules

- Every externally sourced value needs `source`, `snapshot_at`,
  `published_at`, and `verification_state`.
- Public profiles and guild listings remain user-controlled.
- Achievements marked account-wide or character-specific must reflect ESO
  rules and must not be fabricated.
- Third-party services have independent privacy and moderation.
- The app should provide clear import and review states for future add-on
  or combat-log integrations.
- No page should use a placeholder action as a feature.
