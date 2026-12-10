# Spark Code Tester

Power Apps Code App for testing SparkCode APIs. The shared shell provides an accessible tool dropdown,
selected API title, configured environment badge and persistent light/dark theme.
RunCSharp provides a plain-text Code editor, Run action and read-only string output using its generated service
and typed adapter. RenderTemplate tests Liquid templates in three modes (Simple, Record and Web resource) with
samples, Text/HTML/JSON result viewers, metadata-backed field insertion, record lookup and explicit web resource
save and publish. Later RunCSharp features are not implemented.

## Local development

Prerequisites: Node.js 22+ and, for Power Apps environment configuration, authenticated PAC CLI access.
Copy the example on a fresh checkout only; do not overwrite an existing local configuration.

```powershell
# From the repository root:
Set-Location .\src\codeapps\api-tester
npm ci
Copy-Item power.config.example.json power.config.json
npm run dev
```

The example configuration has no environment selected and supports standalone shell development.
After initializing an environment as described below, the official Power Apps Vite plugin prints both a
localhost URL and a **Local Play** URL for running the local app inside the authenticated Power Apps host. Open Local Play
when running the API; standalone localhost is not proof of authenticated
Dataverse connectivity.

```powershell
npm run build
npm run lint
npm test
npm run preview
```

Build includes strict TypeScript checking and produces `dist`. Preview serves the production bundle locally.
To publish to your configured environment, confirm the local app/environment selection and run
`npx --no-install pa app push` after a successful build. This updates the configured live app.

## Environment and connection boundary

The published [example configuration](./power.config.example.json) contains no environment, app, tenant,
connection or database identifiers. The real `power.config.json` is local-only and ignored by Git.
To configure your own environment, verify your authenticated PAC selection using `pac org who` and
`pac env list`, then initialize locally:

```powershell
pac code init --displayName "Spark Code Tester" --environment "<your-environment-id>"
```

Never commit the resulting configuration, organization URLs, tenant/user identifiers or credentials.
Generated build assets can embed local environment configuration; `dist` is also ignored and must not be
published as generic source or documentation. Review staged files before publishing. Previously published
credentials require revocation/rotation and repository-history cleanup; deleting them from current files alone is insufficient.

The official template includes the Power Apps SDK and Vite plugin. Initial setup used PAC; adding Dataverse actions
requires the newer [Power Apps Code App CLI](https://learn.microsoft.com/power-apps/developer/code-apps/reference/cli),
not `pac code`. With that CLI installed and authenticated against your own environment, generate the operation:

```powershell
pa app find-dataverse-api --search csp_Other_RunCSharp
pa app add dataverse-api --api-name csp_Other_RunCSharp
```

Generation writes the environment-neutral API metadata under `.power/schemas` and the service under
`src/generated`, and updates the ignored local `power.config.json`. Review generated files before publishing;
never commit local environment/app identifiers or connection details. Regenerate rather than manually editing
the generated service. No tables, records, or API metadata are created by adding the operation.

RenderTemplate uses these additional generated data sources:

```powershell
pa app add dataverse-api --api-name csp_Templates_RenderTemplate
pa app add dataverse-api --api-name csp_Templates_RenderDataverseTemplate
pa app add dataverse-api --api-name csp_Templates_RenderWebResourceTemplate
pa app add dataverse-api --api-name RetrieveMetadataChanges
pa app add dataverse-api --api-name csp_Dataverse_RunFetchXmlJson
pa app add dataverse-api --api-name csp_Dataverse_PublishWebResource
pa app add data-source --connector dataverse --table webresource
```

The SDK reaches only registered tables, so table and column metadata comes from `RetrieveMetadataChanges`
(the query is sent as JSON text), and record lookup runs a bounded FetchXML query through
`csp_Dataverse_RunFetchXmlJson`. Web resources are searched server-side by name, loaded and updated through
the registered `webresource` table and published with `csp_Dataverse_PublishWebResource`.

The typed [RunCSharp adapter](./src/tools/run-csharp/runCSharpService.ts) currently accepts Code only and uses the
generated service. It validates nullable string response fields without parsing script diagnostics yet.
SDK failures are thrown, while compiler/runtime diagnostic strings remain normal API response fields.
The minimal UI displays these diagnostics as plain error text, not structured Problems entries.

Authenticated metadata discovery and service generation succeeded. The user confirmed that the signed-in browser
connection check succeeds with the fixed hello script. Local CLI authentication does not authenticate the browser.
No deployment was performed as part of service generation.

### Run Code and verify the API connection

1. Run `npm run dev` and open the printed **Local Play** URL using your signed-in Power Apps browser profile.
2. Select RunCSharp. The **Code** editor initially contains `output = "hello";`.
3. Click **Run**. Only the Code parameter is sent; **String output** should display `hello`.
   Edit Code to run another script. Whitespace-only Code is rejected without an API call.
4. SDK/authentication failures and script diagnostics show an explicit error instead.
   Plain SDK error objects show their message and HTTP status when supplied, rather than `[object Object]`.
   The Run button is disabled during execution while the Code editor remains editable.
   Later runs replace the previous output/error. The status shows duration and UTF-8 output size.
   After 130 seconds the client reports `TIMEOUT`; Run stays disabled until the underlying request settles,
   because the Power Apps transport cannot cancel it.
5. A null output is explicitly described as no output; an empty string is described as an empty string.
   Returned markup remains inert plain text in the read-only output area.

Execution never starts automatically. Code, results and messages belong to RunCSharp and survive switching tools.
If a request finishes while RenderTemplate is selected, it updates only RunCSharp.
Standalone localhost is useful for developing the UI but cannot establish authenticated Dataverse connectivity.

The environment badge reports whether local configuration selects an environment, not live API health.
The source contains no hardcoded organization URL or environment name. Do not add client secrets or
custom authentication; future tool integrations must use the signed-in Power Apps connection.

## Shell behavior

- RunCSharp is selected initially. The small typed [tool registry](./src/tools/registry.ts) supplies both navigation
  and the host's component mapping. Both tool components remain mounted when switching.
- The Tools menu supports mouse selection, Enter/Space and arrow-key opening, Arrow Up/Down wrapping,
  Home/End, Escape with focus restoration, outside-click dismissal and dismissal when focus leaves.
- Theme initially follows the OS. An explicit choice is stored as `spark-code-tester:v1:theme`.
  Invalid values and unavailable browser storage produce visible warnings; a failed write still changes the
  in-session theme without claiming persistence.
- RunCSharp includes only the Code editor, Run action, plain string output and run status feedback.
  No detailed footer, history, samples, options, extra input tabs, logs/structured Problems panels,
  Monaco, output-format detection or execution shortcuts are included.
- RenderTemplate retains separate inputs, drafts and results per mode while switching modes or tools.
  - **Simple** calls `csp_Templates_RenderTemplate` with a required JSON-object Context.
  - **Record** calls `csp_Templates_RenderDataverseTemplate` with Table, Record GUID and optional Additional
    Context. Tables come from environment metadata (manual entry remains possible if metadata fails), Insert Field
    lists the table's columns, and the Record GUID combobox lists the first 25 records of a known table (or the
    first 25 matching the typed text); a GUID can also be typed or pasted.
  - **Web resource** calls `csp_Templates_RenderWebResourceTemplate`, which always renders the *published*
    resource; the template draft is never sent. The resource is chosen from a search combobox (first 25 matches
    for the typed text); choosing the loaded resource again reloads it. Results include returned FrontMatter.
    Running with an unsaved draft and replacing a dirty draft both require confirmation.
  - **Save and publish** asks for confirmation, rejects the save if the resource changed since loading, then
    publishes. A failed publish leaves the content "saved, not confirmed published" with a Retry publish action.
  - Samples ask before replacing changed inputs. Results show HTML (default), Text and JSON views.
    Run and Ctrl+Enter are disabled while a request is pending; after 130 seconds the run is reported as timed
    out while Run stays disabled until the request settles.

## Validation

Production build and lint passed. Headless Edge checks covered both selections, harmless reselection,
keyboard/focus behavior, blank workspaces, OS theme changes, persistence across reloads, invalid/blocked
storage, both themes at 1024/1280 px, no horizontal overflow and no custom API requests/browser errors.
The user separately verified the original live host-integrated hello connection check for item 9.2.

Six adapter tests cover Code-only invocation/response mapping, script diagnostics, SDK fault propagation, malformed
responses and readable error-object messages. Run `npm test` with Node.js 22.22+; this uses Node's built-in test runner with experimental TypeScript stripping
and module mocking, not an additional test dependency. These isolated tests do not replace the required authenticated
Local Play smoke call. The user's successful live check completes item 9.2.

Lifecycle tests cover overlap prevention, timeout and late completion, stale-output clearing, failures and UTF-8 byte counts.

For item 9.3.1, production build/type-check, lint and all six adapter tests pass. Isolated Edge checks with a
mocked generated service cover edited Code-only payloads, blank-code rejection, overlap prevention, SDK/compiler/runtime
failures, retry, stale-output clearing, null/empty/inert string output, retained tool state, hidden-request completion
isolation and both themes at 1024/1280 px. No uncaught browser exceptions occurred.
These checks execute the real UI and adapter but do not prove a live Dataverse call.
The editable workflow's authenticated hello checkpoint and version 0.1.1 deployment still require verification.

The official template's dependency audit reports zero production vulnerabilities. Its development dependency
tree reports 12 moderate advisories associated with `minimatch` and ESLint tooling; no forced breaking dependency
upgrades were applied as part of this shell increment.

## Specifications

- [General specification and delivery status](./specs.md)
- [RunCSharp specification and incremental delivery plan](./run-csharp-specs.md)
- [RenderTemplate specification and delivery status](./render-template-specs.md)
- [Interactive design mockup](./mockup.html): simulated/layout-only tool content is a design reference, not app functionality.

RenderTemplate delivery tasks 1–7 are implemented. `npm test` (24 tests, including RenderTemplate validation,
lifecycle and mocked service adapters), lint and production build pass, and a headless check at 1024/1280 px in
both themes showed all three modes, validation blocking and no browser errors. The following authenticated
Local Play checks have **not** been performed yet and must be completed against a permitted environment:

- Table/column metadata loading through `RetrieveMetadataChanges` (confirms the JSON query shape).
- Record lookup through `csp_Dataverse_RunFetchXmlJson`.
- Real renders in all three modes, including Web resource FrontMatter output and Dataverse special tags.
- Web resource load, save, publish, publish retry and the concurrent-change check (and whether retrieval
  returns the unpublished saved content).
- Permission-denied and not-found messages from each action.
