# What is kept, and for how long

Many things the entrosana platform stores have a deletion date; where there is none, the table says so. The record chain is kept permanently, and the reason is on the [record trail](/concepts/record-trail) page.

| What | Stored | For how long |
|---|---|---|
| Account | e-mail address, time of registration, a hashed token per signed-in device with the time of sign-in and of last use | until you erase it, except its number and a few times (registration, confirmation, our notice about an unused account); a device token 30 days, removed seven days after that; unconfirmed addresses 7 days |
| Profile | what you add: name, organisation, role, line, biography, place, contact, website, languages, picture | until you change or erase it |
| Journal | your entries, public or private | until you delete them or the account |
| Portfolio, links, works and papers | the address of your portfolio, what you list for your public page, which sections it shows in which order, and whether it presents a person or an organisation | until you change or erase it |
| Hold by the team | since when, the reason in the team's words, and when the letter with it went out | until the team lifts the hold or you erase your account |
| Files | the files you upload, with title and public flag | until you delete them; deleted files leave the nightly archive after about seven weeks at most; for older copies see «Backups» |
| Proposals, never confirmed | name, address, title, area, the text, links to files you host elsewhere | 7 days |
| Proposals, confirmed and waiting for a decision | the same | no deletion date; you can withdraw or delete one on its status page |
| Proposals, accepted | the same, and the reason given with the latest decision | no deletion date; kept while the proposal is accepted or its module is in the catalogue |
| Proposals, rejected or withdrawn | the same; for a rejected one also the reason | no deletion date; you can delete them on the status page |
| Applications | the text you write to become a contributor | 24 months after the decision; one that waits for a decision has no date, it stays until it is decided or you erase your account |
| Requests and reports | name, address, organisation, kind, text | 180 days |
| Invitations | the address you invite and your message | unanswered ones 180 days; an accepted one has no date, it stays until you erase your account, and if the person you invited erases theirs, their address is taken out of it |
| Services | name, kind, a description, a category and a place, and the latest result; for a heartbeat a hash of its secret address and the last status it sent; for a check the address to check | until you remove them or erase your account |
| Points | your account number, the module and the time | until you take the point back, the module leaves the catalogue or you erase your account |
| Sign-in and confirmation links | the address the link was sent to, a hash of the link, its purpose and expiry, the name typed into the form if there was one, and for a proposal's link the number of the proposal | 20 minutes for sign-in, one hour for a confirmation, seven days for an invitation; removed seven days after use or expiry |
| Request log of the platform | IP address, path, status, duration, account number when signed in | 14 days |
| Visit log of the web server | time, host, IP address, method, path, status, size, referring page, browser identification, country code and duration; path and referring page without the query since 27 December 2026 | 52 days |
| Error log of the web server | time, IP address and the full address of a request that ended in a server error | 52 days |
| Record chain | account numbers, times, kinds, short texts, a truncated hash of an address where a link or an invitation was sent, and the web address of a published module, which is formed from its title. Lines written since 1 November 2026 hold no names, addresses or texts of the people who use the platform; older lines can also hold the title of a proposal, the reason given for a decision or the name of a watched service, and lines from the platform's setup in September 2026 name the operator's own address | permanently |
| Copies on the server | every night a copy of the database, and another one before each new version of the platform, both unencrypted | the nightly copy until the next night, the other one about a week |
| Backups | every night the database and the account files, encrypted (AES-256) by one of our own computers in Switzerland and kept in a private archive at GitHub, Inc. (USA), which cannot read it; the most recent copy of the database, an older copy of the account files and a few more older copies also lie unencrypted on a laptop of ours and on an external disk in Switzerland; encrypted copies from autumn 2026 also lie with us and at Proton Drive (Proton AG, Switzerland) | the archive reaches back about seven weeks at most; GitHub and the computer of ours that writes the archive may keep removed versions longer, still encrypted. The older copies have no deletion period yet, and what you delete can still be in them |

Erasing your account removes your proposals as well, except published modules you chose to keep. If such a module is later taken out of the catalogue, its proposal is deleted too, and with the last of these proposals your name in our database. If a module of yours was published, your name stays in the public history of the catalogue at GitHub.

What is kept in your browser: your projects, the board's record trail, your sign-in token with your name, e-mail address and standing, the numbers of the proposals you sent from it, a copy of the page texts in your language, and your settings: theme, language, which parts of a menu or a list are open, the area you last opened on the Modules page, and how many services you watch; and, if you have used «Sign out and clear this browser», the time of it. The token goes with each request while you are signed in; the rest stays there. If you entered services to watch up to 10 September 2026, those entries stay there until you move them to your account, discard them or clear this browser; anyone who signs in with this browser sees them. The record trail lists the pages and projects you opened and the steps you ticked, moved or reopened, with their wording. It stays in the browser after you sign out, and the next person who signs in there can see it; **Sign out and clear this browser** on your account page removes it and everything else named here except that time, and so does clearing the browser's site data, which removes the time too. The platform uses that time only to recognise a page from before the clearing when somebody goes back to it, and loads such a page afresh; the time is not sent to us.

## Dormant accounts

No sign-in for 24 months brings a notice by mail; three months later without a sign-in the account is erased like a self-erasure; for its modules, the choice shown on the status page applies. The three months count from a notice that went out: if the letter cannot be sent, the platform tries again every six hours and erases nothing until then.
