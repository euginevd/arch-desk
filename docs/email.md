# Email

arch-desk can email people when a design or a request needs them. It's a feature, **Email notifications**, and it starts on ([Features](features.md)). Nothing is sent until you give it a mail server.

## Who gets one

| When | Who |
| --- | --- |
| The AI reviewers have finished, so it's ready for a decision | The reviewer who has the design |
| A design is handed to another reviewer | That reviewer |
| A reviewer asks for changes | Whoever submitted the design |
| A design is approved or rejected | Whoever submitted the design |
| Someone writes a message or a comment | The other side: the reviewer or whoever submitted it. At most one an hour for each design |
| A condition is due within 14 days, with no evidence yet | The person accountable for it, or whoever submitted the design. Once |
| A request is sent to a sponsor | That sponsor |
| The sponsor or whoever asked writes to the other | The other one, each time |
| A sponsor answers a request | Whoever asked, and anyone who joined it |
| Someone joins a request | Whoever asked first |
| A request is taken back | Its sponsor, and anyone who joined it |
| A sponsor backs a request | Also every analyst, to write its case |
| A business case is sent to its sponsor | That sponsor |
| A sponsor sends a business case back | Whoever wrote it |
| The money for a request is approved | Every solution architect |
| An exception is about to end | Whoever looks after exceptions, and its owner. Once |
| A system goes live | Whoever asked for it, wrote its case, sponsored it, ran it or designed it |
| It's time to check the benefits | The sponsor. Once |
| A business case is signed | Whoever wrote it, whoever raised the request, and anyone who joined it |

A team's designs go first to the reviewer set for it, under **Platform**, then **Users and roles**. If no reviewer has the design, the lead reviewers get it, or every reviewer when there's no lead. If whoever submitted it has left the team, the rest of the team gets it. Nobody is emailed about something they did.

Each person can turn theirs off, under their name: **Email me about designs**, or **Email me about requests** for someone who only sees those.

## What it says

The name of the design or the request, what happened, who did it and a link. The design itself, its findings and what people wrote stay in arch-desk. To read them, the person signs in.

## Set it up

Put your mail server in `.env`, then start arch-desk again:

| Setting | What it is |
| --- | --- |
| `MAIL_HOST` | The server's name, such as `smtp.example.com` |
| `MAIL_PORT` | `465` unless you set another. 465 uses TLS from the start. Any other has to switch to TLS, or nothing is sent |
| `MAIL_USER`, `MAIL_PASSWORD` | The sign-in, if it needs one. The password can be an API token. `MAIL_PASSWORD_FILE` reads it from a file |
| `MAIL_FROM` | The address emails come from. Your mail server has to allow it |
| `MAIL_ONLY_TO` | Sends every email to this one address instead. Use it to try things out |

The links go to the first address in `WEB_ORIGINS`.

Only the server sends email, and no AI agent can.

## See what was sent

**Sent emails**, at the bottom of Workspace under Platform in the Admin portal, lists the newest 100: who each was for, what it was about, when, and whether it was sent. An admin can't open designs, so it gives a design's reference and never its name. The list is kept for 90 days.

An email that fails is tried five times over about an hour. After that it says **Failed**, and the log has an `email-failed` line with the reason's code.

With no mail server, each one says **Not sent**. Setting one up later doesn't send the old ones.

## In a demo

A demo's people are made up, so no email leaves it. **Sent emails** shows what each one would have said. To get real ones, set a mail server and `MAIL_ONLY_TO`, and they all go to that address.
