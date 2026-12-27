# How we stop invented text

## What happens to a sentence

1. It is the user's own confirmed fact, word for word. It is shown. No AI is asked.
2. Anything else goes through the code check (`lib/check/support.ts`). Every word that carries meaning must be in the cited facts, as the same word, another form of it, or a reviewed synonym. Numbers, units, "not", "helped", "up to" and who did what must match too.
   Then `lib/check/align.ts` decides: the sentence must be one sentence of one fact, told in the same order, with the same main verb and object. Only a few omissions are allowed, such as describing words, items of a list, or the end of the sentence. What is unclear is refused.
3. If the code says yes, an AI is asked about that sentence. Only a clear yes for that sentence counts.
4. If the AI cannot answer, generated text is replaced by the exact fact. Text the user typed is kept as `not_checked`.

"Confirmed by you" means the user said it is true. PersonaAI did not verify it.

## Numbers

We measured the worst case: an AI that says yes to everything. So these numbers show what the code alone stops.
No real model was measured.

| Set | Checker | False sentences kept | True sentences rejected |
|---|---|---|---|
| Dev set: 284 true, 726 false | first checker | 630 (86.8%) | 16 (5.6%) |
| Dev set: 284 true, 726 false | second checker | 130 (17.9%) | 39 (13.7%) |
| Dev set: 284 true, 726 false | now | 0 | 130 (45.8%) |
| Held-out set 1: 79 true, 98 false | first checker | 75 (76.5%) | 10 (12.7%) |
| Held-out set 1: 79 true, 98 false | second checker | 3 (3.1%) | 47 (59.5%) |
| Held-out set 2: 90 true, 104 false | first checker | 100 (96.2%) | 3 (3.3%) |
| **Held-out set 2: 90 true, 104 false** | **now** | **1 (1.0%)** | **79 (87.8%)** |

**The zero is not a promise.** The rules were changed until the dev set passed, so it is a regression test and not a fair score.
The second checker shows why: it also had zero on its own dev set and 3.1% on the held-out set. A reviewer then wrote 32 lies against it, and all 32 got through.

A fairer sign is how new sentences did the first time they were tried. For the checker as it is now we wrote two rounds that try to break it.
3 of 291 false sentences got through (1.0%), and 8 of 67 true ones were rejected (11.9%). The rules were then changed for those three.
Three labels in these rounds were corrected after the run, because the sentences were true ("The company grew by 40%").
Most true sentences in these rounds stay close to the fact. Freer rewordings are rejected far more often: 123 of 217 in the older part of the dev set (57%).
The same author wrote the rules and the rounds, so an outside set may do worse.

**The last line is the fair score.** Held-out set 2 was written for the checker as it is now, by the reviewer, who did not write the rules and did not look at them again. They had read the earlier rules during the review.
It was run once. One lie got through: "stopped the leak only in the lab" was told as "stopped the leak". Words like "only" must now stay, and that is the only change made after the run. No rule was changed to accept more of its true sentences.
Both held-out sets are used up. They are now regression tests (`evals/truth/heldout-1.json`, `heldout-2.json`).

**The price is high.** Almost 9 of 10 honest rewordings are refused. When that happens the exact confirmed fact is shown in its place. So a result is mostly the right facts, chosen and ordered for the job, in the user's own words. It is not polished text.
We chose this side on purpose: a refused true sentence costs style, a kept false one breaks the promise. To accept more, build a new dev set of honest rewordings first, and measure on a new held-out set.

## Run it

```
pnpm vitest run tests/check/eval.test.ts --reporter=verbose
TRUTH_EVAL_FILE=/path/to/set.json pnpm vitest run tests/check/eval.test.ts --reporter=verbose
```

## Known limits

- The code compares words and their order. It does not understand them. What it lets through can still leave something out: "Built a boat that sank" may be told as "I built a boat".
- A word with two meanings can pass, because the lists of synonyms do not know the topic.
- Two facts may be joined with "and". A reader may see a link between them that no fact states.
- It reads English only.
- A fact the user confirms by mistake counts as true.

## Choices

- An imported name that nobody confirmed is shown as "Name not confirmed". Anything final must ask `nameNeedsConfirm(vault)` and stop when it is true.
- A job whose title and company are not confirmed is left out together with its facts.
- The wanted job title may stand in the tagline as a label. It must be made of plain words for a job, because the browser sends it. A company, a prize or a rank in it makes it unusable. Next to an employer, or with "I am", the tagline is removed.
- A link from an import is part of the project details. It is used only after the user confirmed those details. It is not taken over when the details were confirmed before.
- A missing end date is never shown as "Present".
- A skill never proves another skill. Next.js does not prove React.
