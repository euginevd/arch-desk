# Privacy impact assessment

- **Number:** Not known yet
- **Owner:** Grace (enterprise architect)
- **Status:** Accepted
- **Signed by:** Leila (privacy officer), 23 March 2027, with conditions
- **Good until:** 22 March 2028
- **Project:** arch-desk
- **Company:** Group

*Made up: Reef, its people, the dates and the approvals are all part of a worked example.*

*A worked example for Reef Financial Group, which is made up, on Reef's [form](https://github.com/euginevd/reef-architecture/blob/main/templates/privacy-impact.md). It's for the Design phase of the [journey](README.md#4-design). One is needed, because arch-desk keeps staff details.*

## Purpose

To know who sent a design, who reviewed it and who signed. A signed decision is worth nothing without a name.

## Personal data

All of it is about staff, and none of it is sensitive information.

- **Who they are:** name, work email, roles and project teams.
- **How they sign in:** each passkey's public key, name and last use. With a work login, their user name and ID there. arch-desk never gets a fingerprint or a face.
- **What they did:** the audit log, with each sign-in, change and signature.
- **What they wrote:** designs, messages, comments, evidence and questions to the assistant.
- **Network address:** only a scrambled form, to limit repeated tries.

A design could also name people. Before the AI reads one, code looks for things like tax file numbers, dates of birth, home addresses and a named person's health. It can miss some.

## How it moves

1. An admin types in the name and email, or they come from the work login.
2. They stay in arch-desk's own database and its encrypted backups.
3. The text of a design, and questions to the assistant, go to Claude in Sydney and Melbourne, through Amazon Bedrock. So any name inside them goes too. That isn't connected yet: the demo sends them to Anthropic in the United States, so it's for made-up designs ([supplier check](supplier.md)). Messages between people never do.

## Telling people

Not known yet. arch-desk has no privacy notice. With a work login, a name and email are corrected at the next sign-in. With a passkey, there's no way to fix them in the app. There's no way to ask for a copy either.

## Decisions made by computer

None about a person. The agents suggest a decision about a design, and a reviewer can overrule it.

## Keeping and deleting

| What | How long |
| --- | --- |
| Designs, messages and comments | As long as the organisation sets, from 30 days to 10 years. With no limit set, they're kept for good |
| Questions to the assistant | 90 days |
| Name and email | 7 years after someone is removed, the same as Reef's security logs. A name stays longer on a signed decision that's still kept |
| Signed records and the audit log | For good. Reef's own limit is not known yet |
| Backups | 30 days, unless the setting is changed |

arch-desk doesn't delete names, emails or the assistant's questions by itself yet, so that has to be built before go-live.

## Risks

- **Details kept longer than needed:** everything about a person has a limit, once the deleting is built. Reef still sets one for designs.
- **Names sent to the AI inside a design:** the check before the AI helps, but doesn't look for plain names. They stay in Australia once Amazon Bedrock is connected, and real designs wait until then.
- **Someone reads what they shouldn't:** roles are checked on every request, and designs and messages are encrypted.

## Who agreed

Leila (privacy officer), on 23 March 2027. Before go-live, Reef sets a limit for designs, arch-desk deletes names, emails and the assistant's questions on time, and staff get a privacy notice.
