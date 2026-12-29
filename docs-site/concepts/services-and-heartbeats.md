# Services and heartbeats

You have things that must keep running: a school server, a shared folder, a backup that runs at night, an MCP server your assistant uses. The Running services page keeps your list of them and shows a dot for each: green when it answered, amber when something is wrong, an empty ring while the entrosana platform has not heard from it yet, or does not check it at present. The platform does the checking. It sends no message when something is down, so look at the page from time to time.

## Two directions

**The platform checks your service.** You give the platform an address of yours and it tries it on a fixed rhythm. At present this direction is for the platform's team, the owner and the reviewers; the other direction, the heartbeat, works for every account. Four kinds:

| Kind | What you give | What the platform does |
|---|---|---|
| address | a web address, `https://…` | opens it and expects an answer below 400 |
| MCP | the streamable HTTP endpoint of an MCP server | sends `initialize` and `tools/list` and counts the tools; a server behind a key shows as «needs sign-in» |
| port | `host:port` | checks that the port answers |
| certificate | a host name | reads the TLS certificate; the dot turns amber two weeks before it expires |

**Your service reports to the platform.** For things the platform cannot reach itself: a machine inside your network, a cron job, a backup script. The platform gives you a secret web address. Your job calls it every time it runs. While the calls keep coming, the dot stays green. When they stop for longer than the interval, it turns amber, and the list says «late»; after twice the interval it says «silent». This is a heartbeat.

## Rhythm

Every 5 or 15 minutes, every hour, every 4 hours, once a day. For a check, this is how often the platform tries. For a heartbeat, this is how often a call must arrive.

## What is checked from where

The platform checks from its server in Switzerland. Addresses inside private networks, such as 10.x, 192.168.x, `.local` and tailnet names, are refused for everyone except the owner of the platform, whose machine sits in such a network. That is looked at before every check, not only when you add the service, and again for every redirect an address answers with: a name that later points into a private network gets an amber dot, with the reason.

## Who sees what

You see your list, and so does the platform's team: the owner and the reviewers can read every account's services with the full address a check goes to, so leave passwords and keys out of an address. Nobody else sees them. The list is not public, and what it answers to you shows name, category and result. The owner also sees the services of the platform's own machine in the same list, read from the machine every ten minutes.

## Limits

Up to 30 services per account. A heartbeat address accepts 600 calls an hour. «check now» runs 60 times an hour, for an account the checks are open to.
