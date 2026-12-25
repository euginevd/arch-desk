# 014. Web app

**Status:** Accepted, 25 December 2026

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
- **Demo:** what only a demo has, such as its [one-click users](004-identity.md#demo-users), is missing from a real install, and the product's own pages don't call themselves a demo or a test.

## Rationale

- The design and the assistant already work in travel-claims, so there's less to work out.
- The logo shows what arch-desk does: a design gets through only once someone signs.
- Designs come with diagrams and long documents that are hard to read on a small screen.
- Every design, finding and decision on screen went through the real workflow.

## Implications

- Setup asks for the company's name and logo first.
- An example design has to go through the whole workflow like any other.

## Review

Look at this again if people often use it on a phone.

The look is in [Experience 4](../experience.md#4-design).
