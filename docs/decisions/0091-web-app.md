# 0091. Web app

**Status:** Accepted, 25 December 2026

Replaces [0026](archive/0026-copy-the-travel-claims-design.md), [0027](archive/0027-use-the-doorway-logo.md), [0035](archive/0035-copy-the-travel-claims-assistant.md), [0056](archive/0056-put-the-companys-brand-first.md), [0058](archive/0058-design-for-desktop-first.md), [0069](archive/0069-show-nothing-as-finished-early.md), [0073](archive/0073-make-every-page-read-as-the-real-thing.md) and [0074](archive/0074-start-a-new-install-empty.md).

## Context

People read long designs and sign decisions in the web app. It has to feel like their company's own tool, and they have to trust what it shows.

## Risks

Someone relies on a page that shows made-up data, or work that isn't finished.

## Decision

The web app copies travel-claims' design and its assistant, with its own colours and the Doorway logo.

- **Brand:** after sign-in, the company's name and logo are on every page, template and download. arch-desk's own name stays on the sign-in page, in the footer and on what the software did by itself.
- **Screens:** designed for a desktop first, and every page still has to work on a phone.
- **Honest progress:** nothing looks finished before it is, animations included.
- **A new install:** it starts empty, with no sample data.
- **Demo:** what only a demo has, such as **Continue as Sam**, is missing from a real install, and the product's own pages don't call themselves a demo or a test.

## Rationale

- The design and the assistant already work, so there's less to work out.
- The logo shows what arch-desk does: a design gets through only once someone signs.
- Designs come with diagrams and long documents that are hard to read on a small screen.
- Every design, finding and decision on screen really happened.

## Implications

- Setup asks for the company's name and logo first.
- An example design has to go through the whole workflow like any other.
- The logo hasn't been checked against other companies' trade marks yet.

## Review

Look at this again if people often use it on a phone.

The look is in [Experience 4](../experience.md#4-design).
