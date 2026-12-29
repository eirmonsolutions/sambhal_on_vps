# Sambhal API

REST over HTTPS, JSON in and out. `Authorization: Bearer <access token>` on
everything except the auth endpoints and `/health`.

- Lists are cursor-paginated: `?cursor=&limit=` (default 20, max 100). The cursor
  is opaque — pass back what the last response gave you.
- Every successful body carries `server_time` (ISO 8601, UTC).
- Errors are always `{ "error": { "code", "message", "fields"? } }`.

## Error codes

| HTTP | `code` | What the app should do |
|---|---|---|
| 401 | `unauthenticated` | Send them to sign-in |
| 401 | `token_expired` | Refresh once, retry once, then sign out |
| 403 | `not_a_member` | Drop the circle from the switcher and explain |
| 403 | `role_forbidden` | Hide the affordance; the message is user-facing |
| 404 | `not_found` | — |
| 409 | `conflict` | Something already exists; re-read |
| 422 | `invalid` | Field-level messages in `fields[]` |
| 429 | `rate_limited` | Respect `Retry-After`; never auto-retry an OTP |
| 503 | `unavailable` | Show cached content with the stale banner |

## Auth

| Method | Path | Notes |
|---|---|---|
| POST | `/auth/request-code` | `{phone_e164}`. Always `202`, known number or not. 5/hour per number. With `SMS_PROVIDER=office` it sends nothing and answers `status: ask_office`; an admin makes the code with `POST /admin/sign-in-codes {phone_e164}`. |
| POST | `/auth/verify` | `{phone_e164, code, device:{id,platform,name?}}` → session |
| POST | `/auth/refresh` | `{refresh_token}`. Rotates; the old token is burned on use. |
| POST | `/auth/logout` | Revokes this device's token and its push registration |
| POST | `/me/push-tokens` | `{token, platform, device_id}` |
| GET | `/me` | User, circles with unread/open counts, notification prefs |
| PATCH | `/me/notification-prefs` | `{prefs: {visits: true, money: false, …}}` |

An unknown number can only sign in if someone has invited it. A pending invite is
accepted automatically on first successful verify.

## Family reads

All scoped to `:circleId`; `owner` and `member` unless noted.

| Path | Screen |
|---|---|
| `GET /circles/:circleId/home` | Home — one composed payload |
| `GET /circles/:circleId/updates` | Timeline. `?kind=visit,money` filters, cursor-paged |
| `GET /updates/:id` | One update with media |
| `GET /circles/:circleId/care-summary` | Care hub — status line per service area |
| `GET /circles/:circleId/services` | Entitlements and live status |
| `GET /circles/:circleId/health` | Appointments, visits awaiting a summary, medicines today, vitals *(+staff)* |
| `GET /circles/:circleId/finance` | Bills, banking, pension, insurance, scam log |
| `GET /circles/:circleId/safety` | Audit, devices, repairs *(+staff)* |
| `GET /circles/:circleId/emergency` | Tie-ups, policy, contacts, history *(+staff)* |
| `GET /incidents/:id` | Live incident with its timeline |
| `GET /circles/:circleId/subscription` | Plan, all tiers, invoices, promises |
| `GET /circles/:circleId/reports` | Months available |
| `GET /circles/:circleId/reports/:month` | `2026-08` or `latest`. Unpublished months return live stats only. |
| `GET /circles/:circleId/thread` | Coordinator messages; marks read *(+staff)* |
| `GET /circles/:circleId/requests` | `?include=all` for closed ones; `latest_note` is the last thing staff wrote *(+staff)* |
| `GET /requests/:id` | Request with its event history |
| `GET /documents/:id` | Signed URL; the read is audit-logged |
| `GET /circles/:circleId/members` | Phone numbers only for the owner |
| `GET /circles/:circleId/call-slots` | Offered in the viewer's zone, never 10pm–8am in the circle's |

## Family writes

`Idempotency-Key` is honoured on the three marked ●.

| Method | Path | Notes |
|---|---|---|
| POST ● | `/circles/:circleId/requests` | The only write path into operations |
| POST ● | `/circles/:circleId/messages` | To the coordinator *(+coordinator)* |
| POST | `/circles/:circleId/incidents` | `{source}`. A second press joins the live one (`200`, `joined_existing`). Elder may call this. |
| POST | `/tasks/:id/approve` | Only a task in `needs_family` |
| POST ● | `/circles/:circleId/call-bookings` | `{slot_start}` |
| POST | `/circles/:circleId/invites` | Owner only |
| DELETE | `/circles/:circleId/members/:userId` | Owner only; revokes tokens immediately |

## Elder app

| Path | Notes |
|---|---|
| `GET /circles/:circleId/elder-home` | Four choices, bilingual labels |
| `GET /circles/:circleId/elder-day` | Today's medicines, visit and appointments |
| `POST /circles/:circleId/incidents` | One press |

The elder role gets `403` on money, reports, billing, Home and the care hub.

## Coordinator and desk

All require a staff account (`/ops/*` and the writes below).

| Method | Path | Notes |
|---|---|---|
| GET | `/ops/my-circles` | Their queue with outstanding work per circle |
| GET | `/ops/incidents` | Live incidents: every one for the desk, their own circles for a coordinator |
| GET | `/circles/:circleId/tasks` | Worklist, without amounts |
| POST | `/circles/:circleId/tasks` | `{area, kind, title, detail?, due_on?}` |
| POST | `/circles/:circleId/appointments` | `{kind, title, scheduled_for, clinician?, facility?, transport?}` |
| POST | `/circles/:circleId/updates` | Log a visit, call, photo set, festival note |
| POST | `/circles/:circleId/vitals` | From a visit |
| POST | `/medications/:id/logs` | `{due_at, taken}` |
| POST | `/appointments/:id/complete` | `{summary}` — refuses a summary under 5 characters |
| PATCH | `/tasks/:id` | Status, due date, receipt. `done` writes a feed entry. A note sent with `needs_family` is kept on the task's `detail`. |
| PATCH | `/requests/:id` | Status + note; writes a `request_event` |
| POST | `/incidents/:id/events` | `acknowledged`, `dispatched`, `reached`, `admitted`, `resolved`, `cancelled` |
| POST | `/circles/:circleId/reports` | Draft for a month, stats computed from real activity |
| POST | `/circles/:circleId/reports/:month/publish` | `{narrative, recommendations}`. Once only. |
| POST | `/circles/:circleId/media/presign` | Presigned PUT; bytes never pass through the API |
| POST | `/media/:id/confirm` | After the upload succeeds |
| POST | `/circles/:circleId/coordinator` | Reassign; the previous assignment is kept, not overwritten |

## Admin

Admins only (`is_admin`), checked in the database on each request. Not scoped to a family.

| Method | Path | |
|---|---|---|
| GET | `/admin/overview` | Counts, live emergencies, families without a coordinator, overdue tasks |
| GET / POST | `/admin/families` | List; create with elder, owner, optional coordinator and plan |
| GET / PATCH | `/admin/families/:id` | The whole record (the view is logged); details, `status`, `plan_code` |
| PUT | `/admin/families/:id/coordinator` | `{ "user_id": "…" or null }`. The previous coordinator loses access at once |
| POST | `/admin/families/:id/members` | Add a family member, or the parent's own sign-in |
| DELETE | `/admin/families/:id/members/:userId` | Not the owner |
| GET / POST | `/admin/staff` | List; create |
| PATCH | `/admin/staff/:userId` | Name, `is_desk`, `is_admin`, `disabled`. 409 while they still have families |
| GET | `/admin/requests?show=open\|closed` | Across every family |
| GET | `/admin/incidents`, `/admin/activity?before=id`, `/admin/plans` | |

## Notifications

Two channels. `sambhal_emergency` is high priority with its own sound and is never
optional; `sambhal_care` carries everything else and respects per-category prefs.

| Event | Who | When |
|---|---|---|
| Incident opened / status change | Every family member | Instant, emergency channel |
| Visit, doctor summary | Members with that category on | Instant |
| Report published | All members | On publish |
| Task needs approval | All members | Instant |
| Bills, tasks, photos | Members with digest on | One evening push |

## Escalation

```
press  →  POST /circles/:id/incidents        (the app dials the desk client-side first)
       →  incident_events: opened, family_notified
       →  t+90s  no acknowledgement  →  escalated: supervisor  + push to family
       →  t+180s no acknowledgement  →  escalated: sms         + SMS to family
```

Both stages fire once per incident. An acknowledged incident is never escalated.
`INCIDENT_ACK_ESCALATE_SEC` and `INCIDENT_SMS_FALLBACK_SEC` set the windows.
