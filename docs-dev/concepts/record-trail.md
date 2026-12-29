# Record trail

The entrosana platform keeps two chains of records. One is yours, in your browser; one is the platform's, on the server. Both are hash chains: every entry carries the hash of the one before. If an entry is altered later, or taken out of the middle, the chain no longer holds.

## Your trail, in the browser

Each step on a board is an entry: a card ticked, reopened or moved to another lane. So is each page you open, and a project you open from a checklist. Without an account the list lasts only while you stay on the page; signed in, it stays in this browser. Open **Record trail** in the rail (the group is folded until you open it): **All records** and **Today** list the entries; **Verify chain** recomputes the hashes and tells you whether the chain holds; **Export trail** downloads the list as a Markdown file. Nothing of it reaches the platform, not even with a proposal.

## The platform's chain, on the server

Every important step of the platform is a line: a sign-in link requested, an address confirmed, a proposal received, a decision, a publication, a role granted, a service added, a file uploaded. Each line holds the time, the kind, the account number of who did it, the resource, and a short text. Lines written since 1 November 2026 hold no names, addresses or texts of the people who use the platform: only account numbers, a truncated hash of an address where a link or an invitation was sent, and the web address of a published module, which is formed from its title. Older lines can also hold the title of a proposal, the reason given for a decision or the name of a watched service, and lines from the platform's setup in September 2026 name our own e-mail address and two invented test addresses. A mail that could not be sent leaves only the kind of failure in its line: the class of the error and the mail server's code. Should something that looks like an e-mail address reach a line all the same, it is replaced by `<address>` before the line is written.

`GET /api/audit/verify` recomputes the whole chain and answers whether it holds and how long it is. Only the team (reviewers and the owner) may call it.

## Why it is kept for good

With the chain the team can check whether the history of a module was changed later: who proposed it, who decided, who published, and when. That is why the platform keeps it permanently; the privacy statement says so too.

## What erasure leaves

When an account is erased, its lines stay in the chain, with the account number and a truncated hash of its e-mail address; some hold more, for example the title of a proposal from before November 2026. If the person chose to keep their name on a published module, the name stays on the module, not in the chain.
