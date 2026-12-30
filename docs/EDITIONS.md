# Ironleaf editions and plans

Ironleaf is **open core**. Everything a person needs on their own computer is free and open source
(AGPL-3.0-or-later) and always will be. Kaitiaki IT earns its living from hosted services (encrypted sync,
Australian-hosted AI, team spaces) and from what organisations need on top: central administration, governance,
support and commercial licensing.

The rule that decides where a feature goes: **if one person needs it on their own computer, it is Community.** Paid
plans cover hosted infrastructure (sync, built-in AI, team collaboration) and organisational governance. Nothing that
is free today becomes paid later.

## Editions and plans

| Capability | Community (Free, AGPL) | Standard / Plus / Pro | Teams | Enterprise |
| --- | --- | --- | --- | --- |
| Notes, links, graph, whiteboards, dashboards, tasks, meetings, packs, client practice kit, search by meaning, OCR, recording, import, export | ✓ all of it | ✓ | ✓ | ✓ |
| AI with your own key (Anthropic, OpenAI, Gemini, Ollama, any OpenAI-compatible) | ✓ | ✓ | ✓ | ✓ |
| MCP server (stdio and local URL), Read only / Read and write | ✓ | ✓ | ✓ | ✓ |
| Folder sync (OneDrive, Dropbox, any folder), git backup | ✓ | ✓ | ✓ | ✓ |
| Self-update (signed `latest.json`) | ✓ | ✓ | ✓ | ✓ |
| **Managed policy** (registry / `ProgramData` / `/etc`): allowed AI providers, managed connections, no personal keys, MCP caps, update channel/origin, ask-before-changes forced on | ✓ honoured | ✓ | ✓ | ✓ |
| **Ironleaf Sync** (end-to-end encrypted cloud sync across devices; server never sees note names or contents) | – | ✓ | ✓ | ✓ |
| **Built-in Australian AI** (Ironleaf AI hosted on Claude in Australia, monthly allowance and usage meter in Settings) | – | ✓ | ✓ | ✓ |
| **E2EE Team Spaces & live co-editing** (shared encrypted spaces, real-time co-editing with offline catch-up, viewer/editor/owner roles, Team home) | – | – | ✓ | ✓ |
| **Company sign-in & organisation controls** (OpenID Connect sign-in, central team management, one team policy, opt-in audit log) | – | – | ✓ | ✓ |
| **Self-hosted server & rollout** (accounts, Sync and Teams on your own servers, your own update server, a silent installer for Intune or Group Policy; an MSI is being worked on) | – | – | – | ✓ |
| **Commercial licence** (no AGPL obligations), named contacts, help with the rollout, agreed response times | – | – | – | ✓ |

- **Community (Free):** The full desktop app under AGPL-3.0-or-later, no account required.
- **Standard / Plus / Pro:** Adds end-to-end encrypted Ironleaf Sync and built-in Australian AI (with increasing monthly allowances and storage) while keeping BYOK and Ollama available.
- **Teams:** Self-serve collaboration for firms and teams: encrypted team spaces, live co-editing, roles, company sign-in, one team policy and an audit log, powered by the client in this repository (`src/main/sync/`, `src/main/teams/`) and Ironleaf Cloud.
- **Enterprise:** A commercial licence (made possible by [CLA.md](../CLA.md)), the service on your own servers, help rolling it out to every PC, and support with response times we agree with you.

## How the open-core seams work

### Edition and signed licence (`src/main/edition.ts`)

- Default: **Community**. No licence file means Community, quietly, with every local feature unlocked.
- A licence is a JWT signed with Kaitiaki IT's Ed25519 key (alg `EdDSA`), verified **offline** with the public key
  embedded in the app (`LICENCE_PUBLIC_KEY_PEM`; a placeholder in source, replaced at release). Issuer
  `https://kaitiaki-it.com/ironleaf`, audience `ironleaf-desktop`. Claims: `org`, `seats`, `edition`
  (`teams` | `enterprise`), `features` (ids such as `sso`, `team-vaults`, `audit-export`), `exp`, `iat`, `jti`.
- Read from the machine-wide file first (`%ProgramData%\Ironleaf\licence.jwt`, `/etc/ironleaf/licence.jwt`,
  `/Library/Application Support/Ironleaf/licence.jwt`), then `licence.jwt` in Ironleaf's data folder.
- Expired, not yet valid, wrong audience or issuer, bad signature, unreadable: Community, with the reason in plain
  words on the About page.
- **Signed out, nothing is sent.** Ironleaf makes no account or licence calls until someone signs in.
- **Signed in, the app checks in with Ironleaf Cloud** (`https://ironleaf.kaitiaki-it.com/api/v1`) at start and about
  once a day while online: `GET /me` (the account and plan), `POST /devices` (registers this PC) and
  `POST /licence` (a fresh signed licence for this account and PC, `src/main/account/licence.ts`). With no answer the
  licence already in force stays until it expires. Signing out stops these calls.
- Licences are issued with `tools/licence-issue.mjs --key <private.pem> --org … --seats … --edition … --days …`.
  The private key is never in a repository.

### Managed policy (`src/main/policy.ts`)

Read once at start (a change applies at the next start, like Group Policy). Sources, per-user locations never:

| Platform | Where |
| --- | --- |
| Windows | `HKLM\SOFTWARE\Policies\Ironleaf`: REG_SZ `Policy` holding the whole JSON, and/or one value per dotted name (REG_DWORD `mcp.allowed` = 0, REG_SZ `updates.channel` = `stable`, REG_SZ `ai.allowedProviders` = `["anthropic"]`); and `%ProgramData%\Ironleaf\policy.json`. The registry wins key by key. |
| Linux | `/etc/ironleaf/policy.json` |
| macOS | `/Library/Application Support/Ironleaf/policy.json` |

```json
{
  "ai": {
    "allowedProviders": ["anthropic", "custom"],
    "allowPersonalKeys": false,
    "managedConnections": [
      { "id": "gateway", "name": "Company AI", "kind": "custom", "baseURL": "https://ai.example.com/v1",
        "models": ["claude-sonnet"], "apiKeyEnv": "COMPANY_AI_KEY" }
    ]
  },
  "mcp": { "allowed": true, "maxLevel": "read" },
  "updates": { "disabled": false, "channel": "stable", "origin": "https://updates.example.com" },
  "telemetry": "none",
  "askBeforeChanges": { "forceOn": true }
}
```

Unknown keys are ignored; bad values are dropped and logged, never guessed. `telemetry` accepts only `"none"`:
Ironleaf has none to switch on.

Enforcement hooks (each one line at the existing decision point):

| Decision point | Hook | Effect |
| --- | --- | --- |
| Adding an AI connection (`providers/connections.ts › add`) | `assertCanAddConnection` | refused outside `allowedProviders`, or when `allowPersonalKeys` is false |
| Listing connections (`connections.ts › list/get`) | `connectionsUnderPolicy` | managed connections first; personal ones hidden (not deleted) while not allowed |
| Changing or removing a connection | `assertCanChangeConnection` | managed connections cannot be edited or removed |
| Keys (`providers/index.ts`) | `keysUnderPolicy` | a managed connection's key comes from the environment variable it names (never from policy); personal keys refused when not allowed |
| Other AI apps over MCP (`agent-access.ts › localMcpSettings`) | `localMcpUnderPolicy` | off when `mcp.allowed` is false; level never above `mcp.maxLevel` |
| Assistant edits (`app.ts`, suggest.on) | `askBeforeChangesUnderPolicy` | always asks when `forceOn` |
| Update checker (`update-check.ts › startUpdateCheck`, via `managed.ts › managedUpdates`) | `updatesUnderPolicy` | off (even "Check now"), or read from the organisation's origin and channel (`<origin>/download/<channel>/latest.json`) |

The window shows **"Managed by your organisation"** with what is fixed at the top of the
sections it touches in Settings (`desk/sheets/settings/Managed.tsx`, reading `window.nvManaged`).

### Teams, Sync and Audit (`src/main/sync/`, `src/main/teams/`, `src/main/enterprise.ts`)

- **Ironleaf Sync and Teams** live directly in the open-core desktop client (`src/main/sync/` for encrypted vault sync
  and live CRDT co-editing; `src/main/teams/` for team spaces, membership, invitations, team policy and opt-in audit
  event upload).
- **`src/main/enterprise.ts`** provides the internal audit event bus (`audit()`, `addAuditSink()`) used by Teams'
  audit upload and by any optional custom enterprise extension an organisation loads locally (with a safe no-op
  Community default when none is present).

## Licensing model

- **Code:** AGPL-3.0-or-later ([LICENSE](../LICENSE)). Contributions come in under [CLA.md](../CLA.md), so Kaitiaki
  IT can also offer the same code under a commercial licence.
- **Name and logo:** Trademarks of Kaitiaki IT Pty Ltd ([TRADEMARKS.md](../TRADEMARKS.md)). Forks must rename.
- **Commercial licence:** For organisations that cannot accept AGPL terms, need self-hosting, or wish to deploy
  Ironleaf under bespoke enterprise terms with an SLA.
