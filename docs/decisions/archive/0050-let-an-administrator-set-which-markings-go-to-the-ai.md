# 0050. Let the operator set which markings go to the AI

**Status:** Superseded by [0088](../0088-input-checks.md), 25 December 2026. Accepted 23 December 2026. The operator has set it, not an administrator, since the roles were split on 24 December 2026

## Decision

The gate reads how a document is marked: Public, Internal, Confidential or Restricted. The operator sets the highest one that may go to the AI, for each way of reaching a model. It starts at Confidential, so only Restricted is turned away. A change goes in the audit log.

A document with no marking goes through. A lower limit counts for anything sent from then on, and is checked again before a draft goes to the AI or for review.

## Rationale

Most of a bank's designs are marked Confidential, so stopping them all would stop the work. The right limit depends on where the model runs. A bank may allow more for a model in its own region than for one outside it.
