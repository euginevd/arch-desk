# Experience

*This page describes the finished app. The [README](../README.md#status-and-limitations) says what's built today.*

How people use arch-desk, in the web app or in a coding agent. There's one web app for every team, and it looks the same on a demo as on a real install.

The one app, the demo login, the menu ([2](#2-menu)), sections 2.1 to 2.6, the review page ([3](#3-review-page)) and the design ([4](#4-design)) are agreed, except where marked. Section 5 follows from the menu. The rest is *proposed*.

The [mock-up](mock-up/index.html) shows how the web app looks and works ([4.1](#41-mock-up)).

## 1. Sign-in

- **Real use:** people log in and land on Home. [Architecture 7](architecture.md#7-deployment) says how each deployment option signs them in.
- **Demo:** a test login lets anyone in without a password, and they pick a role to try. A banner says it's a demo, and everything in it is made up. Its rules come from reef-architecture, connected like any other repo.
- **One app:** today's has a side for customers and a side for the architect. They become one, and a person's role decides what they see ([Security 2](security.md#2-access)).

## 2. Menu

| Item | The line under its title | Who sees it |
| --- | --- | --- |
| Home ([2.1](#21-home)) | What needs you today, and what the agents just finished. | Everyone |
| Designs ([2.2](#22-designs)) | Every design being worked on, from intake to signature. | Named architect, and a project team for its own designs |
| Decisions ([2.3](#23-decisions)) | What was decided, who signed it and why. | Named architect, risk and audit |
| Standards ([2.4](#24-standards)) | The principles, standards and patterns every design is checked against. | Project team, named architect, rules owner |
| Agents | Each agent's version and accuracy score, tested on known problems. | Named architect, administrator |

- **The line** says what the page is for. Keep it very subtle: small (about 13 pixels), light grey and never bold. It still has to be readable on light and dark (NFR-06).
- **An administrator's Home** has its own line: "How arch-desk is running for", then the company's name.
- **Who sees each item** is *proposed*.
- **Settings** is an icon at the top right ([2.5](#25-settings)). Its line is "Your workspace, teams, people and connections."
- **Go-live testing** shows only when Assurance Team is switched on.
- **Portfolio** joins the menu only when Portfolio Team is switched on. Its line is "Every system you run, and the plan for what changes next."

### 2.1 Home

Home changes with the person's role:

| Role | What Home shows |
| --- | --- |
| Project team | The ask box, what's waiting on it and its own designs |
| Named architect | The ask box, decisions to sign and exceptions about to end. Four figures follow: reviews under way, reviews stuck, exceptions ending within a month and decisions signed this month |
| Administrator | How the app is running: speed, accuracy, uptime, health checks and the latest changes. No designs |

Project teams and architects also see what the agents just finished. *Proposed:* a rules owner sees new versions to check, and risk and audit sees newly signed records.

### 2.2 Designs

- **Board:** four columns, for Intake, Architecture, Testing and Signed. A list view shows the same designs.
- **Card:** who's working on it, its open findings and how long it's been there. It turns amber when it's stuck, or after more than two days.
- **Moving:** a card moves by itself when a stage finishes or someone signs. Nobody can drag one, so nobody can get a design past a signature.
- **AI systems:** the card waits in Signed while the system is built, moves to Testing, then goes back to Signed after the go-live decision.

### 2.3 Decisions

- **Register:** every decision, marked draft, signed or superseded. Filters cover status, system, team and who signed.
- **Trail:** one record shows the design, the rules version, the findings, who drafted it and who signed. An old record and the one that replaced it link to each other.
- **Exceptions:** the ones ending within a month sit at the top. The named architect asks for the fix, or extends one by 30 days, which makes a new record.
- **Export:** the signed decisions as a comma-separated values (CSV) file, for risk and audit. Drafts are left out.

### 2.4 Standards

- **Top strip:** the Git repo, the version in use and the last sync.
- **Find:** a search box. Filters show all rules, or only the principles, standards or patterns.
- **Each rule:** its owner, how many reviews used it and how often it was broken this month.
- **Open one:** a side panel shows the rule in plain words, why it's there, whether it's a must or a should, and an example that passes and one that fails. It also shows the file in Git and the open reviews that use it. Changes are made in Git, not here.
- **New version:** arch-desk loads it from Git and shows what was added, changed or removed. A rules owner checks it, then publishes it.

Until it's published, reviews keep using the old version. A signed decision always keeps the version it used.

### 2.5 Settings

The organisation sets up its workspace here: its name, people, rules and AI model. A menu down the left has six sections:

| Section | What it holds |
| --- | --- |
| Workspace | The company's name and logo. The name shows under the person's own at the top right. The arch-desk name and logo stay the same |
| Teams and agents | The three teams, with each team's five agents and what each one does. Architecture Team is always on, and the two add-ons each have a switch |
| People and roles | Add a person, change someone's roles, and see what each of the five roles can do |
| AI model | The list of models, which one is in use, and whether each is "Accuracy tested" or "Not tested yet". Only a tested one can be switched to, and an untested one can be tested ([Architecture 6](architecture.md#6-models)) |
| Rules connection | The repo, the branch, read-only access, the version and the last sync, with a Sync now button ([Architecture 5.2](architecture.md#52-rules-connection)) |
| Audit log | Who changed what, and when. Nothing in it can be edited or deleted |

*Proposed:*

- The monthly budget sits under AI model.
- An administrator sees all six sections. A rules owner sees only Rules connection, and risk and audit see only the Audit log.

### 2.6 Assistant

Ask the desk opens from every page. It's a copy of the assistant in the travel-claims staff dashboard:

- **Start:** suggested questions for the page you're on, and your earlier ones.
- **Answer:** a card shows each step as it works. Then comes the answer, with numbered sources and one next question.
- **Confirm:** nothing is signed or sent until the person confirms it on a card. Signing still needs the fresh sign-in ([Security 2](security.md#2-access)).
- **Access:** it can see and do only what that person could.

The screen to copy is `apps/dashboard/src/components/Copilot.tsx`, and decision 0024 there explains the confirm card. *Proposed:* it runs on arch-desk's own server and database, not the ones travel-claims uses.

## 3. Review page

One page takes a design from start to signature:

- **Watch:** each agent's progress shows as it works.
- **Open:** a finding opens beside the part of the design it's about, with its level, rule and evidence. A label says whether the evidence is quoted from the design or worked out by the agent.
- **Status:** each finding is open, fixed or accepted. The named architect can accept one, which makes an exception in their name with an end date.
- **Fixed:** the project team marks it, and the next version's review checks it (*proposed*).
- **Ask:** people can ask an agent why it raised a finding, or what would fix it. An answer never changes the finding by itself.
- **Decide:** the named architect edits the draft, then signs it or sends the design back. The Sign button stays off while a high finding is open ([Architects 4.1](architects.md#41-levels)).
- **Stopped:** if an agent fails twice, the page says what's missing, and the Sign button stays off ([Architects 2.3](architects.md#23-failures)).

## 4. Design

The web app copies the design of travel-claims, from docs/design-system.md in [its repo](https://github.com/euginevd/travel-claims). Only the logo and the colours change.

The logo is the Doorway ([4.2](#42-logo)). *Proposed:* the assistant has its own mark, five dots in an arch, as drawn in the mock-up.

### 4.1 Mock-up

The mock-up is the reference for building the web app. It's one HTML file, [mock-up/index.html](mock-up/index.html).

- **It settles:** the layout, the wording and how each screen behaves.
- **It doesn't settle:** the data or the code. Its people, reviews and scores are made up. It's one plain page with no build tools, so don't extend its code. Leave out its "See the demo as" switch, because the demo's test login does that job ([1](#1-sign-in)).
- **If they disagree:** this page wins.
- **Not in it yet:** sign-in, connecting a rules repo for the first time, the demo banner, Home for a rules owner or risk and audit, a review stopped by a failed agent, editing a draft, downloading the evidence pack, marking a finding right or wrong, the monthly budget and the Portfolio page. Build these from this page, in the same style.

### 4.2 Logo

The Doorway is a door as it's drawn on a floor plan: a white square room, with a teal door swinging open, on a dark ink tile. A design gets through only once someone signs.

This is the exact drawing, for the menu bar, the browser tab and the project page:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" role="img" aria-label="arch-desk">
  <defs>
    <linearGradient id="tile" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2b3a39"/>
      <stop offset="1" stop-color="#121a19"/>
    </linearGradient>
    <radialGradient id="glow" cx=".3" cy="0" r=".75">
      <stop offset="0" stop-color="#fff" stop-opacity=".2"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="40" height="40" rx="11" fill="url(#tile)"/>
  <rect width="40" height="40" rx="11" fill="url(#glow)"/>
  <path d="M12.4 31.5V18.7A12.8 12.8 0 0 1 25.2 31.5Z" fill="#4fc3c4"/>
  <path d="M8.5 31.5V8.5H31.5V31.5H25.2V27.6H27.6V12.4H12.4V31.5Z" fill="#fff"/>
</svg>
```

It hasn't been checked against other companies' trade marks yet.

## 5. Today's pages

| Today | Becomes |
| --- | --- |
| Home and Sign-off, both still empty | Home and Decisions |
| Systems | Part of Designs, where each system sits with its design |
| Actions and Evidence | Part of the review page and Decisions |
| People | People and roles, in Settings |
| Customers | Taken out, because each organisation runs its own copy |
| Reports and Integrations | Wait for Reporting and Tool links (Roadmap) |
| Essential Eight, Risk register and Trust page | Taken out, because they aren't about reviewing a design |

## 6. Coding agent

The same review, for people using the skills:

1. **Open** the coding agent in the project's own folder, with the skills installed ([Architecture 4.1](architecture.md#41-coding-agents)).
2. **Connect** the project to its rules, once, with the `connect` command ([Architecture 5.2](architecture.md#52-rules-connection)).
3. **Ask** it to "review this design", and point it at a document or a diagram.
4. **Wait** while the code checks run, then each architect. Some tools run them together and some one after another. Either way each one starts fresh, so none sees another's answers.
5. **Read** the findings and the draft decision record, saved in a folder beside the design.
6. **Push back** on a finding, or fix the design and ask again.
7. **Sign** in the web app, which loads the draft from that folder. That takes the Container or Self-hosted option.
