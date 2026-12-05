# 🍎 appstoreconnect-mcp

[![npm](https://img.shields.io/npm/v/@davidneyra2804/appstoreconnect-mcp.svg)](https://www.npmjs.com/package/@davidneyra2804/appstoreconnect-mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](https://nodejs.org/)

An MCP (Model Context Protocol) server for Apple's App Store Connect API, with **13 tools**:
**12 read** and **1 write** (`set_app_availability`, which takes an app out of sale or puts it
back on sale). The write of that tool is **disabled by default**, because the Apple
documentation does not describe how to take a published app out of sale through the API. The
local **stdio** transport connects to **Claude Desktop**, **Cursor**, **Windsurf**, or any
other MCP client.

📦 **npm**: [`@davidneyra2804/appstoreconnect-mcp`](https://www.npmjs.com/package/@davidneyra2804/appstoreconnect-mcp)
🍎 **Data**: apps, App Store versions, TestFlight builds, beta groups, reviews, sales reports, app information, pricing, availability, in-app purchases, and analytics
✏️ **Writes**: one, and only one: `set_app_availability`, which changes the availability of an app by territory. **The write is disabled by default**: it needs `APPSTORE_ENABLE_AVAILABILITY_WRITE=1` and a `confirm: true`.
🔑 **Credentials**: App Store Connect API key (`.p8`), pasted inline as `APPLE_PRIVATE_KEY`
📄 **License**: MIT — [LICENSE](LICENSE) and [NOTICE](NOTICE)

---

## 💡 Quick start

### 1. Generate an API key

1. Go to [App Store Connect](https://appstoreconnect.apple.com/) → **Users and Access** → **Integrations** → **App Store Connect API**.
2. Create a `.p8` key and record its **Key ID** and **Issuer ID**. The contents of the
   downloaded file are what goes into `APPLE_PRIVATE_KEY`.

### 2. Add the server to your MCP client

```json
{
  "mcpServers": {
    "appstoreconnect": {
      "command": "npx",
      "args": ["-y", "@davidneyra2804/appstoreconnect-mcp"],
      "env": {
        "APPLE_KEY_ID": "TU_KEY_ID",
        "APPLE_ISSUER_ID": "TU_ISSUER_ID",
        "APPLE_PRIVATE_KEY": "-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"
      }
    }
  }
}
```

Configuration file locations: Claude Desktop `~/Library/Application Support/Claude/claude_desktop_config.json`,
Cursor `~/.cursor/mcp.json`, Windsurf `~/.codeium/windsurf/mcp_config.json`, VS Code `.vscode/mcp.json`.

`APPLE_PRIVATE_KEY` takes the PEM text of the `.p8` key. Three forms are accepted: the PEM
with real line breaks, the same PEM with the line breaks escaped as `\n` (the form above,
the one that survives a JSON file), and the base64 of the whole PEM. Inline is the
recommended form, because a client that runs in another environment may not be able to read
a path on your disk.

If the client runs on the same machine as the `.p8` file, `APPLE_PRIVATE_KEY_PATH` is an
alternative to `APPLE_PRIVATE_KEY`:

```json
"env": {
  "APPLE_KEY_ID": "TU_KEY_ID",
  "APPLE_ISSUER_ID": "TU_ISSUER_ID",
  "APPLE_PRIVATE_KEY_PATH": "/ruta/a/la/clave.p8"
}
```

If both are set, `APPLE_PRIVATE_KEY` takes precedence.

> The server exchanges JSON-RPC messages over `stdin` and `stdout`. An idle terminal is expected.

---

## 🛠️ Tools

12 of the 13 tools are read-only. The one write is `set_app_availability`, and its write is
**disabled by default** (see the section below).

| Tool | Arguments | Returns |
| --- | --- | --- |
| `list_apps` | — | Apps visible to the account: ID, name, bundle ID, SKU, and status |
| `get_app` | `appId` | One app |
| `list_app_store_versions` | `appId` | App Store versions, newest first |
| `list_builds` | `appId` | TestFlight builds, newest first |
| `list_beta_groups` | `appId` | TestFlight beta groups |
| `list_customer_reviews` | `appId`, `limit` (1–200, default 50) | Customer reviews |
| `get_sales_report` | `appId`, `date` (`YYYY-MM-DD`, defaults to yesterday) | Units and proceeds by currency |
| `get_app_info_details` | `appId` | App information: status, age rating, categories, and name, subtitle, and privacy policy by language |
| `get_app_pricing` | `appId` | Pricing by territory: customer price, developer proceeds, and currency |
| `get_app_availability` | `appId` | Availability by territory: whether the app is available, release date, pre-order details, and content statuses |
| `get_in_app_purchases` | `appId` | In-app purchases: name, product ID, type, and status |
| `get_analytics` | `appId` | App analytics report requests and the reports they produced |
| `set_app_availability` | `appId`, `action` (`remove`\|`restore`), `territories` (optional), `confirm` (optional) | Takes an app out of sale or puts it back on sale, by territory. The write is disabled by default: without `confirm` it is a dry run, and without `APPSTORE_ENABLE_AVAILABILITY_WRITE=1` it only simulates the change |

---

## ✏️ `set_app_availability`

The one write of the server. It changes whether an app is on sale in one territory, in
several, or in every territory of the app.

> ⚠️ **The write is disabled by default.** The server never calls the App Store Connect API
> for this tool, not even with `"confirm": true`. It answers that the write is disabled and
> shows the plan (before and after) as a **simulation**. The reason: the Apple documentation
> does not describe how to take a published app out of sale through the API, nor whether
> `POST /v2/appAvailabilities` replaces or merges the existing availability. The write is
> therefore **not verified against the contract of Apple**.

| Argument | Required | Description |
| --- | --- | --- |
| `appId` | Yes | The App Store Connect app id |
| `action` | Yes | `remove` takes the app out of sale, `restore` puts it back on sale |
| `territories` | No | Territory codes such as `["USA","ESP"]`. Omit it to change every territory |
| `confirm` | No | Must be exactly `true` to apply the change |

Without `confirm: true` the call is a **dry run**: it reads the current availability and
returns the plan, and it writes nothing. With `confirm: true` and the experimental flag
`APPSTORE_ENABLE_AVAILABILITY_WRITE=1` it applies the change and returns the state of every
territory **before and after**.

The tool never deletes the app and never changes the price.

### Enabling the write (experimental)

Set `APPSTORE_ENABLE_AVAILABILITY_WRITE=1` in the environment of the server:

```json
{
  "mcpServers": {
    "appstoreconnect": {
      "command": "npx",
      "args": ["-y", "@davidneyra2804/appstoreconnect-mcp"],
      "env": {
        "APPLE_KEY_ID": "TU_KEY_ID",
        "APPLE_ISSUER_ID": "TU_ISSUER_ID",
        "APPLE_PRIVATE_KEY": "[REDACTED PRIVATE KEY]",
        "APPSTORE_ENABLE_AVAILABILITY_WRITE": "1"
      }
    }
  }
}
```

The flag is **experimental**: it enables a call that was never checked against the live API.
Only `1`, `true` and `yes` turn it on; every other value, including an empty one, leaves the
write disabled.

### When the write is refused

Even with the flag on, the tool refuses to write and explains why when:

- the app has **more than one availability record** (for example during a pre-order period),
  because the scope of the change would be ambiguous;
- the **territory list could not be read completely**, because a partial list cannot say
  which territories exist;
- the app is **outside the configured scope**, or the territory code is unknown.

**API key role.** The write needs an API key whose role holds the *Edit app pricing and
availability* permission: **Account Holder**, **Admin** or **App Manager**. A key with any
other role gets a `403` with that message. See the
[Program Roles](https://developer.apple.com/support/roles/) page of Apple and
[NOTES.md](NOTES.md).

**Endpoints.** The state is read with `GET /v1/apps/{id}/appAvailabilityV2` and
`GET /v2/appAvailabilities/{id}/territoryAvailabilities`; the change is written with
`POST /v2/appAvailabilities`. The official references are
[POST /v2/appAvailabilities](https://developer.apple.com/documentation/appstoreconnectapi/post-v2-appavailabilities),
[GET /v1/apps/{id}/appAvailabilityV2](https://developer.apple.com/documentation/appstoreconnectapi/get-v1-apps-_id_-appavailabilityv2) and
[GET /v2/appAvailabilities/{id}/territoryAvailabilities](https://developer.apple.com/documentation/appstoreconnectapi/get-v2-appavailabilities-_id_-territoryavailabilities).

---

## 💬 Example prompts

- "Show me my app's latest TestFlight builds and their processing status."
- "What themes recur in last week's one-star reviews?"
- "Give me yesterday's sales report, broken down by currency."
- "Which App Store versions has my app published, and what status is each one in?"
- "In which countries is my app available, and how much does it cost in each?"
- "What in-app purchases does my app currently have, and what status is each one in?"
"What is my app's age rating in each country?"
- "Take my app out of sale in Spain and Mexico." (dry run first, then confirm)

---

## 🔑 Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `APPLE_KEY_ID` | Yes | Key ID of the `.p8` key |
| `APPLE_ISSUER_ID` | Yes | App Store Connect Issuer ID (team ID) |
| `APPLE_PRIVATE_KEY` | Yes\* | PEM text of the `.p8` key: real line breaks, `\n` escapes, or base64. Recommended |
| `APPLE_PRIVATE_KEY_PATH` | Yes\* | Path to the `.p8` file, as an alternative to `APPLE_PRIVATE_KEY` |
| `APPLE_APP_ID` | No | Restricts the server to one app (App Store Connect ID) |
| `APPLE_BUNDLE_ID` | No | Restricts the server to one app (bundle ID) |
| `APPLE_APP_STORE_SKU` | No | Restricts the server to one app (App Store ID) |
| `APPLE_VENDOR_NUMBER` | No | Vendor number. Required for `get_sales_report` |
| `LOG_LEVEL` | No | `debug`, `info` (default), `warn`, or `error` |

\* Configure one of the two: `APPLE_PRIVATE_KEY` (recommended) or `APPLE_PRIVATE_KEY_PATH`.

If you set multiple scope variables, **every variable** must identify the same app. The scope
remains limited to that app. See [NOTES.md](NOTES.md) for details.

---

## 💻 Local development

```bash
git clone https://github.com/davidneyra2804/appstoreconnect-mcp.git
cd appstoreconnect-mcp
npm install
npm run build
npm test
```

| Command | Purpose |
| --- | --- |
| `npm run build` | Compiles to `dist/` |
| `npm start` | Starts the server over stdio |
| `npm run dev` | Starts the server in development mode (`tsx`) |
| `npm test` | Runs the full suite offline without real credentials |

---

## 🔒 Guarantees

- **One write, declared, and disabled by default.** The inventory lives in `src/tools.ts`. The test suite checks that the registered tools match it exactly and that the only write is the one declared in `WRITE_TOOLS` (`set_app_availability`). The client has no generic request method: the only write path is a dedicated method for `POST /v2/appAvailabilities`.
- **The write does not happen by accident.** `set_app_availability` sends no `POST` unless the call carries `confirm: true` **and** the environment sets `APPSTORE_ENABLE_AVAILABILITY_WRITE=1`. It also refuses the write when the app has more than one availability record, when the territory list could not be read completely, when the territory code is unknown, and when the app is outside the configured scope. Each guard has a test that proves no `POST` is sent.
- **Scope checks precede API requests.** If you restrict the server to one app, it checks the scope before calling the API.
- **The protocol owns `stdout`.** Diagnostics and traces go to `stderr`, and the server redacts secrets before writing logs.

---

## 📄 Further details

[NOTES.md](NOTES.md) covers architecture, the sales report contract, the endpoint and limitations of
each tool, npm publishing, troubleshooting, and a comparison with
[`ryaker/appstore-connect-mcp`](https://github.com/ryaker/appstore-connect-mcp), the project that
inspired the design.

## 🤝 Contributing

Issues and pull requests are welcome. Use the [issue tracker](https://github.com/davidneyra2804/appstoreconnect-mcp/issues)
to report problems or propose changes. Submit code from a branch (`feature/...`, `fix/...`) in a pull request targeting `main`.

## 📄 License

MIT — [LICENSE](LICENSE). Upstream attribution: [NOTICE](NOTICE).
