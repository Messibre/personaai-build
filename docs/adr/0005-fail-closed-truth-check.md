# ADR-0005: The truth check fails closed and lives on the server

Context: the old check kept 100 of 104 held-out false sentences, kept everything when the AI was down, and publishing accepted raw text from the browser.

Decision: code compares every meaningful word with the cited facts, then an AI must say yes. No answer means no. A refused sentence is replaced by the user's exact fact. The checked draft is stored on the server with a stamp over the facts it used. Publishing takes an id and a version, never text.

Alternatives: trust the AI alone (a tricked or broken model approves lies), store a signed draft in the browser (works, but editing and reopening jobs needs server storage anyway).

Trade-offs: 79 of 90 honest held-out rewordings are refused too, so results stay close to the user's own words. English only.

Reverse this if: a new held-out set shows more than 5 in 100 false sentences kept, or users replace more than half of all exact-fact sentences by hand.
