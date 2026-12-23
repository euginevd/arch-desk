---
id: STD-908
name: AI uses approved models and treats outside text as data
owner: Head of security
type: standard
strength: must
---

AI features use only models on the approved list, through the shared model gateway.

Text from outside, such as an email, an upload or a web page, reaches the model marked as data. Code outside the model limits what an agent can do, so text it reads cannot give it new powers.

Why: an unknown model may keep the data, and text from a stranger can carry instructions.  
Passes: the design names an approved model, marks each upload as data, and checks every agent action in code.  
Fails: an agent reads customer emails and can issue refunds, with only its prompt to stop it.
