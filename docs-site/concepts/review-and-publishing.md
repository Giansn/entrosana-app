# Review and publishing

Nothing enters the catalogue without the owner's step. This page describes the way from a proposal to a published module and who decides at each point.

## The states of a proposal

| State | Meaning |
|---|---|
| received | sent in, address not yet confirmed; deleted after 7 days if it stays so |
| confirmed | the address was confirmed, or the sender was signed in; waits for review |
| reviewing | the team has opened it |
| admitted | accepted, not yet in the catalogue |
| published | in the catalogue under the submitter's name |
| rejected | declined, with the reason |
| withdrawn | taken back by the submitter while it was open |

## Who decides what

- **Take into review, admit, reject:** a reviewer or the owner, always with a reason of at least three characters. When a proposal is admitted or rejected, the reason goes to the submitter by mail. The reason for taking it into review stands on its status page only.
- **Publish:** the owner alone. Admit and publish is one step for the owner, so a published module appears at once.
- **Take back:** the owner alone, with a reason that goes to the submitter by mail. The module leaves the catalogue, and its points and contributor list go with it; the proposal returns to *admitted*.
- **Withdraw:** the submitter, as long as the proposal is open.

## The gate before publishing

Publishing runs a set of checks and refuses if one fails: the submitter has a name, the submitter is a contributor, area and title are set, the summary is there, and file links are well formed. The review page and the console show the list.

## What publishing does

- Writes the module into the catalogue file, which lives in the code repository.
- Adds a line to the record trail with the owner's account number. The reason stays with the proposal, not in the trail.
- Makes the submitter the first contributor of the module.
- Mails the submitter, with the reason.

> **Owner:** Reviewers see the queue and can take a proposal into review, admit it or reject it. The publish and take-back options appear only for the owner, in the review page and in the console.
