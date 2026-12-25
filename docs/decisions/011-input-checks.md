# 011. Input checks

**Status:** Accepted, 25 December 2026

## Context

People upload and type things that go to an AI model. They can hold passwords, personal details, or words meant to trick the model.

## Risks

A secret or a document that's too sensitive reaches the model, or planted words change a review.

## Decision

Everything a person uploads or types goes through one gate before a model reads it. The gate is plain code and calls no model.

- **What it looks for:** unsafe files, words aimed at the AI, passwords and keys, people's details, and confidential markings.
- **A stop:** it gives a reason. In a draft, the person takes the words out or says it's a false alarm, and that goes on record. Typed words and designs sent straight in are turned away.
- **Words aimed at the AI that were kept:** the reviewer who signs sees them.
- **Markings:** an admin sets the highest one that may go to the AI, for each way of reaching a model. It starts at Confidential, so only Restricted is turned away.
- **Testing:** we attack the gate ourselves, and the score is on the Security page.

## Rationale

- A model can't be trusted to spot what's fooling it, and once it has read a password it's too late.
- Code gives the same answer every time, costs nothing and sends nothing out.
- Most of a bank's designs are marked Confidential, so stopping them all would stop the work.

## Implications

- New wording often gets past. It's only the first layer.
- Designs still reach the model marked as data, code checks every answer, and a person signs.
- A document with no marking goes through.
- It isn't a virus scanner, and it can't read words in a picture.

## Review

Look at this again if an attack gets past the gate and a real model obeys it. A second check by a small model is the first thing to try.

The attacks and scores are in [Testing 6](../testing.md#6-red-team).
