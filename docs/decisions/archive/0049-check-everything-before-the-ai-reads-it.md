# 0049. Check everything before the AI reads it

**Status:** Superseded by [0088](../0088-input-checks.md), 25 December 2026. Accepted 23 December 2026. The details below are *proposed*

## Decision

Everything a person uploads or types goes through one gate before a model reads it. It's plain code and calls no model. It looks for unsafe files, words aimed at the AI, passwords and keys, people's details, and confidential markings.

A stop comes with a reason. In a draft, the person takes the words out or says it's a false alarm. That goes on record, and the architect who signs sees any words aimed at the AI that were kept. Typed words and designs sent straight in are turned away.

We attack the gate ourselves, with made-up attacks and ordinary documents. The score is on the Security page, with what got through and what wasn't tested.

## Rationale

A model can't be trusted to spot what's fooling it, and by the time it has read a password it's too late. Code gives the same answer every time, costs nothing, and sends nothing out to be checked.

## Implications

### What it can't do

It knows shapes, so new wording often gets past. It stopped 11 of the 24 attacks it was never changed for. That's why it's only the first layer: designs still reach the model marked as data, code still checks every answer, and a person still signs. A second check by a small model is *proposed*, once the paid attacks have been run. It isn't a virus scanner, and it can't read words in a picture.
