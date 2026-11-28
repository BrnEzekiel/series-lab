# Production direction

Series Lab is a prototype with optional Supabase persistence, not a verified
or deployed production service. The requirements below are release gates, not
claims that a service has been configured or verified.

## Architecture

- Host the Vite frontend as a static HTTPS site and use managed Supabase Auth
  and PostgreSQL for accounts and persistence. A project and hosting account must
  be provisioned by the operator; never commit service-role keys or credentials.
- Store a versioned workspace per account, with database row-level security
  restricting all access to its owner. Test isolation using separate real users;
  client-side filtering is not authorization.
- Use a server-enforced revision check for updates. Surface conflicts and retain
  unsaved local edits rather than silently overwriting another device's changes.
- Offer explicit local-data import only after authentication and confirmation;
  keep the browser backup until the user removes it. Failed writes and invalid
  saved data must be visible and recoverable.
- Configure verified email delivery, rate limits, secure redirect URLs, backups,
  restore testing, monitoring, HTTPS, a privacy policy and account deletion before
  public launch. Assess costs and retention with the service operator.

## Rules evidence

Riot's [First Stand 2025 explanation](https://lolesports.com/en-GB/news/fst-2025-primer)
describes global prior-pick locks and ten standard bans per game, but does not
explicitly resolve whether a previously picked champion can be selected as a
standard ban. It is not a current competition rulebook. Competition-specific
legality remains unverified; the interface must not claim official compliance.
Verify the applicable current primary rulebook and tournament implementation
before removing this warning.

## Release gates

Apply the workspace migration to the intended project and verify grants, RLS,
and the security-definer function against that actual database. Test anonymous
access, two separate accounts, concurrent creation and saves, account switching,
failed/ambiguous requests, and recovery of invalid data. The browser tests use
mocked cloud responses and do not establish backend isolation.

Provision HTTPS hosting, Supabase Auth email confirmation and SMTP, exact site
and redirect URL allowlists, rate limits, monitoring and alerts. Use only a
public anon/publishable key in the frontend; protect privileged credentials and
review access to logs and backups. The database currently accepts arbitrary
JSON objects from authenticated users and has no application-level size quota;
assess abuse controls, storage limits and costs before public access.

Set up automated database backups and practice restoring them in a separate
environment. Cloud edits are not autosaved; export before reload, sign-out or
reconciliation. Export is a JSON download, not an in-app restore mechanism;
document and test an operator-assisted recovery procedure. Decide retention,
privacy, account deletion, and incident-response procedures before launch.

Pass unit and browser tests, inspect print layouts and accessibility manually,
test cross-account isolation and concurrent saves against the deployed backend,
run security and dependency reviews, test backup restoration, and verify the
public site and authentication flows over HTTPS. Obtain coaching feedback and
review Riot's policies for the intended public use. Consult the
[Supabase production checklist](https://supabase.com/docs/guides/deployment/going-into-prod).