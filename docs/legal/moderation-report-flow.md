# Moderation & Report Flow (Draft)

> **Draft.** Covers how users report content, how reports are triaged, and how to implement it in the app. Pairs with the [Content Policy](content-policy.md) and [Seller Terms](seller-terms.md).

## 1. What can be reported

| Target | Examples |
|---|---|
| Post | piracy links, hate speech, spam, scams |
| Reply | harassment, doxxing, spoilers abuse |
| Profile | impersonation, offensive avatar/username |
| Seller listing | counterfeit goods, fake "official" claims, non-delivery |

## 2. User flow

1. **Entry point**
   - Post/reply: a `Report` item in the post's ⋯ menu (and reply ⋯ menu).
   - Profile: `Report` action in the account menu.
   - Listing: `Report listing` button on the seller card.
2. **Reason sheet** (bottom sheet, single choice):
   - Spam or scam
   - Harassment or hate
   - Sexual or adult content
   - Piracy or copyright
   - Counterfeit or fake merchandise
   - Impersonation
   - Danger to a person
   - Other
3. **Details (optional)** — one short text field, max 300 characters. Never ask for the reporter's personal data.
4. **Submit** → confirmation toast: "Thanks — we'll review this." No status updates are promised to reporters.
5. **Anti-abuse** — one report per target per device/account; repeated unanswered reports on the same target are ignored. Abusive reporting is a Content Policy breach.

Guests may report (useful on a young community); once accounts exist, attach the report to the account for rate limiting and blocking abusive reporters.

## 3. Moderator flow

1. **Queue** — every report lands in a list sorted by severity, then age:
   - `Danger to a person`, `Sexual and adult content`, `Piracy or copyright`, `Counterfeit or fake merchandise` → high priority.
   - Everything else → standard.
2. **Review** — open the target in context; check prior reports and the reporter's history.
3. **Decide** with one of:
   - `Dismiss` — no breach (optionally note why).
   - `Remove content` — post/reply/listing removed; tell the author which rule.
   - `Warn` — notice to the author, no removal.
   - `Restrict` — pause posting or selling for a period.
   - `Ban` — permanent; for severe or repeated breaches.
4. **Record** the resolution in the report row.
5. **Appeals** — the affected user emails [CONTACT EMAIL] within 14 days. Re-review with fresh eyes; reply with the outcome.

Target response times: high-priority within 24 hours, standard within 72 hours. If the queue cannot be met, high-priority reports are always handled first.

## 4. Implementation notes (not built yet)

The app currently has no reporting backend. When the community worker resumes:

- **D1 table**
  ```sql
  CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    target_type TEXT NOT NULL,      -- 'post' | 'reply' | 'profile' | 'listing'
    target_id TEXT NOT NULL,
    reporter TEXT NOT NULL DEFAULT 'guest',
    reason TEXT NOT NULL,
    details TEXT,
    status TEXT NOT NULL DEFAULT 'open', -- 'open' | 'dismissed' | 'actioned'
    resolution TEXT,
    created_at INTEGER NOT NULL,
    resolved_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_reports_status ON reports (status, created_at);
  ```
- **Worker endpoints** (mirroring the existing community API in `src/services/communityApi.ts`):
  - `POST /reports` — create; validates target exists; ignores duplicates from the same reporter.
  - `GET /reports?status=open` — moderation queue; protect with an admin token, not the public API.
  - `PATCH /reports/:id` — set status/resolution.
- **UI** — a `Report` row in the existing post ⋯/reply actions and a small reason sheet; reuse `AuthModal`/compose sheet styling. Until the endpoint exists, ship the sheet with a local "Thanks — noted" toast and queue reports in localStorage, so the UX is testable.
- **Abuse limits** — one open report per target per reporter; cap at 20 reports per device per day.

## 5. Signals for later

When the seller directory launches, reports about non-delivery and counterfeits feed directly into badge revocation. Track repeat offenders at the seller level, not just per listing.
