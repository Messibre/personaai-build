# How we stop invented text

## What happens to a sentence

1. It is the user's own confirmed fact, word for word. It is shown. No AI is asked.
2. Anything else goes through the code check (`lib/check/support.ts`). Every word that carries meaning must be in the cited facts, as the same word, another form of it, or a reviewed synonym. Numbers, units, "not", "helped", "up to" and who did what must match too.
3. If the code says yes, an AI is asked about that sentence. Only a clear yes for that sentence counts.
4. If the AI cannot answer, generated text is replaced by the exact fact. Text the user typed is kept as `not_checked`.

"Confirmed by you" means the user said it is true. PersonaAI did not verify it.

## Numbers

We measured the worst case: an AI that says yes to everything. So these numbers show what the code alone stops.
No real model was measured.

| Set | Checker | False sentences kept | True sentences rejected |
|---|---|---|---|
| Dev set: 217 true, 403 false | old | 330 (81.9%) | 13 (6.0%) |
| Dev set: 217 true, 403 false | new | 0 | 34 (15.7%) |
| Held-out set: 79 true, 98 false | old | 75 (76.5%) | 10 (12.7%) |
| Held-out set: 79 true, 98 false | new | **3 (3.1%)** | **47 (59.5%)** |

**The zero is not a promise.** The rules were changed until the dev set passed, so it is a regression test and not a fair score.
A fairer sign is how new sentences did the first time they were tried, before any rule was changed for them.
We wrote four such rounds: 15 of 313 false sentences got through (4.8%), and about 53 of 140 true ones were rejected (38%).
The same author wrote the rules and those rounds, so an outside set may do worse.
The held-out set was written by someone else, was never shown to the author of the rules, and was run once. No rule was changed after it.

The three false sentences that got through the code:

- "I managed payroll at Orrin Logistics." (another employer)
- "I built a quiz app and a tax calculator, both in Flutter." (two facts mixed)
- "I led a team of 25 at Quenby Mills." (two facts mixed)

All three mix words from different facts. For these the AI check is the only guard, and it was not measured with a real model.
The set is now used up (`evals/truth/heldout.json`). Write a new one before the next fair score.

More than half of the honest rewordings are rejected. That is a real cost in style: when we write for a job, the exact confirmed fact is shown in place of a rejected sentence, so results read closer to the user's own words than to polished text.

## Run it

```
pnpm vitest run tests/check/eval.test.ts --reporter=verbose
TRUTH_EVAL_FILE=/path/to/set.json pnpm vitest run tests/check/eval.test.ts --reporter=verbose
```

## Known limits

- The code compares words. It does not understand them. A false sentence made only of words from the facts, in an order no rule knows, can pass the code. Then only the AI check is left.
- It reads English only.
- A fact the user confirms by mistake counts as true.

## Choices

- An imported name that nobody confirmed is shown as "Name not confirmed". Anything final must ask `nameNeedsConfirm(vault)` and stop when it is true.
- A job whose title and company are not confirmed is left out together with its facts.
- The wanted job title may stand in the tagline as a label. Next to an employer it is removed, because it would read as a past job.
- A skill never proves another skill. Next.js does not prove React.
