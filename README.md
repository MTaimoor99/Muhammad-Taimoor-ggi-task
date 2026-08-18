# GGI Task — AI Chat & Subscription Bundle Backend

## Assumptions

### Bundle quota selection ("deduct from the bundle with the latest remaining quota")

The spec's phrasing here is ambiguous — it could mean "the most recently
created/renewed bundle" or "the bundle with the most quota left." This
project goes with the latter reading:

- Once a user's free quota (`User.messages`) is exhausted, and they have
  multiple active subscription bundles, the next chat message is deducted
  from whichever bundle currently has the **most remaining quota** — not the
  oldest, the newest, or the soonest-to-expire.
- **Enterprise bundles are unlimited** (`maxMessages = -1` internally) and
  always outrank any finite bundle, regardless of the numbers involved.
- **Ties** (equal remaining quota) are broken by `startDate` descending —
  the more recently created bundle wins.

Rationale: this maximizes flexibility by draining whichever bundle can most
afford it, so a low-quota bundle stays usable right up to its renewal
instead of being starved while a fresher bundle with plenty of headroom
sits untouched.
