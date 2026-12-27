# ADR-0004: A private link and a cookie, still no accounts

Context: the vault id in `?id=` was the only password. It reached browser history, server logs, analytics and screenshots.

Decision: the server makes a 256-bit secret. The link holds it after `#`, which browsers do not send. `/open` removes it from the address bar and exchanges it once for an httpOnly, SameSite=Strict cookie that lasts 30 days. Only hashes are stored. A link can be replaced, which ends every session. Old ids still open and are moved.

Alternatives: accounts with email (more personal data, a mail service), passkeys (no way back on a lost device), a cookie without a link (work is lost with the browser).

Trade-offs: whoever has the link has everything, and nobody can recover a lost one. Old links reach the server log one last time.

Reverse this if: more than 5 in 100 returning people ask for help with a lost link in one month.
