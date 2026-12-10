# Spark Code
Code components for the Power Platform and Dynamics 365.

# Installation
Install the managed solution `SparkCode_managed.zip` from this repository's Releases page in your target Dataverse environment.

The Releases page also includes `SparkCodeTest.zip`, an unmanaged solution containing example flows and apps that use the **SparkCode** APIs. Import it into a **development or test** environment after installing the managed **SparkCode** solution.

> **Warning:** Do not deploy the unmanaged **SparkCodeTest** solution to a **production** environment.

### Saving and releasing solutions

Run **Save SparkCode Solutions** on the branch of an existing pull request to include its committed solution changes in that PR. It exports and saves the current Dev solution versions without incrementing them or uploading artifacts. Branch protection prevents direct saves to `main`.

After merging, run **Build and Release SparkCode Solutions** on `main` to register the APIs, run both test projects, increment the Dev solution versions, and export fresh packages. Every successful run uploads the packages as the `SparkCode` Actions artifact. Select `create_release` to also create a draft release using the managed solution and unmanaged examples from that export. These packages reflect the Dev environment at export time; the workflow does not verify that its contents match the checked-out source.

# Custom APIs
Dataverse Custom APIs are server-side actions exposed through the Dataverse Web API and SDK. They accept named parameters, run server logic, and return JSON responses.

These custom APIs can be consumed from Power Automate flows, classic workflows, and Canvas apps/custom pages.

## Power Automate

To use a custom API in your flow:
1. Add the Microsoft Dataverse connector (current environment).
1. Action: "Perform a bound action" or "Perform an unbound action".
1. Provide the custom API name and JSON input parameters.

## Canvas Apps and Pages

In Canvas Apps and Custom Pages:
1. Make a connection to the Environment table of Dataverse.
1. Call the custom API by name.
1. Pass the input parameters.
1. Process the returned results in Power Fx.

## Classic (legacy) Workflows / Processes

Classic workflow designer can call registered Actions via the "Perform Action" step.

# Included Custom APIs

This repository includes several Dataverse Custom APIs. Each entry below shows the class name and a short description.

## Dataverse
- **CalculateRollupField**: Triggers Dataverse rollup field recalculation for a target record.
- **CountFetchXml**: Executes a FetchXML query and returns the number of records it matches.
- **GetViewData**: Retrieves records from a Dataverse saved view by ViewId or by TableName and ViewName.
- **PublishWebResource**: Publishes a Dataverse web resource by name.
- **RunFetchXml**: Executes a FetchXML query and returns the results.
- **RunSQL**: Executes a SQL query against the Dataverse TDS endpoint and returns the results.

## Data
- **Join**: Joins two JSON arrays by matching key fields and returns merged records.
- **ParseCsv**: Parses CSV data and returns rows as an expando object.
- **Select**: Performs a JSONQuery select on the specified data and returns the results.
- **XmlToJson**: Converts an XML string to JSON.

## Other
- **HttpRequest**: Performs an HTTP request with optional body and `{{paramN}}` placeholder replacement.
- **RunCSharp**: Compiles and executes C# 4.0 code at runtime, supporting optional custom type definitions (`Types`), typed input/output conversion (`InputTypeName` / `OutputTypeName`), input payloads, and custom assembly/usings. `Log(message)` collects messages returned in `Logs`. Compiler and runtime failures return JSON diagnostic arrays in `CompilerErrors` and `RuntimeErrors`, respectively.

## PDF
- **ExtractImages**: Extracts embedded JPEG images from a Base64-encoded PDF and returns each unique image as Base64.
- **ExtractPages**: Accepts a Base64-encoded PDF (`InputPdf`) and one-based `PageFrom` / `PageTo` values, extracts that inclusive page range, and returns the resulting PDF as Base64 in `Results`.
- **Info**: Returns the page count, PDF version, and available document metadata from a Base64-encoded PDF.

## PowerApps
- **GetCanvasAppAttribute**: Returns the string value of an attribute of a canvas app, given the app's unique name.
- **GetMDAAttribute**: Returns the string value of an attribute of a model-driven app, given the app's unique name.
- **GetOrganizationDetails**: Returns the details of the current organization, including its endpoints.
- **GetOrganizationUrl**: Returns the URL of the current environment for a given endpoint type (`WebApplication` by default, `OrganizationService` or `OrganizationDataService`).

## Templates
- **GetFrontMatter**: Extracts YAML front matter from a text input and returns it together with the remaining body.
- **RenderDataverseTemplate**: Renders a [Liquid](https://github.com/sebastienros/fluid) template by sourcing context values from an optional Dataverse record and optional additional context.
- **RenderTemplate**: Renders a [Liquid](https://github.com/sebastienros/fluid) template using the provided JSON context data.
- **RenderWebResourceTemplate**: Renders a [Liquid](https://github.com/sebastienros/fluid) template stored in a Dataverse web resource by sourcing context values from an optional Dataverse record and optional additional context.

See [Liquid Templates](./templates.md) for a full explanation of Liquid templates, how to use them with these APIs, and the special tags they support.

## Text
- **Base64Decode**: Converts a Base64 encoded string into a UTF8 string.
- **Base64Encode**: Converts a UTF8 string into a Base64 encoded string.
- **Parse**: Converts a text value to different data types.
- **ParseURL**: Parses a URL and returns its parts.
- **RegexMatches**: Captures all matches of a regular expression over an input text.
- **RegexReplace**: Runs a regular expression replacement over the provided input text.
- **ReplaceParams**: Replaces parameter placeholders in text with provided values.

## Zip
- **AppendFile**: Adds a Base64 file to a zip file at the given path. If no zip file is provided, a new one is created.

# Security Notes
Take these recommendations into account when using the included custom APIs:

- **RunSQL**: Keep SQL inputs restricted and trusted. Avoid exposing this API to broad caller scopes.
- **RunCSharp**: Treat dynamic code execution as privileged functionality. Restrict who can invoke it.
- **HttpRequest**: Only allow trusted outbound destinations and carefully validate request parameters.
- Apply least-privilege principles to all users, service principals, and app roles that can execute custom APIs.


# Contributor Workflow

Take a look at this section if you want to contribute to this repository.

## Prerequisites
- .NET SDK installed and available in PATH.
- For deployment and integration tests: a Dataverse environment where you can install managed solutions, permissions to import solutions and execute custom APIs, and the appropriate connection strings described below.

## Build and deploy SparkCode.API

- A tool is provided to build and deploy the `SparkCode.API` assembly and automatically register the included custom APIs in a Dataverse environment. The tool uses the headers xml documentation to understand the input/output parameters of each API and register them accordingly.

- To run the deployment tool:
-- Build the solution in either Debug or Release configuration.
-- Set the `DATAVERSE_CONNECTION_STRING_SPARK_CODE` environment variable to a valid connection string for your target Dataverse environment. Use this powershell command to register the environment variable:
`[System.Environment]::SetEnvironmentVariable('DATAVERSE_CONNECTION_STRING_SPARK_CODE', 'AuthType=ClientSecret;Url=https://url.crm.dynamics.com;AppId=XXX;ClientSecret=YYY', 'User')`
-- Run the SparkCode.APIRegistrationTool to register the APIs in your target Dataverse environment.

## Test

- Restore the solution's packages with `nuget restore ./src/assemblies/SparkCode.sln`. The test projects target .NET Framework 4.6.2 and require its targeting pack and a compatible test runtime.

- **Disconnected unit tests**: `SparkCode.Tests` must always remain fully disconnected. It must not access Dataverse, registered custom APIs, Power Platform metadata, or any other network service, and does not require credentials or deployment.
	- `dotnet test ./src/assemblies/SparkCode.Tests/SparkCode.Tests.csproj --configuration Release`

- **Integration tests**: `SparkCode.API.Tests` is the designated suite for tests requiring a live Dataverse environment or registered custom APIs.
	- Run the deployment tool first to register the APIs in the target environment.
	- Set `DATAVERSE_CONNECTION_STRING_TESTS` to a valid connection string for that environment. For example, in PowerShell:
	  `[System.Environment]::SetEnvironmentVariable('DATAVERSE_CONNECTION_STRING_TESTS', 'AuthType=ClientSecret;Url=https://url.crm.dynamics.com;AppId=XXX;ClientSecret=YYY', 'User')`
	- `dotnet test ./src/assemblies/SparkCode.API.Tests/SparkCode.API.Tests.csproj --configuration Release`

Before adding a test, classify its external dependencies and put it in the appropriate suite. Shared test support must not introduce an implicit live connection into `SparkCode.Tests`.

### Pull request validation

PRs changing `src/assemblies/**` run **PR assemblies validation / Disconnected tests and package** on Windows without Dataverse credentials. It restores and builds the solution, runs all `SparkCode.Tests` tests, retains TRX and Cobertura reports, and checks the `SparkCode.API` package framework and assembly layout to prevent the regression in [#13](https://github.com/creativityspark/spark-code/issues/13). Skipped tests are listed in the job summary and should be reviewed. A static check catches common live-service references, but does not replace review of test dependencies.

Coverage of the `SparkCode` core assembly is collected with the same Release configuration for the PR merge commit and its exact target-branch commit (the `main` baseline for PRs targeting `main`). Aggregate production line coverage must not decrease; at least 80% of changed executable production lines must be covered. Generated files and test assemblies are excluded. The summary shows both rates, their delta, and uncovered changed lines; missing or invalid coverage fails the check. The baseline is rebuilt rather than taken from an artifact supplied by the PR.

Before making the job required in branch protection, verify the collector and gate on `windows-latest` against an assembly-changing PR. A path-filtered workflow can remain pending for unrelated PRs if configured as a required check; branch protection or rulesets must account for that GitHub behavior. Repository administrators must configure branch protection separately. The existing manually dispatched **Build and Test SparkCode Assemblies** workflow runs `SparkCode.API.Tests` against the protected `Dev` Dataverse environment; it is separate from the credential-free PR check.

## Architecture

The main goal of the architecture used in this solution is to maximize simplicity and reusability, allowing every custom API to be used in as many places as possible.

We also include unit tests. To make testing easier, we separate the core logic from custom API plumbing code.

This approach minimizes duplicated code.

Solution structure:
```
SparkCode:              Core logic of every custom API.
SparkCode.Tests:        Fully disconnected unit tests of the core logic.
SparkCode.API:          API plumbing code. This library exposes the core logic to Dataverse.
SparkCode.API.Tests:    Integration tests requiring live Dataverse or registered custom APIs.
```
This library is compiled as a [plugin package](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/build-and-package#all-projects-must-be-in-the-sdk-style) so additional dependencies can be included when needed.

Custom APIs can return [Expando](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/webapi/reference/expando?view=dataverse-latest) objects. Compared to plain JSON text, Expando output in Power Automate usually avoids extra parsing because the editor recognizes the returned structure directly.

However, APIs that use Expando output cannot be used in classic workflows. To keep compatibility, some APIs are registered twice: one Expando version and one `Json`-suffixed version that returns JSON text.

## Troubleshooting
- If deployment fails, verify `DATAVERSE_CONNECTION_STRING_SPARK_CODE` is set in the current shell/user context.
- If custom actions are not visible in Power Automate, confirm the managed solution is imported in the same target environment.
- If integration tests fail, confirm APIs are deployed and that test credentials have permission to execute them.
- If registration fails, rerun the deployment script in the same configuration (Debug/Release) for both projects.