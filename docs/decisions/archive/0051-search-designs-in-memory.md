# 0051. Search designs in memory

**Status:** Superseded by [0087](../0087-stored-designs.md), 25 December 2026. Accepted 23 December 2026.

## Decision

The words of every design are sealed by the app before they reach the database, so the database can't search them. When someone searches, the server opens the latest version of each design that person may see, looks through it, and keeps nothing afterwards. There is no search index and no second copy of the words.

The search matches words, not meaning. The assistant covers meaning: it tries other words for the same thing, and it reads each design's key facts, such as who owns it and where it runs. Every answer links to the designs it came from.

## Rationale

- **Nothing new to protect:** a search index of sealed designs is a readable copy of them. With no index, someone who gets hold of the database still can't read a design.
- **Permission comes first:** the server works out which designs the person may see before it opens any. A design they can't see is never read, so it can't be counted or hinted at.
- **Fast enough:** with 1,000 made-up designs of about 33,000 characters each, a search took under 0.8 seconds, and listing everyone's key facts took about 0.3. That was one search at a time on one small machine.
- **No other supplier:** searching by meaning needs an embedding model, which would be one more service that reads every design.

The cost is that time grows with the number of designs. At a few thousand designs, or with many people searching at once, it gets slow.

## Implications

### How a large bank would do it

This isn't built. It's the design to use once there are thousands of designs.

1. **Encrypt the whole database** with a key in the bank's own key store. The database can then read the words, and the disks and backups stay unreadable.
2. **Keep a search copy of the words** in the same PostgreSQL database: full-text search for exact words, and pgvector for meaning. Each section of a design is one row.
3. **Make the embeddings with a model hosted in Australia,** in the bank's own cloud account, so no design leaves it.
4. **Check permission inside the query,** with row-level security, so a search can't return a row the person may not see.
5. **Limit who can reach the database,** and log every read by a person. Delete the search copy when a design's text is deleted.
6. **Leave the original files sealed by the app,** as they are today.

The trade-off is that a database administrator could read the search copy. That's why access to it is limited and logged, and why arch-desk doesn't do this while it doesn't need to.
