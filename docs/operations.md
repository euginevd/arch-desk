# Operations

*This page describes the finished app. The [README](../README.md#status-and-limitations) says what's built today.*

How arch-desk is run once it's live. What's called today's is in the repo now. The rest is *proposed*, apart from what's in [Decisions 1](decisions/README.md).

## 1. Ownership

| Option | Who runs it | What the project does |
| --- | --- | --- |
| Skills | The person using them | Publishes new versions |
| Container | The organisation | Publishes new versions and fixes |
| Self-hosted | The organisation's cloud team | The same, plus the three reference setups |

The rest of this page is what the software does in Container and Self-hosted.

## 2. Monitoring

| Watch | Alert when |
| --- | --- |
| Queue | A review waits too long to start |
| Reviews | One fails, or stops at a limit |
| Findings | Architects mark more of an agent's findings as wrong than usual |
| Sign-ins | Failures jump |
| Spending | The organisation nears its monthly budget |

Today's server and engine each have a health check, and the app counts the tokens each review uses. Tokens are the units AI models charge by.

## 3. Cost

- **Each agent:** has a limit on its steps and its output. That's today's.
- **Each review:** has a token limit and a time limit. When it reaches one it stops and says why. That's today's too, with limits to raise for a full team.
- **The organisation:** has a monthly budget, set by its administrator.

## 4. Recovery

- **Backups:** the database and uploaded files are backed up every day. A restore is tested every three months.
- **A crash:** the review carries on from its last saved step. Another engine, or the same one once it restarts, takes the review about a minute after the crash. After three crashes on the same work, the review fails and says why. That's today's, with one limit: a go-live review starts the phase it was in again, and keeps the phases before it.
- **A planned stop:** the engine takes nothing new and gives running work 50 seconds to finish. It puts the rest back in the queue. That's today's.
- **No AI model:** reviews wait in the queue. Today the app also won't start a new one, and says why. Architects can still read every design, and sign a draft that's already complete.

## 5. Upgrades

- **App:** each release has a version number. Database changes run by themselves at start-up, as they do today, after a backup.
- **Going back:** the version before stays ready to use.
- **Support:** the newest two versions get security fixes.

Agents are upgraded separately ([Architecture 3.1](architecture.md#31-versions)).

## 6. Incidents

- **A bad agent version:** switch the agent off, then list every signed record it worked on, so their architects can look again.
- **A leak or a break-in:** close access, keep the audit log and tell everyone affected.

The repo keeps a one-page guide for each, and for a failed restore.
