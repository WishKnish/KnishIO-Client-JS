# Security policy

This policy covers the Knish.IO JavaScript client SDK, maintained by WishKnish Corp.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Report it privately in one of two ways:

- GitHub private vulnerability reporting: use the "Report a vulnerability" button on this repository's Security tab, or go directly to <https://github.com/WishKnish/KnishIO-Client-JS/security/advisories/new>.
- E-mail: security@wishknish.com.

Please include:

- the affected version or commit;
- the platform (operating system, CPU architecture, runtime or compiler version);
- the steps or code to reproduce the problem;
- the impact you expect (for example key recovery, forged signature, wrong output, crash).

## What happens next

- We acknowledge your report within 3 business days.
- We send an initial assessment within 10 business days.
- We follow coordinated disclosure. The default window is 90 days from your report. We publish earlier if a fix ships sooner, and we can extend the window by agreement with you.
- We credit you in the advisory unless you ask us not to.
- We publish a GitHub Security Advisory for each confirmed vulnerability, and request a CVE where warranted.

## Supported versions

| Version | Supported |
|---|---|
| Latest minor release | Security fixes and bug fixes |
| Previous minor release | Security fixes, for 12 months after its successor ships |
| Older releases | Not supported. Please upgrade. |

## Scope

In scope:

- the code in this repository;
- its released packages: the npm package `@wishknish/knishio-client-js`.

Out of scope:

- Third-party dependencies. Please report those to their maintainers. If you think our use of a dependency is affected, tell us as well.
- The public testnet service at testnet.knish.io. Report problems with it to security@wishknish.com, but note that it is a separate system, not part of this repository.
- Denial of service by sheer volume of traffic.
- Social engineering of WishKnish staff or users.

## Cryptographic issues

We especially want reports of:

- side channels, such as timing that depends on secret data;
- wrong outputs against the FIPS 202, FIPS 203 or FIPS 204 test vectors;
- memory-safety bugs.

## Safe harbour

We authorise good-faith security research that follows this policy, avoids privacy violations and the destruction of data, and gives us reasonable time to fix a problem before it is disclosed. We will not pursue or support legal action against such research.
