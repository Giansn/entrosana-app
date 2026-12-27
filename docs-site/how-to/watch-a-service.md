# Watch a service

Let the entrosana platform call your service at a fixed interval and show in the list whether it answered.

> **Note:** At present, checks that connect from the platform's server are for the platform's team. A heartbeat works for every account, see [Report with a heartbeat](/how-to/report-with-a-heartbeat). If your account is not on the team, the form offers the heartbeat only, and a check you added earlier rests: the list says «Not checked at present» for it.

## Steps

1. Sign in and open [entrosana.app/services](https://entrosana.app/services).
2. Press **+ Add a service** and give it a name. The name is the only field that is always required.
3. Under **Who calls whom**, keep **The platform checks my service**.
4. Choose **How it is checked**: address, MCP, port or certificate.
5. Type the **Address of your service**: `https://…` for address and MCP, `host:port` for port, a host name for certificate.
6. Optional: a description, a category and a place for sorting, and **How often**.
7. Press **Add**. The platform runs the first check at once and shows the result in the list.

## Reading the list

- **Green** answered; the state column says what came back, for an MCP server the number of tools.
- **Amber** something is wrong, for example no answer, a status of 400 or above, or a certificate that expires within two weeks.
- **An empty ring** the platform has not heard from it yet, or does not check it at present.

The platform sends no message when something is down. Open the page from time to time.

**check now** runs the check at once, up to 60 times an hour. **remove** deletes the entry.

> **Note:** Addresses in private networks are refused unless you are the owner of the platform; that holds for the rest of the team too. Use a heartbeat for machines inside your network, see [Report with a heartbeat](/how-to/report-with-a-heartbeat).

> **Note:** The platform's team can see the address you enter. Leave passwords and keys out of it.

> **Note:** A certificate or `https://` check shows as unreachable if the server offers only the old Diffie-Hellman key exchange over finite fields (DHE); the platform does not use that key exchange for checks.
