# The feedback loop: from what visitors say to a merged change, and back

Coherence Vault improves fastest when every piece of feedback reaches the people who can act on it, with enough context to
act, and when each change is checked against the numbers that prompted it. This page describes that loop. It is the
same loop for Qublitz, so one weekly routine covers both sites.

**Feedback is collected where it happens, ranked once a week, turned into pull requests, and measured afterwards.**

## 1. Collect, with context

Every page ends with a small strip that asks "Was this page useful?" (`web/feedback.js`).

* **Yes or No** is an anonymous usage count for that page (`helpful_yes`, `helpful_no`), sent like every other count
  and listed on the [privacy page](https://mvwf.github.io/MARQUIS_Q_VAULT/#/privacy). Nothing typed is sent.
* **Suggest a change** opens the public Feedback issue form with the page's own link (its filters and selection), the
  site's commit and the screen size already filled in. As a result a report says exactly what the visitor saw.
* **Email** is offered beside it, for people without a GitHub account and for private feedback.
* **A page that fails to draw** shows a prefilled bug report instead, and any script error counts as `js_error` for
  that page. The error message never leaves the browser.

The other channels stay as they are. A wrong number goes through "Report a data problem", a missing paper through
"Suggest a paper", and the predict-first and quiz questions count right and wrong answers per question.

## 2. Rank, once a week

`scripts/feedback_digest.py` reads the usage collector's summary, the open issues and the improvements log, and
writes one ranked list. The [feedback-digest workflow](../.github/workflows/feedback-digest.yml) runs it every Monday
and rewrites the body of a single open issue labelled `feedback-digest`, so the digest never piles up. It can also be
run by hand from the Actions tab, or locally.

```bash
python scripts/feedback_digest.py --days 30            # markdown to the terminal
python scripts/test_feedback_digest.py                 # the ranking rules, checked on made-up data
```

The rules follow the dashboard of Qublitz (`web/outreach/insights.js`). A flag fires only once enough people were
measured, and flags are ranked by impact, the number of people measured times how far past the threshold the value
is. Issues come before counts, because someone took the time to write them, and an unanswered issue climbs one point
per week.

| Flag | Fires when |
|---|---|
| Data problem, record fix, bug | An open issue with that label |
| Feedback | An open feedback issue, higher the longer it waits for a reply |
| Script error | Any `js_error` on a page |
| Page not useful | At least 40 % No, with 5 or more votes |
| Hard question | Under 50 % right, with 10 or more answers |

## 3. Act, in small pull requests

In Claude Code, `/improve` reads this week's digests for Coherence Vault and Qublitz, proposes the few changes most likely to
help, and after a yes makes each one as its own branch and pull request. Each pull request body starts with
`Feedback:` and the issue or flag it answers, and adds one entry to the improvements log. The PI reviews and merges as
usual. Without Claude Code the same steps work by hand.

## 4. Close the loop

`web/improvements.json` lists each change made because of feedback.

```json
{"date": "2026-11-17", "page": "timeline", "change": "Said in the first line what a milestone is.", "because": "6 of 9 votes said not useful (digest 2026-11-16).", "pr": "#101", "feedback": "#99"}
```

The next digests show the change, so the votes, errors or right-answer rates before and after it can be compared. The
person who wrote the issue gets a reply that links the merged pull request, then the issue is closed.

**A change is finished when the number that prompted it has moved, or when the visitor who asked has their answer.**
