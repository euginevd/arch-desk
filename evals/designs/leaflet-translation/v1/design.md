# Leaflet translation drafts

## Summary

We publish about 30 public leaflets a year, on things like saving water and what to do in a flood. Each one goes into nine languages. An agency does that now, and it takes three weeks. In last year's floods the translated leaflet came out after the water had gone down.

This design uses an AI model to write the first draft of each translation. A qualified translator then corrects it and signs it off. Nothing is published until they do. We expect to have a leaflet out in nine languages within three days.

The communications team, seven people, uses it, along with 11 translators on contract.

## Diagram

```mermaid
flowchart LR
  subgraph Internet
    T["Contract translator"]
  end
  subgraph Home region
    C["Communications staff"]
    W["Shared gateway"]
    L["Leaflet service"]
    D[("Leaflet store")]
    G["Shared model gateway"]
    M["Approved model, Sydney"]
    P["Public website"]
  end
  C -->|finished English leaflet| L
  L -->|leaflet text| G
  G -->|leaflet text| M
  M -->|draft translation| G
  G -->|draft translation| L
  L -->|versions| D
  T -->|corrects and signs off| W
  W -->|signed-in request| L
  L -->|signed-off leaflet| P
```

Staff add the English text. The model drafts, the translator corrects and signs off, and only then can the leaflet go on the website.

## Data

| Data | How sensitive | Owner | Where it is kept |
| --- | --- | --- | --- |
| English leaflets and translations | Public once out, internal before that | Head of communications | Leaflet store, Sydney |
| Translator names, emails and languages | Personal | Head of communications | Leaflet store, Sydney |
| Who signed off each version | Internal | Head of communications | Leaflet store, Sydney |

Leaflets have no customer data. Only the leaflet's text goes to the model. Translator details do not. The model runs in Sydney all the same, because the gateway sends everything there.

Translators are contractors and not customers, so the leaflet store is the main copy of their details.

## Systems

- **Leaflet service and store:** new.
- **Shared model gateway:** the only way to a model. The one we use is on the approved list.
- **Shared gateway:** translators reach the service through it.
- **Public website:** already in place. The leaflet service adds a finished file through the website's published interface.
- **Shared notification service:** tells a translator that a draft is ready.
- **Single sign-on, key service, secret store and log store:** used as they are. Contract translators have guest accounts in single sign-on.

## 1. Requirements

| Id | Requirement | How it is met |
| --- | --- | --- |
| R1 | Nine drafts within one hour of the English text | Each takes under 3 minutes, one after another, so 27 minutes at most |
| R2 | A leaflet out in nine languages within three days | Translators are booked for a one-day turnaround, with a day spare |
| R3 | No translation goes out without a sign-off | The publish step checks for a sign-off on that exact version |
| R4 | Back within one working day if it fails | A restore took 2 hours in testing |

## 2. Options

| Option | For | Against |
| --- | --- | --- |
| Keep the agency | Good quality, no work for us | Three weeks, and $64,000 a year |
| Staff who speak the language | Free | Not qualified, and not fair to ask |
| Model draft with a translator (chosen) | Days, not weeks | We have to run a service |
| Model alone | Minutes | A wrong word in flood advice could hurt someone |

We chose the third for its speed. We looked hard at the last one and ruled it out. In the trial, the translators changed something in 7 out of 10 drafts, and two of those changes were about safety.

We gave up the agency's page layout. Translated leaflets will use one plain layout, which the languages that read from right to left also need.

## 3. How a draft is made

The leaflet's text is marked as data when it goes to the model, even though our own staff wrote it. The model has no tools and returns only text. Code checks that every phone number and web address in the draft matches the English one, and shows the translator any that do not.

A list of 200 fixed terms, such as the name of the flood warning levels, goes along with each request. The translators own the list.

## 4. Sign-off

The translator sees the English and the draft side by side. They correct it and press sign off. Their name, the time and the version are saved. If anyone changes a word after that, the sign-off is gone and the translator has to look again.

A translator can also refuse a draft and start from nothing. That happened twice in the trial, both times with the same language. We now send that language to the translator without a draft.

## 5. Running it

- **Sign-in:** everyone uses single sign-on with a second factor. A translator sees only their own languages.
- **Accounts:** the draft step and the publish step have separate service accounts. The draft step cannot publish.
- **Encryption:** the store and its backups use keys from the key service, changed yearly. Every connection uses TLS. Secrets are in the secret store.
- **Logs:** sign-ins, edits, sign-offs and administrator actions go to the central log store in Sydney for 18 months, and cannot be changed there.
- **Backups:** nightly, kept in Sydney. We can lose one day of edits.
- **Restore test:** the digital services lead does one every June, and compares it with R4 and the one-day limit.
- **Cost:** $52,000 to build. Running costs are $6,000 a year for the service, $300 for model calls at 270 drafts, and $29,000 for translators. The communications budget pays, and it is less than the agency costs now.
