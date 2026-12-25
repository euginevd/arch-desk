# Monitoring

What arch-desk watches while it runs, when it raises an alert, and what to do about each one. The plan behind it is in [Operations](operations.md).

## Alerts

The server checks once a minute. A new alert shows at the top of Overview, in the Admin portal, and writes one `alert-opened` line to the log. arch-desk sends no email about an alert. To be told elsewhere, point your own monitoring at the log or the [metrics](#metrics).

An alert opens once, however many servers run. It closes by itself when its cause has gone. **Mark as handled** takes it off sooner, and it stays off until the cause has gone and come back.

| Alert | Opens when | What to do |
| --- | --- | --- |
| Reviews are waiting too long to start | A review has been in the queue for more than 10 minutes. Reviews held by the budget don't count | Check that the engine is running and has a model key. If it's busy, raise `WORKER_CONCURRENCY` or run another engine |
| A review failed, or stopped at a limit | It ended without a draft. The alert goes when someone carries on with it or sends a new version, or after 7 days | Ask a reviewer to open the design, read why and carry on. For a failure, search the log for the trace the alert shows |
| An agent is wrong more than usual | In the last 30 days people marked at least 10 of its findings, at least 4 were wrong, and the wrong share is at least 15 points above usual | Ask the reviewers what it got wrong. Run the evaluation before you change its model or version |
| Failed sign-ins have jumped | At least 10 failed in the last hour, and that's at least 3 times the usual hour | Look in the audit log for who and when. One person is often a lost passkey. Many at once may be someone trying to get in |
| The backup admin signed in | Single sign-on is on, and the backup admin used their passkey. Each sign-in opens its own alert, and it stays until someone handles it | Ask them why. It's only for when work logins are down. If it wasn't them, follow [A leak or a break-in](incidents/leak-or-break-in.md) |
| This month's AI budget is nearly used, or used up | 80% is spent. A second alert opens at 100%, when new reviews wait | Look at what used it in Settings, AI model. Raise it, or wait for next month |

**Usual** for an agent is its wrong share in the 180 days before. With fewer than 20 marks in that time, it's 20%, the most the accuracy test allows. **Usual** for sign-ins is the hourly average of the week before.

A passkey that arch-desk doesn't know can't be tied to an organisation, so it counts for every one. It isn't in any organisation's audit log either. If the log shows fewer failures than the alert, the rest were unknown passkeys.

The numbers are in [alerts.ts](../apps/api/src/alerts.ts) and [budget.ts](../apps/api/src/budget.ts).

## Limits for each review

A review of a design stops at 1,500,000 tokens for the whole team, or 30 minutes of work. It says which one it reached, and keeps what the agents finished. Time in the queue doesn't count. Carrying on starts a fresh allowance. Change them with `DESIGN_REVIEW_MAX_TOKENS` and `DESIGN_REVIEW_MAX_MINUTES`.

## Uptime

The server and the engine each save a mark for every minute they can reach the database. Uptime is the share of minutes with a mark in the last 30 days, or since the first mark. It needs a full day before it shows, and it's rounded down.

- A planned stop counts as down.
- A gap of less than a minute may not show.
- It can't see the network, the web app's own server or whether people can sign in. Watch the web address from outside as well.

## Health addresses

| Address | Says |
| --- | --- |
| `GET /api/health` | The server is running and the database answers |
| `GET /api/ready` | The same, and whether the engine is running and has a model key. It's 503 only when the database doesn't answer, because people can still read and sign without the engine |

## Logs

The server and the engine write one JSON object on each line. Each has a time, a level and an event. Lines about a design's review also have a `trace`: one id from the day it's sent in to the day it's signed. Search for it to see every step, in the server and in the engine.

Logs hold ids, counts and times. They never hold a design's words, a person's name or an error's message. The one exception is an upgrade that stops because people still have [an older role](releases.md#from-a-version-with-the-older-roles): it names them, so an admin knows who to change.

## Metrics

Set `METRICS_TOKEN` to turn on `GET /metrics` on port 8100 of the web container, which isn't open to people. Your monitoring sends it as `Authorization: Bearer <token>`. Without a token set, the address isn't there. The web app's server doesn't pass it on, and the API's port isn't open to your computer. So your monitoring has to run on the `data` network, beside the API.

| Metric | What it is |
| --- | --- |
| `archdesk_jobs` | Jobs waiting or running, and those that ended in the last day, by kind and status |
| `archdesk_queue_oldest_seconds` | The longest wait in the queue |
| `archdesk_engines` | Engines that checked in within 30 seconds |
| `archdesk_month_cost_usd` | What AI models cost this month |
| `archdesk_month_tokens` | Tokens used this month |
| `archdesk_alerts_open` | Alerts open and not handled, by kind |
| `archdesk_sign_in_failures_hour` | Failed sign-ins in the last hour |
| `archdesk_uptime_ratio` | Uptime of the server and the engine, from 0 to 1 |

They cover the whole install, and hold no names, ids or design text.
