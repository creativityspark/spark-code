# RenderTemplate Testing Tool - Functional Specification

## 1. Scope and status

This specifies the Liquid tester in Spark Code Tester. The production `RenderTemplateTool` implements all
three modes (see §4 for status and the remaining authenticated checks). The [mockup](./mockup.html) is an interactive visual reference with
simulated execution behavior; it does not define live Dataverse calls or implementation completion.
The [shared specification](./specs.md) owns the header, environment, theme and tool lifecycle.
Use [templates.md](../../../templates.md) and the existing API registrations and plugins as the contract.

The tool has three explicitly labelled modes: **Simple**, **Record** and **Web resource**. Each owns its
inputs, draft and results; switching modes must not silently discard them. Run is above the workspace and
the rendered result remains to the right.

- **Simple:** context occupies the full upper portion of the left workspace; the template editor is below it.
- **Record and Web resource:** a tabbed input area above the template editor contains primary inputs on one
  tab and `Additional Context` on a second tab. The primary tab contains Table, Record GUID and, for Web resource,
  the Web resource selector.

Keep controls usable at the shared shell's supported widths and in both themes.

## 2. Mode contracts

All calls use the signed-in user's Dataverse connection and the action's own response model, not RunCSharp's.
Required below means required by this tester, even where an API permits omission.

### 2.1 Simple

- Inputs: editable, nonempty `Template` and a JSON **object** context (initially `{}`).
- Label the context editor `Context`.
- Run calls the unbound `csp_Templates_RenderTemplate` with `Template` and the JSON text as `Context`.
  Omit `RecordId` and `RecordType`. Display its string `Results`.
- Example: `Hello {{ name }}` and `{"name":"Cris"}` produce `Hello Cris` on a successful call.

### 2.2 Record

- Inputs: editable, nonempty `Template`, selected table logical name, record GUID and optional
  `AdditionalContext` JSON object. Empty optional context is omitted.
- Run calls `csp_Templates_RenderDataverseTemplate` with `Template`, `RecordType` (table logical name),
  `RecordId` (GUID string), and optional `AdditionalContext` (JSON string); display `Results`.
- The API retrieves record columns referenced by template identifiers. Additional context is merged over
  record values: a matching key wins over the record value. For example `{"name":"Override"}` overrides
  the record's `name`. Both record inputs are required by the tester and must be sent together.

### 2.3 Web resource

- Inputs: a selected Dataverse web resource's unique name, selected table logical name, record GUID,
  optional `AdditionalContext` JSON object and editable template source loaded from that resource.
  Decode the resource's Base64 content as UTF-8 for editing; encode it as Base64 on save.
- Run calls `csp_Templates_RenderWebResourceTemplate` with `WebResourceName`, `RecordType`, `RecordId`
  and optional `AdditionalContext`; it does **not** send editor text. Additional context has the same
  precedence as in Record mode. Display `Results` (rendered body) and the available rendered `FrontMatter`
  output separately. A leading YAML block delimited by `---` is front matter; its string values are rendered
  with the same context. Display an empty/absent front matter state accurately.
- The [registered action](../../../PowerPlatform/solutions/SparkCode/customapis/csp_Templates_RenderWebResourceTemplate)
  exposes `Results` and `FrontMatter`. Its separately registered
  [`csp_Templates_RenderWebResourceTemplateJson`](../../../PowerPlatform/solutions/SparkCode/customapis/csp_Templates_RenderWebResourceTemplateJson)
  variant exposes `Results` and `FrontMatterJson` instead. Do not promise `FrontMatterJson` from the requested
  action; if the JSON variant is used to expose it, make the invocation and output distinction explicit.
- Load the selected resource into the editor without saving or publishing. Track local edits separately from
  the published content used by Run. Label a dirty draft and warn before Run that the result uses published
  content, not the draft; do not silently save, publish, or render the draft instead. Identify results as
  belonging to the resource and request that produced them.
- An explicit **Save and publish** action warns that publishing affects the resource for other users. On
  confirmation, save the selected resource's content, then publish that resource. Report each operation's
  success or failure. If save succeeds but publish fails, retain the draft and show that saved changes are
  not confirmed published; allow retry without claiming success. Do not clear the dirty/pending state until
  publication succeeds. Preserve edits made during an in-flight save; they remain dirty.
- Before replacing a dirty draft by selecting a resource (choosing the loaded resource again reloads it),
  request confirmation; cancellation keeps
  the resource and draft unchanged. Detect or report concurrent changes rather than silently overwriting
  someone else's resource. Loading, saving and publishing require appropriate Dataverse permissions;
  show errors and retain the draft on failure.

## 3. Shared behavior

### Samples and language help

Offer samples in **every** mode that populate the template and relevant context inputs. Simple samples
include a JSON object; Record samples include table, GUID and optional context; Web resource samples
populate the editor and record/context inputs for a selected resource. A sample is a local draft, never
an automatic save or publish. If no resource is selected, prompt for one before applying a Web resource
sample. Use clearly labelled example identifiers that users can replace with records in their environment.
Before a sample replaces any current inputs or edits, confirm the potential loss; cancellation leaves all
inputs unchanged.

Record and Web resource support Dataverse special tags because they use Dataverse-aware actions. Simple uses
the plain action and does not represent Dataverse tag support unless the API contract says it is available.
Provide discoverable syntax for [special tags](../../../templates.md#special-tags) through **Insert Tag** and
the **Help** button (no inline help strip under the editor), including:

```liquid
{% _envVar new_MyEnvironmentVariable %}
{% _orgDetails FriendlyName %}
{% _orgUrl %}
{% _appUrl my_canvas_app_name %}
{% _appName my_canvas_app_name %}
{% _webResource 'csp_/templates/header.liquid' %}
{% fetchxml accounts %}
<fetch><entity name="account"><attribute name="name" /></entity></fetch>
{% endfetchxml %}
{% for account in accounts.results.entities %}{{ account.name }}{% endfor %}
```

`_webResource` emits Base64 content; use `base64_decode` for UTF-8 text. Link also to the documented
[date filters](../../../templates.md#date-filters) (including `date_from_utc`) and
[Base64 filters](../../../templates.md#base64-filters). These are server-side capabilities, not a local
Liquid simulation. Tag access and FetchXML are subject to the signed-in user's permissions.

### Table fields

In Record and Web resource modes, retrieve field metadata for the selected table and show display and
logical names, for example `Name (name)`. Choosing a field inserts `{{ name }}` at the template editor's
current cursor/selection, using its logical name, not display name; preserve focus and remaining text.
Refresh the list when the table changes, avoid applying stale metadata responses, and report unavailable
metadata or permission failures without claiming an empty table has no fields. An insertion changes only
the draft, including in Web resource mode.

### Record lookup and template insertion

- Record and Web resource modes render **Record GUID** as an accessible search combobox. With a known table it
  lists the first 25 records (primary name plus GUID), or the first 25 whose primary name matches the typed
  text; without one it explains that a table must be selected. A GUID can always be typed or pasted, and
  choosing a record fills its GUID and closes the list.
- The Web resource selector is a similar combobox: the typed text searches resources by name, the first 25
  matches are shown, and choosing one closes the list and loads it.
- The template editor header provides **Insert Field** and **Insert Tag** toolbar buttons.
- **Insert Field** lists table fields (display name plus logical name) and the first-level keys from the
  current context JSON object. Selecting an item inserts `{{ logicalName }}` or `{{ key }}` at the current
  cursor/selection.
- **Insert Tag** lists all documented Liquid special tags and inserts the selected snippet at the current
  cursor/selection.
- The **Help** button opens
  [spark-code/templates.md](https://github.com/creativityspark/spark-code/blob/main/templates.md) in a new tab.
- Each text editor has a **Copy** button:
  - The Template editor copies the current template draft.
  - Simple mode copies the current `Context` text.
  - Record and Web resource modes copy the current `Additional Context` text.
- Copy operates on the in-memory editor text only; it does not save, publish, change the draft, or copy a result.

### Validation, execution and output

- Validate required inputs before Run: nonempty template in Simple/Record, selected resource in Web resource,
  and table logical name plus valid GUID in Record/Web resource. Context editors are multiline. Parse JSON
  locally as an object, rejecting invalid JSON, arrays, scalars and `null`, with an actionable inline error.
  Optional blank JSON is omitted.
  Keep inputs intact and do not send a request on validation failure.
- Show the selected mode and request state (idle, running, success or failure); prevent overlapping runs.
  Surface service, permission, missing resource/record, Liquid, tag and network errors without treating them
  as successful output. Clear or clearly mark stale results on a new request or failure. Keep the submitted
  mode and inputs associated with each response even if the user switches modes or tools while it runs.
- Provide **HTML** (selected by default), **Text** and **JSON** views of `Results` in all modes. Text is escaped, read-only and
  preserves the returned string. HTML is an inert, sanitized preview: no scripts, event handlers, forms,
  navigation or external resource/network loading; use an isolated sandbox without script or same-origin
  privileges, and never inject raw returned HTML into the app DOM. Make clear that the preview may omit
  unsafe content. JSON view parses the result and shows a formatted value only on success; on parse failure
  show an explicit error and retain the raw text. Do not confuse `Results` JSON with web-resource front matter.
- Metadata, resource selection/load, save, publish and render failures must be visible and distinguishable.
  Never imply access is granted just because a table or resource is listed. No client secrets are stored.

### Shared shell and lifecycle

Follow [APP-T1–T6 and APP-S1–S4](./specs.md#42-tool-lifecycle-and-isolation): tool-owned controls and
status, in-memory preservation of drafts, editor cursor/undo state, mode, results and status across tool
switches, active-tool-only shortcuts, hidden dialogs/focus, no overlapping tool requests and isolated
in-flight completions. Mode switching also preserves each mode's in-memory state. Navigation never runs,
saves or publishes. Respect global theme and accessibility requirements. Do not introduce history or
browser persistence for template drafts as a prerequisite; any future persisted tool data must be versioned
and environment/tool-scoped, with visible storage errors.

## 4. Delivery Plan

**Status:** tasks 1–7 are **implemented**. Unit tests, lint, build and headless layout/theme checks pass.
The checks that require an authenticated Local Play session are **pending verification**: real renders in all
modes (including FrontMatter), metadata loading, record lookup, web resource save/publish/retry and concurrency,
and permission-denied errors. See the [README](./README.md#specifications) for the list.
Each checkpoint is independently testable; later tasks build on earlier ones.

1. **Shell and draft foundation** (no dependencies): implement mode selector, labelled editors and Simple
   workspace layout with tool-owned state, theme and lifecycle. Verify keyboard navigation, 1024/1280 px
   layouts, mode/tool switching, draft/cursor retention, focus isolation and no unintended calls.
2. **Simple execution** (depends on 1): integrate `csp_Templates_RenderTemplate` and multiline object
   validation, running/error states and text results. Verify valid `Context`, invalid JSON, failure, overlap
   prevention, in-flight switching and a real authenticated render; confirm no Dataverse-aware action is used.
3. **Shared samples and result viewers** (depends on 2): add mode-aware samples, overwrite confirmation,
   safe HTML and JSON inspection, and tag/filter help. Verify sample cancellation and replacement, valid and
   invalid JSON output, escaped text, inert malicious HTML and documented tag syntax. Exercise Simple now;
   verify Record and Web resource samples as those modes become available.
4. **Record mode and metadata** (depends on 2–3): add tabbed record/context inputs, metadata-backed field
   insertion, record lookup and execution. Verify lookup disable/enable, search and selection, logical-name
   insertion at cursor, table changes/stale metadata, permission errors, missing/invalid inputs, an
   authenticated record render and additional-context override.
5. **Web resource load and render** (depends on 3–4): select and load an editable resource, retain drafts,
   run the published resource and expose front matter. Verify load failures, dirty-run warning, cancellation
   of replacement, sample behavior without publication, published-versus-draft results, rendered front matter
   and correct action/response shape using an authenticated environment.
6. **Explicit save and publish** (depends on 5): add confirmation, resource update, publication, concurrency
   protection and partial-failure recovery. Verify success, cancelled confirmation, save failure, publish
   failure/retry, concurrent change and edits during save; only a successful publish makes that saved revision
   eligible to be treated as published.
7. **Integration checkpoint** (depends on 1–6): verify all modes, tags and viewers against real permitted
   Dataverse resources, and repeat denial/failure, shell navigation, accessibility and theme checks. Run the
   existing tester tests, lint and build; document any environment-dependent checks not performed before
   declaring implementation complete.
