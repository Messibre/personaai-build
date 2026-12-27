# ADR-0006: One Vercel project for each job page

Context: all jobs of a vault shared one project, so publishing for job B replaced the page employer A had.

Decision: each job gets its own project with a random name part. The app opens the public address and looks for its own build mark before it says "Live". Old projects are never published to again, but can be listed and removed.

Alternatives: one project with a path per job (one takedown hits all jobs), our own hosting (user content on the app's own domain).

Trade-offs: more projects on the owner's Vercel account. A separate team for them is strongly advised.

Reverse this if: the account passes 80% of its Vercel project limit.
