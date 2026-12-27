# Review and publishing

Nothing enters the catalogue without the owner's step. This page describes the way from a proposal to a published module and who decides at each point.

## The states of a proposal

| State | Meaning |
|---|---|
| received | sent in, address not yet confirmed; deleted after 7 days if it stays so |
| confirmed | the address was confirmed, or the sender was signed in; waits for review |
| reviewing | the team has taken it into review |
| admitted | accepted, not in the catalogue |
| published | in the catalogue under the submitter's name |
| rejected | declined, with the reason |
| withdrawn | the submitter withdrew it before a decision |

## Who decides what

- **Take into review:** a reviewer or the owner. It is a step, not a decision: it needs no reason, and no mail goes out.
- **Admit, reject:** a reviewer or the owner, always with a reason of at least three characters. It goes to the submitter by mail.
- **Publish:** the owner alone. Admit and publish is one step for the owner, so a published module appears at once.
- **Take back:** the owner alone, with a reason that goes to the submitter by mail. The module leaves the catalogue. Its page with all later changes to the text, its points and its contributor list go with it; the proposal returns to *admitted*, as it was sent.
- **Withdraw:** the submitter, as long as the proposal is open.

## The gate before publishing

Publishing runs a set of checks and refuses if one fails: the submitter has a name, the submitter is a contributor, area and title are set, the proposal has at least 40 characters, and links to files begin with https://. The review page and the console show what is still missing.

## What publishing does

- Writes the module into the catalogue file, which lives in the code repository.
- Adds a line to the platform's record with the owner's account number, or two when the proposal is admitted in the same step. The reason stays with the proposal, not in the record.
- Makes the submitter the first contributor of the module.
- Mails the submitter, with the reason.

> **Owner:** Reviewers see the queue and can take a proposal into review, admit it or reject it. The publish and take-back options appear only for the owner, in the review page and in the console.
