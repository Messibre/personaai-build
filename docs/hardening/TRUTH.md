# How we stop invented text

## What happens to a sentence

1. It is the user's own confirmed fact, word for word. It is shown. No AI is asked.
2. Anything else goes through the code check (`lib/check/support.ts`). Every word that carries meaning must be in the cited facts, as the same word, another form of it, or a reviewed synonym. Numbers, units, "not", "helped", "up to" and who did what must match too.
   Then `lib/check/align.ts` decides: the sentence must tell one whole fact again, in the same order, to its end, with every sentence of that fact. Two whole facts may be joined with "and". Nothing may be left out, because no list of words can tell what is safe to drop: "Worked as a doctor in a TV series" is not "I worked as a doctor".
3. If the code says yes, an AI is asked about that sentence. Only a clear yes for that sentence counts.
4. If the AI cannot answer, generated text is replaced by the exact fact. Text the user typed is kept as `not_checked`.

"Confirmed by you" means the user said it is true. PersonaAI did not verify it.

## Numbers

We measured the worst case: an AI that says yes to everything. So these numbers show what the code alone stops.
No real model was measured.

| Set | Checker | False sentences kept | True sentences rejected |
|---|---|---|---|
| **Held-out set 3: 80 true, 100 false** | first checker | 86 (86.0%) | 2 (2.5%) |
| **Held-out set 3: 80 true, 100 false** | **now** | **0** | **67 (83.8%)** |
| Held-out set 2: 90 true, 104 false | first checker | 100 (96.2%) | 3 (3.3%) |
| Held-out set 2: 90 true, 104 false | third checker | 1 (1.0%) | 79 (87.8%) |
| Held-out set 1: 79 true, 98 false | first checker | 75 (76.5%) | 10 (12.7%) |
| Held-out set 1: 79 true, 98 false | second checker | 3 (3.1%) | 47 (59.5%) |
| Dev set: 284 true, 726 false | first checker | 630 (86.8%) | 16 (5.6%) |
| Dev set: 284 true, 726 false | now | 0 | 172 (60.6%) |

**The first two lines are the fair score.** Set 3 was written by someone who never saw the checker, and it was run once on the final rules. Nothing was changed after it.

Zero of 100 is not a proof. Each earlier checker also looked good until somebody tried harder: a reviewer got 32 lies past the second one and 24 of 88 past the third. Most of those left something out, so now nothing may be left out.
All held-out sets are used up. They are regression tests now (`evals/truth/heldout-*.json`). A few labels in the dev set call a shortened sentence true. The checker refuses those on purpose.

**The price is high.** More than 8 of 10 honest rewordings are refused. When that happens the exact confirmed fact is shown in its place. So a result is mostly the right facts, chosen and ordered for the job, in the user's own words. It is not polished text.
We chose this side on purpose: a refused true sentence costs style, a kept false one breaks the promise. To accept more, build a new dev set of honest rewordings first, and measure on a new held-out set.

## Run it

```
pnpm vitest run tests/check/eval.test.ts --reporter=verbose
TRUTH_EVAL_FILE=/path/to/set.json pnpm vitest run tests/check/eval.test.ts --reporter=verbose
```

## Known limits

- The code compares words and their order. It does not understand them.
- A word with two meanings can pass, because the lists of synonyms do not know the topic.
- Two facts may be joined with "and". A reader may see a link between them that no fact states.
- It reads English only.
- A fact the user confirms by mistake counts as true.

## Choices

- An imported name that nobody confirmed is shown as "Name not confirmed". Anything final must ask `nameNeedsConfirm(vault)` and stop when it is true.
- A job whose title and company are not confirmed is left out together with its facts.
- The wanted job title is never used as a line under the name. A reader would take it as the job the person has.
- A link from an import is part of the project details. It is used only after the user confirmed those details. It is not taken over when the details were confirmed before.
- A missing end date is never shown as "Present".
- A skill never proves another skill. Next.js does not prove React.
