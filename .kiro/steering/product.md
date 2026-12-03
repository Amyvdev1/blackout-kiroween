---
inclusion: always
---

# BLACKOUT — Product

## Who it is for
A person who has just hit a timeout and must say something true to someone else:
- a **relief navigator** helping a family after Hurricane Helene, holding an AI-written answer and a saved draft
  (`exhibit/verify.html`, `exhibit/answers.html`);
- an **operator** restoring a service after an outage, deciding which recovery can reopen
  (`exhibit/index.html`, `exhibit/server.html`, `exhibit/incident.html`).

## The one question
**What can I tell this family, and which record proves it?** Every screen answers it with a verdict plus the record
behind it: a dated, attributed notice passage, or a row read back from a persisted SQLite database.

## How a verdict is earned
- A claim is **supported** only when a specific record supports it. Missing evidence makes a claim **unconfirmed**,
  never denied, rejected or expired.
- "Received" and "approved" are different claims. An intake receipt proves only intake. Approval needs a decision on
  that application.
- A deadline applies to a household only when the notice in force that day covers its program and its county. A
  notice for another program, a later notice, or a county exception without dated support cannot fill a gap.
- When evidence runs out, name exactly what is missing and offer the official route. Do not guess.

## What the exercise never claims
- Real applicants, real applications, real payments or real transfers. All identifiers are synthetic.
- Government authentication, agency integration, or any status from a live system.
- Award decisions, eligibility or amounts.
- Production safety, power-loss safety or distributed exactly-once delivery.
Keep the "Historical exercise", the date and "Fictional applicant" visible wherever a verdict appears.
