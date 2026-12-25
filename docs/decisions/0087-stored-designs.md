# 0087. Stored designs

**Status:** Accepted, 25 December 2026

Replaces [0051](archive/0051-search-designs-in-memory.md) and [0064](archive/0064-encrypt-designs-when-stored.md).

## Context

Designs show how an organisation's systems work and where they're weak. A bank expects them to be encrypted, and people still need to search them.

## Risks

Someone who gets hold of the database or a backup reads every design.

## Decision

The app encrypts every design before it reaches the database. To search, the server opens the latest version of each design that person may see, looks through it and keeps nothing afterwards.

The search matches words. The assistant covers meaning: it tries other words for the same thing, and links to the designs its answer came from.

## Rationale

- There's no readable copy to protect.
- The server checks what a person may see before it opens anything, so a design they can't see is never hinted at.
- It's fast enough. With 1,000 made-up designs, a search took under 0.8 seconds, one at a time on one small machine.

## Alternatives

- **A search index in the database:** it's a readable copy of every design.
- **Searching by meaning:** it needs an embedding model, which is one more service that reads every design.

## Implications

- Search gets slower as designs are added, and with many people searching at once.
- If the key is lost, the designs can't be read.

## Review

Look at this again at a few thousand designs, or when search feels slow. [Architecture 5.3](../architecture.md#53-search-at-a-large-bank) has the design to use then.
