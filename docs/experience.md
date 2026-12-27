# Experience

*This page describes the finished app. The [README](../README.md#status-and-limitations) says what's built today.*

How people use arch-desk, in the web app or in a coding agent. There's one web app, with a portal for each kind of person, and it looks the same on a demo as on a real install.

The one app, sections 2.2 to 2.6, the review page ([3](#3-review-page)) and the design ([4](#4-design)) are agreed, except where marked. Section 5 follows from the menu. The rest is *proposed*.

**What changed from the first plan:**

| First plan | Now |
| --- | --- |
| One menu for everyone, with items hidden by role | Three portals in the one app: Requester, Reviewer and Admin. Each has a short menu of its own |
| Home changed with the person's role | Each portal has its own first page |
| One seeded user, Casey, with every role | One seeded person for each role: Sam, Alex, Grace and Jordan |
| Decisions and Standards on the menu of whoever signs | Decisions is on the Reviewer portal's. Standards is Rules now, under Governance, and a reviewer reads the rules in the Architecture library |
| Rules connection and Audit log in Settings | Connections, under Platform in the Admin portal, and Audit log, under Governance in the Reviewer portal |
| Go-live testing on the menu | AI testing, in the Reviewer portal, while that feature is on |
| No page for what the agents wrote to a project team | Messages, inside each design. Home says what's waiting |
| A form to send in a design | Upload one, or draft one with the desk, and see only what's missing |

The [mock-up](mock-up/index.html) shows the first plan. Use it for the review page and the wording, not for the menus ([4.1](#41-mock-up)).

## 1. Sign-in

- **Three doors:** each portal has its own sign-in page, and the All portals page links to all three. **All portals**, on each sign-in page and in the menu under a name, goes back to the All portals page. In a demo, each portal there also has a "Try it as" line, such as "Try it as Sam", that names who to sign in as.
- **Who can sign in, and how:** [004](decisions/004-identity.md).
- **Same layout, own story:** the three pages share one layout, card and set of sizes. Each has its own moving picture: Sam's design on its way to a decision, Alex making one, and Jordan acting on a low score. A picture never shows a step as done before it is. With reduced motion set on the device, it stays on the last moment.
- **AI and people:** in the pictures an AI reviewer is a dark tile called a reviewer, and a person is a light circle with their role.
- **The demo video:** the middle of the All portals page has a place for one. Put the video's file name in the `demo-video` setting at the top of `apps/home/index.html`, and a picture and a play button take over from the animation. Until then the animation stays.
- **One-click sign-in:** in a demo, the button says the person's job and company. Admin, Security says when it's on. To be someone else, sign out, or open another portal from the All portals page.

## 2. Portals and menus

The three portals and their addresses are in [003](decisions/003-portals.md), and who gets which is in [004](decisions/004-identity.md). These are their menus today:

| Portal | Menu |
| --- | --- |
| Requester | Home. A solution architect also has Designs and Requests |
| Reviewer | Home, Reviews, Decisions, AI testing, Systems, Portfolio. A lead reviewer also has Requests and Governance |
| Admin | Overview, Platform, AI operations |

A requester, a sponsor, an analyst, a project manager and a delivery lead have only Home. Requests needs the [Early architecture check](requests.md), Reviews and Decisions need Solution architect and Reviewer, AI testing needs its own feature, and Systems and Portfolio each need their own feature. A security reviewer also has Security risks. Only a lead reviewer sees Requests and Governance there.

This is how they work:

- **Another portal's address:** opens the person's own first page. A design's address opens it in whichever portal they have.
- **Rules:** a reviewer and a requester have no Rules page: a link to a rule opens it in the Architecture library.
- **Search:** finds a page or a design, and words inside a design, from every page of the Reviewer and Admin portals. A requester has a filter on Designs instead. Anyone can ask the assistant a question across the designs they may see, such as which ones hold data overseas.
- **Sections:** Platform, AI operations and Governance each have a second bar with their pages ([2.5](#25-sections)).
- **The menu under a person's name** is the same in every portal: who they are, their job and company, then Architecture library and All portals, then Manage passkeys, a switch for emails about designs, and Sign out. Signing out goes back to that portal's own sign-in page. The arrow keys move through it and Escape closes it. **All portals** only goes to the All portals page. Opening another portal there still needs a sign-in as someone who works in it.
- **Architecture library** is in the menu under a person's name, and at the bottom of a standard's page. It lists the principles, standards, patterns, blueprints and roadmap in use, in that order, then the templates. Every group is open while there are 30 or fewer things in the library, and folded after that. One search covers them all. Blueprints and the roadmap open beside the list to read, and a group with nothing in it doesn't show. Nobody changes anything there.
- **When Solution architect and Reviewer is off:** links to a design or a past decision still open it. Home shows only what belongs to the features that are on.
- **Go-live for a project team:** it has no menu item. Its design's page opens its part, and Home says when it's waiting on the team ([5](#5-go-live)).

### 2.1 First pages

Each portal's first page, and Governance's, opens with one dark panel that says how things stand. A page has one at most.

| Page | What it shows |
| --- | --- |
| Home, for a reviewer or a lead reviewer | The priority review: why it comes first, what the Chief reviewer recommends, the design's own context, the key findings, what the AI review covered (or that only the built-in checks ran) and when the decision is due. With no design to decide, a go-live that waits on them leads instead. Then the review queue, which holds only the other designs that need this person. Beside it, approval conditions and exceptions by date, and a standard that several designs have missed lately, linked to each finding. A card with nothing to show isn't there. On a quiet day, with nothing to decide, it shows how many designs are at each step and the newest signed decisions instead |
| Home, for a solution architect | One box to ask a question or drop in a solution design, with a button to upload one, one to draft one and one to check a request. The first finding or task that needs them and the latest message from a person, with a link to all of them, their latest three designs, and the templates |
| Home, for a requester | One box, What would you like to change?, with their own requests below. The desk then asks for what's missing, one question at a time ([Early architecture check](requests.md)) |
| Home, for a sponsor | What should go ahead?, a button to raise a request, then what's waiting on them, their own requests and the ones they sponsor |
| Home, for an analyst | What's worth paying for?, a button to raise a request, then what's waiting on them and the backed requests ready to write up |
| Overview, for an admin | Whether the AI is safe, can be trusted and what it costs, and whether anything on the platform is broken. **Needs you** lists what to put right: a failed sync, a late backup, people who haven't been active for 90 days, a protection that's off, weak results against new attacks, an agent below its quality threshold and a model nobody has evaluated. Four figures: protections on, new attacks stopped, findings reviewers marked wrong, and spend this month. Then platform health, the agents, their three latest steps, by the design's id, and the two latest changes to people, settings, connections and rules. No designs |

Governance has an Overview of its own ([2.5](#25-sections)).

### 2.2 Designs

- **For a requester:** the team's own designs, those that need them first. Each has its reference and version, its stages, and what it needs from the team. They can search, pick a status, sort, and switch between cards and a list.
- **Needs you:** a design with something for the team to do, or a message they haven't read. A condition of an approval is there when a reviewer asks for more evidence, or when it has none and is due within two weeks. A later one waits on the design's own page. Home, the number on the menu and the Designs page count the same ones.
- **Status:** the server works it out once, and every page, export and answer uses its words: Information needed, Waiting for standards, AI review queued, AI review in progress, Review interrupted, Findings to address, Awaiting decision, Changes requested, Approved, Approved with conditions, Rejected. A reviewer sees "Awaiting your decision" on the ones they can decide.
- **Stages:** Submitted, AI review, Human decision, Signed. One that's back with the team has Your response before the decision, so nothing looks further along than it is.
- **For a reviewer:** the page is called Reviews. It lists every design, the ones that need them first: overdue ones, then the most serious, then the ones due soonest. It can also be sorted by risk, deadline, submission date or last activity, and filtered by review status, business domain, AI reviewer and assigned reviewer. The count on a filter is always the number of rows it opens.
- **Interrupted reviews:** a review that couldn't finish says which reviewer failed and why, with a button to retry it. It's shown as not assessed, never as a risk.
- **Risk:** as high as the worst finding that's still open.
- **Time:** a reviewer has five working days to answer once the draft is in. The row shows the date and the working days left, in red when it's nearly due or overdue.
- **Moving:** a design moves on by itself when a stage finishes or someone signs. Nobody can move one by hand, so nobody can get a design past a signature.

### 2.3 Decisions

It's on the Reviewer portal's menu. An admin has no decisions.

- **Conditions:** what each design was signed on the promise of, the nearest date first. Each has an accountable owner, a named person, beside the role the record gives. A condition that names one person here is theirs as soon as it's signed. The project team adds the evidence on the design's own page. A reviewer reads it, then confirms the condition is met or asks for more, so nobody closes one on their own word. All of it is kept beside the signed record, which stays as it was. They're followed up here because no ticket system is connected.
- **Register:** every decision, six at first with a link to show the rest. The outcome (approved, approved with conditions, changes requested or rejected) and the record's status (awaiting signature, signed, superseded, or closed) are two columns. Filters cover both, and the design, business domain, signatory and agent version.
- **Trail:** one record shows the design, the rules version, the findings, who drafted it and who signed. An old record and the one that superseded it link to each other.
- **Exceptions:** the ones that expire within a month come next, each with its standard, who approved it and who owns the risk. The risk owner is a named person, and never the one who approved it. The reviewer asks for the fix, closes it with what shows the gap is gone, or renews it by 30 days, which makes a new record and needs a risk owner.
- **Export:** the signed decisions as a comma-separated values (CSV) file. Each has its outcome, reasons and signatory, its conditions with their owners and evidence, its exceptions with their approvers and risk owners, and the fingerprints of the record and its evidence pack. Drafts are left out, and each export is in the audit log. The evidence itself, for a whole period, is the auditor pack ([2.5](#25-sections)).

### 2.4 Rules

Rules is under Governance, in the Reviewer portal. Everyone else reads the same rules in the Architecture library.

- **Standards source:** the Git repo, the version in use with its exact commit, who published it, the last sync that worked, and how the last one went. "Synced" is only said of a sync that worked. The repo and the commit open in Git.
- **Find:** four tabs, always in the order All, Principles, Standards, Patterns, then a search box, and filters for the domain, owner and assessment outcome. A rule's file doesn't name a domain, so code works it out from the rule's words, as the library does.
- **Each rule:** its owner, its review coverage and its findings. Coverage keeps apart the reviews that were given the rule and the ones where a reviewer answered on it: compliant, non-compliant, unclear from the design, or not assessed. Findings are the different ones that aren't fixed, this month and in all. In two designs or more, the rule says "Recurring". Someone who can read exceptions also sees which designs have one and when each ends, and each opens its record. Closed and replaced ones aren't shown.
- **Open one:** a side panel shows the rule in plain words, why it's there, whether it's a must or a should, and an example that passes and one that fails. It also shows the exact file in Git, the open reviews that use it and, for anyone who can read decisions, each finding with its record and the version of the standards that review used. Changes are made in Git, not here.
- **New version:** arch-desk loads it from Git and shows what was added, changed or removed. A lead reviewer checks it, then publishes it.

- **Versions:** a button lists every version loaded, who loaded and published it, and what's wrong with one that can't be used. The repo itself is under Connections ([Architecture 5.2](architecture.md#52-rules-connection)).

Until it's published, reviews keep using the old version. A signed decision always keeps the version it used.

### 2.5 Sections

Platform and AI operations are the admin's, in the Admin portal. Governance is the lead reviewer's, in the Reviewer portal.

| Section | Its pages |
| --- | --- |
| Platform | Features, Users and roles, Connections, Workspace |
| AI operations | Agents, AI model, Evaluations, Security, Cost |
| Governance | Overview, Rules, Audit log |

- **Features:** the only place anything is switched on or off ([Features](features.md)). It's laid out by phase of delivery: Initiate, Business case, Design, Transition and Operate each have one switch, with their roles and features under it. Then come the ones for every phase, and in a demo the switch for testing and the reset. A phase with no features yet doesn't show. A feature that's off leaves the menus and its pages, and the server refuses it. What it saved is kept. One that's fixed in the settings file says "Locked". A team also shows how ready it is, apart from being on: built or partly built, evaluated or not. Before a team or its phase is switched, it says what happens to work under way, new work, scheduled jobs, permissions and records. One team, or Requester and Sponsor, always stays on, and the audit log keeps who switched what.
- **Users and roles:** add a user, change someone's roles, see when each was last active, and see what each role can do. Someone with no sign-in or other entry in the audit log for 90 days is marked, so an admin can check they still need their access. Users and roles are both in the order work goes through them: the Requester portal's from requester to solution architect, then the Reviewer portal's, then Admin. One person can hold more than one role, and is listed at their last. **Project teams**, on the same page, sets the reviewer who gets each team's designs first. Any other reviewer can still decide them.
- **Setup:** a new install shows an admin only this, in three steps. **Your company** takes the name and logo. Any picture the browser can open will do, and it's trimmed, resized and saved as a PNG. **Your standards** asks where they're kept: Confluence, SharePoint, GitHub or a file upload. GitHub and file upload work today, and the other two say "Coming soon". **Check them** says what was found, such as "30 standards", and turns it on. Everyone else sees "arch-desk is still being set up", and the server takes no new designs. A lead reviewer can also publish the standards, in Rules. After setup, only a lead reviewer can. Then every portal opens. They can leave setup at any step, by the logo or **Finish later**, and it opens where they left it.
- **Connections:** what arch-desk is hooked up to. **Sources** has GitHub and File upload, which work. **Planned** names what isn't available yet, in one row: other sources, authentication, ticketing and notifications. A connected repo has two buttons, **Sync now** and **Remove connection**. A new version is checked and published in Rules.
- **Resetting a demo:** in Features, once someone types "reset". It waits while agents are working. The data goes and the app that connects GitHub stays, so nobody has to make it again. A real install has no reset, and its server has no route for it.
- **Governance's Overview:** it opens with a greeting and one line that says whether anything needs attention. Four figures follow: decisions signed this quarter, how long they usually took, how many were approved first time, and conditions and exceptions without an owner. **Copy a summary** puts it all in a few plain lines to send on. **Needs you** has a new version of the rules to publish, then what's overdue, what has expired, and what's due soon or has no owner. **Recent decisions** has the latest signed ones, with who signed and why. **How teams are going** counts each team's decisions and what it still owes. Two lists have the rules with the most open findings, and the ones reviewers looked for and designs never mention. The second needs reviews by an AI model, because the built-in checks never say a rule is met. The auditor pack is at the bottom. Each item opens its record, and a long list opens up here. **Designs in progress** has every design without a decision: the stuck ones first, then those sent back, with how long each has waited, who has it and why it went back. When nothing is signed yet, the page says what comes first.
- **Auditor pack:** one zip for a quarter, or any dates, with every decision signed in it: the list as a CSV, each evidence pack exactly as it was at signing, and a fingerprint for every file. It covers superseded decisions too, and the days are Sydney days. Drafts and go-live decisions aren't in it. Each download is in the audit log.
- **Audit log:** newest first, 18 at a time. An entry opens the decision, exception or design it's about, or the page it changed, when the person may open it. Nobody is told about a record they can't see.
- **Workspace:** the company's name and logo, and **This install**: the version, the last backup that restored cleanly, the uptime and the standards in use. They're at the top of every page, on the four templates and on each design someone downloads as Word or PDF, and on each evidence pack. The sign-in page keeps arch-desk's own, because nobody has signed in yet. The templates themselves are in the Architecture library. Under it are how long designs are kept, and **Sent emails**: what arch-desk told people about their designs, and whether each was sent ([Email](email.md)).
- **AI model:** how designs reach the AI, the list of models, which one is in use, and whether each is "Evaluated". Only an evaluated one can be switched to ([Architecture 6](architecture.md#6-models)). It also sets how sensitive a document can be on each route, and the monthly budget.
- **Agents:** who does what in a review, with the human reviewer's decision in its own box. Each agent shows what its evaluation measured, on what, when and for which version, then its permissions, its limits, what its last step in a review really used, and what changed in each version. A tab for each team shows its own agents. Only an admin can read an agent's instructions.
- **Evaluations:** the AI model to use for all five AI reviewers comes first, while Model choice is on. It's the cheapest one that keeps false alarms to 10% or less for each of them, with each one's false alarms on each model beside it ([009](decisions/009-ai-models.md)). It's advice, and the AI model page sets the one in use. Under it are the same measures for every agent, side by side. The agents with no run recorded are folded onto one line. Beside them is how many of its findings reviewers marked wrong on real designs in the last 180 days. It counts only findings an AI model raised, never the built-in checks', and shows a share only once an agent has 10 marks.
- **Cost:** what was spent this month, by agent and by kind of work, and what a finished review cost on average. The agents with no calls are folded onto one line.

Links to the old addresses still work.

### 2.6 Assistant

Ask the desk opens from every page. It's a copy of the assistant in the travel-claims staff dashboard:

- **Start:** suggested questions for the page you're on, and your earlier ones.
- **Answer:** a card shows each step as it works. Then comes the answer, with numbered sources and one next question.
- **Confirm:** nothing is signed or sent until the person confirms it on a card. Signing still needs the fresh sign-in ([004](decisions/004-identity.md)).
- **Access:** it can see and do only what that person could.

The screen to copy is `apps/dashboard/src/components/Copilot.tsx`, and decision 0024 there explains the confirm card. *Proposed:* it runs on arch-desk's own server and database, not the ones travel-claims uses.

### 2.7 Messages

- **Conversation:** reviewers and the design's own team write to each other on its Messages tab, oldest first. A message can be about one finding. It can't be edited, and it never changes a finding or a decision. Agents don't read it.
- **Unread:** a solution architect's Home shows the latest message they haven't read, and Designs on the menu has a small count. It's kept for each person on the server, and opening the conversation clears it.
- **For a reviewer:** a team's message shows on Home, one row for each design. It goes when any reviewer answers, or when that person opens it.
- **Once signed:** people can still write on the design. The signed record stays as it was.

**Comments** sit on exact words in the design:

- **Start:** select words on the Design tab, called Full design for a reviewer, or use the button on a section. Then reply, resolve or reopen. Everyone who can write on the design can do all of these.
- **Kept apart:** a comment is stored beside the design, never in it, with its author, time, version and exact words.
- **New version:** each comment is looked for again. If its words have changed, it stays by its section and says so. An older version can be read, not commented on.
- **In Messages:** every comment shows there too, with a link to its place. Home treats it like a message.

### 2.8 Solution designs

One document is required, the solution design. Anything that supports it is optional.

- **Upload:** a PDF, Word or Markdown file. Plain code looks for passwords and personal details first, and nothing goes to the AI until the person takes them out or says it's a false alarm. It can be in any layout. If they already have a draft with the same name, it's offered first.
- **Not a design:** a handbook, a contract or another wrong file is left as it came. Code looks at how much of it sits under headings a design would have, and when that's little, the page says so and asks for another file. The person can say it is a design, and then each section is theirs to check. Notes with no headings are always taken.
- **Rewrite:** Desk writes the document into the solution design template. Code cuts it into pieces, one agent says where each goes and another writes each section, so nothing goes missing without a word. A number or a name that isn't in the document is turned down. A diagram is carried over as it is. A document that follows the template already keeps every word, with no AI. If Desk can't do it, the document can still go as it is.
- **What's next:** the conversation is on the left and the document is on the right, filling in as they go. An empty draft starts with their notes or a file. Then it's one question at a time, "2 of 5", with what a review needs first. The rest can be "Not known yet".
- **Answers they don't have to type:** a question opens with what the design or its supporting documents already say, word for word, with where it's from. Code finds it, so it can only ever be their own words. When there's nothing to quote, there are choices to tap and room for a short note. With an AI model connected, "Write it up" turns the note into a paragraph, asks about what's missing and saves nothing until they say it looks right. With none, the page says so and never offers it.
- **The document:** what's written reads like a page, and each gap takes one line, under "Needed" or "Can wait". Anything typed or drafted is saved straight away and says "Check this" until it's accepted. Only accepted sections count as done.
- **The diagram:** upload one, or have code draw it from the systems they listed, then check it.
- **The top of the page:** Submit for review is the one main button, and it says what's still needed. The private check, sharing, downloads and deleting are under "More".
- **Supporting documents:** a small optional step once the design is in. Their words go with the design under their own headings, and its sections stay as they are.
- **What changed:** what moved, what was reworded and what was left out, with the reason. It stays shut unless a part was left out that nobody chose to. The person's own words show beside Desk's, and a part that was left out can go back in.
- **Pictures:** a PNG, JPEG or SVG of a diagram, or one inside a Word file. Desk redraws it when asked, shows the drawing with the picture and says what it wasn't sure about. It goes in the design as text once the person says it matches ([005](decisions/005-solution-designs.md)). Pictures inside a PDF aren't pulled out, so there's a button to add one. Old Windows drawings in a Word file (EMF and WMF) can't be opened, and the page says to save them as PNG.
- **Correct:** nothing is sent until the person says they've read it and it's correct. The audit log keeps who said so, when, and the fingerprint of that version. From then on it's the official design, and the file they uploaded stays attached as the original.
- **Private check:** before sending, the person can ask what the AI reviewers are likely to raise. One agent reads the draft against the published standards, and code checks that each standard and each quote is real. Only that person sees the answer, and it goes when the draft does. The full review still happens.
- **Start from a signed one:** an empty draft can take its words from a signed design the person can already open. Every section has to be checked again, and exceptions stay behind.
- **Publish:** a signed design has one button. Confluence, SharePoint and Notion show as not connected, because they aren't built. PDF, Word and Markdown download, with diagrams drawn. A design that isn't signed can only be downloaded, and says so. Each copy has its reference, version, status, who approved it, any conditions and a line saying it's uncontrolled.
- **Edit a copy and bring it back:** the reference in a copy says which design and version it came from. It's only a hint: the server checks the person can send that design's next version. Only the sections they changed go into the latest version, and the page shows both sides. Where someone else changed the same section since, the person picks. All the AI reviewers read the new version, and the last signed one stays approved until this one is signed.
- **What's changed for the reviewer:** the Design tab opens with what's different from the last signed version, a section at a time. When both have a flowchart, it also says in words which boxes and arrows were added, taken out or changed.
- **Draft:** no document yet, so it's the same questions from the start. With an AI model connected, pasted notes are sorted into every section they cover. Each part says which of the person's words it came from, and they say if it's right.
- **Needed:** a summary, a diagram, the data and the systems. The rest can wait, and the reviewer is told what isn't known.
- **To resolve:** after a review, one list of findings with the most serious first. Each says what the standard wants, what good looks like and who to check with. Desk writes the change into the design, with every other place that says the same thing, and never makes up a fact: if one is missing, it asks. A finding can also go to a teammate, or be left as not known yet.
- **Share a draft:** the person who started it can add others from the same team who work on designs. They read and change all of it. Only the person who started it can share it, submit it, delete it or see its private check. If two people change the same section, the second one is shown the first one's words before anything is saved. It isn't live typing: a change shows on the other's page within a few seconds of being saved.
- **Next version:** while the decision is still a draft, the team can take the design back and send a new version. The reviewer's page says so.
- **Templates:** four blank documents, as Markdown or Word. A prompt can be copied for the AI tool the organisation approves, and an admin can turn that off.
- **For the reviewer:** a notice says when a document seems to be talking to the AI, when something isn't known yet, and when the AI reviewers read only the words of a PDF and not its pages.

### 2.9 Agents

How a design is reviewed, then each agent by its full name, with its icon, score, versions and cost. Opening one shows what it can use, what it reads and where it stops. An agent with no score yet says so.

### 2.10 Security and Audit

- **Security:** what an agent can reach and what stops it, and what shows that each control is on. Anything that's off, or worth a look, comes first, with a link to put it right. Each protection that's on takes one line, and opens to say what it does. The first gate has its own part: how it scores against our own attacks, what it stopped lately, and what isn't tested. So does the red team: which attacks on the agents held, by risk, with each answer.
- **Audit:** who did what, and when. Filters cover the kind of entry and the person, and it exports as a CSV file. Nothing in it can be edited or deleted.

### 2.11 Portfolio

Every system the organisation runs, and the plan for what changes next. It's laid out like the review page, with the decision beside the evidence:

- **The plan:** what has to be settled first, then the changes as a roadmap, left to right. Lines show what each one waits for, and it builds up in that order. A change opens beside it, with its reason, owner and date.
- **Systems:** each one's owner, lifecycle, cost and what's flagged. A missing figure says so, and is never shown as zero.
- **Findings and The planners:** what was found, in the list's own words, and each planner's progress while a plan is being made.
- **Decide:** the reviewer gives their reasons, then signs or sends it back. A signed plan is locked, and the next one signed replaces it. Earlier plans can still be read.
- **Off:** when the team is switched off, the page is gone and the server refuses its requests.

## 3. Review page

One page takes a design from start to signature. A reviewer sees it as a brief first:

- **Brief:** what the design is, what changed since the version before, and its own diagram with a numbered pin for each finding whose part is in it. Then what matters, the most serious open: why, the exact words, the standard, the suggested fix, and both sides where the AI reviewers disagree.
- **Beside it:** what the Chief reviewer suggests, and how the same gap was decided in other designs.
- **Hand over:** a reviewer gives a design they have to another reviewer, and a lead reviewer can move any design. It only goes to someone who can sign it, and never once it's decided. History lists each handover.
- **Full design, Messages and History** are the other tabs. What each agent did is in History.
- **Next for you:** once a reviewer signs, sends back or hands over a design, or signs a go-live, the page offers the next thing that needs them.
- **Signing** is a step of its own: approve, approve with conditions, request changes, or reject. Rejecting is for a design that shouldn't go ahead at all. It needs a reason and a signature like an approval, open findings don't hold it up, and the design takes no new version, unless an earlier one is still approved. The record shows beside it as it will read, and fills in as they decide.


For everyone:

- **Watch:** each agent's progress shows as it works.
- **Open:** a finding opens beside the part of the design it's about, with its level, rule and evidence. A label says whether the evidence is quoted from the design or worked out by the agent.
- **Status:** each finding is open, fixed or accepted. The reviewer can accept one, which makes an exception in their name with an end date.
- **Fixed:** the project team marks it, and the next version's review checks it (*proposed*).
- **Ask:** people can ask an agent why it raised a finding, or what would fix it. An answer never changes the finding by itself.
- **Decide:** the reviewer edits the draft, then signs it or sends the design back. The Sign button stays off while a high finding is open ([AI reviewers 4.1](ai-reviewers.md#41-levels)).
- **Stopped:** if an agent fails twice, the page says what's missing, and the Sign button stays off ([AI reviewers 2.3](ai-reviewers.md#23-failures)).

## 4. Design

The web app copies the design of travel-claims, from docs/design-system.md in [its repo](https://github.com/euginevd/travel-claims). Only the logo and the colours change.

The logo is the Doorway ([4.2](#42-logo)). The assistant has its own mark, a spiral stair seen from above: five steps for the AI reviewers around a white dot for the person. It replaces the five dots drawn in the mock-up. The steps light up once when the mark appears, a slow glow passes up them while the assistant is thinking, and the whole stair breathes while a page is loading. Nothing in it spins. It stays still for anyone who has asked for less motion.

### 4.1 Mock-up

The mock-up is the reference for building the web app. It's one HTML file, [mock-up/index.html](mock-up/index.html).

- **It settles:** the review page, the wording and how each panel behaves. The menus and first pages have changed since ([2](#2-portals-and-menus)).
- **It doesn't settle:** the data or the code. Its people, reviews and scores are made up. It's one plain page with no build tools, so don't extend its code. Its people have other names than the demo's.
- **If they disagree:** this page wins.
- **Not in it:** the three portals, sign-in, Messages, Overview, Security, connecting a rules repo for the first time, a review stopped by a failed agent, editing a draft, downloading the evidence pack, marking a finding right or wrong, the monthly budget and the Portfolio page, which is in [2.11](#211-portfolio). Build these from this page, in the same style.

### 4.2 Logo

The Doorway is a door as it's drawn on a floor plan: a white square room, with a teal door swinging open, on a dark ink tile. A design gets through only once someone signs.

This is the exact drawing, for the menu bar, the browser tab and the All portals page:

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

## 5. Go-live

For a system built from a signed design. The first page shows what's waiting for the reviewer, then every system and its stage: connect, approve, test, fix, retest, sign, live.

Each system has one review page. The evidence is in tabs, and the decision sits beside it with the one next step.

| Who | What they do there |
| --- | --- |
| Solution architect | Connects what it built, makes each fix and says so, and follows the rest. Opens it from the design's page, or from Home when it's waiting on them |
| Reviewer | Approves the test address, accepts the test plan, confirms the findings, approves the fixes and signs |

- **Suppliers** has a tab of its own, for a reviewer. It lists each one the signed design names, what's missing, the rule that asks for it and who looks after it.
- **The project team** sees its findings and fixes, not the reviewer's working.
- **Older reviews**, from before a review started with a signed design, still open. They can only be read.

## 6. Coding agent

The same review, for people using the skills:

1. **Open** the coding agent in the project's own folder, with the skills installed ([Architecture 4.1](architecture.md#41-coding-agents)).
2. **Connect** the project to its rules, once, with the `connect` command ([Architecture 5.2](architecture.md#52-rules-connection)).
3. **Ask** it to "review this design", and point it at a document or a diagram.
4. **Wait** while the code checks run, then each AI reviewer. Some tools run them together and some one after another. Either way each one starts fresh, so none sees another's answers.
5. **Read** the findings and the draft decision record, saved in a folder beside the design.
6. **Push back** on a finding, or fix the design and ask again.
7. **Sign** in the web app, which loads the draft from that folder. That takes the Container or Self-hosted option.
