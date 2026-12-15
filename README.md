<div align="center">

<img src="assets/workflowguard-logo.svg" alt="WorkflowGuard logo" width="148" />

<h1>WorkflowGuard</h1>

<p><strong>Validate n8n workflows before they reach production.</strong></p>

<p>A dependency-free Node.js CLI, static validator, and GitHub Action for catching structural issues, risky HTTP settings, exposed secrets, and broken node references in exported n8n workflow JSON.</p>

<p>
  <a href="https://github.com/yehia-official/workflowguard/actions/workflows/ci.yml"><img src="https://github.com/yehia-official/workflowguard/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://www.npmjs.com/package/@yehia-official/workflowguard"><img src="https://img.shields.io/npm/v/@yehia-official/workflowguard" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/@yehia-official/workflowguard"><img src="https://img.shields.io/npm/dm/@yehia-official/workflowguard" alt="npm downloads" /></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white" alt="Node.js 22+" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-3DA639.svg" alt="MIT License" /></a>
</p>

<p>
  <a href="#quick-start">Quick start</a> ·
  <a href="#what-it-checks">What it checks</a> ·
  <a href="#github-actions">GitHub Actions</a> ·
  <a href="docs/diagnostics.md">Diagnostics</a>
</p>

</div>

---

## Why WorkflowGuard?

An n8n workflow can be valid JSON and still contain broken connections, references to renamed nodes, or unsafe HTTP Request settings. Those issues are easier to catch before a workflow is imported, merged, or deployed.

**WorkflowGuard is a preflight quality and security gate for exported n8n workflows.** It inspects workflow files locally, reports actionable diagnostics with stable codes and JSON paths, and can turn warnings into CI failures.

It does not execute workflows, contact your services, or print detected secret values.

## How it works

<p align="center">
  <img src="assets/validation-pipeline.svg" alt="WorkflowGuard pipeline: n8n export, structural validation, security audit, and actionable report" width="100%" />
</p>

Use the same validator from your terminal or in a GitHub Actions workflow.

## What it checks

<p align="center">
  <img src="assets/coverage-map.svg" alt="WorkflowGuard coverage across structure and connections, security hygiene, and expression integrity" width="100%" />
</p>

### 1. Workflow structure and connections

- Valid JSON and an object-shaped workflow root.
- A non-empty `nodes` array.
- Required node names, IDs, and types.
- Duplicate node names and IDs.
- Node parameter, position, type-version, and credential-reference shapes.
- Connection objects, nested output groups, source nodes, destination nodes, connection types, and non-negative output indexes.
- Disconnected-node warnings, with n8n sticky notes excluded from that warning.

### 2. Security and reliability signals

- Likely hardcoded secrets in node parameters. **Secret values are never included in diagnostics.**
- HTTP Request nodes without a positive timeout.
- Plain `http://` URLs instead of HTTPS.
- HTTP Request nodes configured to ignore TLS certificate validation.
- Credential references paired with `authentication: "none"`, which can cause n8n to ignore those credentials.

### 3. Expression reference integrity

WorkflowGuard detects common literal references to node names that do not exist in the exported workflow:

```js
$('Prepare Report')
$node["Prepare Report"]
$items("Prepare Report")
```

This check runs on expression-mode parameter values. It does not resolve dynamically computed names, parse arbitrary Code node source, or determine branch execution order. The finding is a warning, not proof that an expression will fail at runtime.

## Quick start

**Requirements:** Node.js 22 or newer. WorkflowGuard has zero runtime dependencies.

Install globally:

```bash
npm install --global @yehia-official/workflowguard
```

Validate one exported workflow:

```bash
workflowguard path/to/workflow.json
```

Validate a directory recursively:

```bash
workflowguard ./workflows
```

Make warnings fail validation (useful in CI):

```bash
workflowguard ./workflows --strict
```

Get a machine-readable JSON report:

```bash
workflowguard ./workflows --format json
```

Generate a SARIF 2.1.0 report on standard output:

```bash
workflowguard ./workflows --format sarif > workflowguard.sarif
```

Or write SARIF to a file while keeping the normal terminal output:

```bash
workflowguard ./workflows --sarif-file workflowguard.sarif
```

The existing `--json` flag remains supported as an alias for `--format json`. JSON and SARIF modes keep standard output machine-readable. In GitHub Actions, those modes still append the job summary, but annotations are emitted in the default text mode. Use `--sarif-file` when you need SARIF and annotations in the same run.

Prefer not to install globally? Run it with npx:

```bash
npx --yes --package=@yehia-official/workflowguard -- workflowguard ./workflows --strict
```

## Example output

A clean workflow:

```text
PASS examples/valid-workflow.json — 3 nodes, 2 connections

WorkflowGuard: 1/1 files passed; 3 nodes and 2 connections inspected.
```

A broken connection:

```text
FAIL workflows/daily-report.json — 6 nodes, 4 connections
  ERROR WG023 connections.Prepare Report.main[0][1].node: Connection target does not exist: "Send Summary".

WorkflowGuard: 0/1 files passed; 6 nodes and 4 connections inspected.
```

Each diagnostic includes a stable code, severity, JSON path, and actionable message. Errors fail validation; warnings are informational by default and become failures with `--strict`.

## GitHub Actions

The composite action automatically adds file-level annotations for each finding and appends a Markdown report to the GitHub Actions job summary. No extra permission is needed for these two features.

```yaml
name: Validate n8n workflows

on:
  pull_request:
    paths:
      - "workflows/**/*.json"

permissions:
  contents: read

jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Validate workflows
        uses: yehia-official/workflowguard@v1
        with:
          path: workflows/
          strict: true
```

Set `strict: false` (the default) when warnings should remain advisory. In strict mode, warning annotations are promoted to error annotations and the step fails when any warning is found.

### Optional: upload findings to GitHub Code Scanning

Set `sarif-file` to also generate a SARIF 2.1.0 file. Then upload it with GitHub's SARIF upload action:

```yaml
permissions:
  contents: read
  security-events: write

jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Validate workflows
        uses: yehia-official/workflowguard@v1
        with:
          path: workflows/
          strict: true
          sarif-file: workflowguard.sarif

      - name: Upload WorkflowGuard results
        if: always() && hashFiles('workflowguard.sarif') != ''
        uses: github/codeql-action/upload-sarif@v4
        with:
          sarif_file: workflowguard.sarif
          category: workflowguard
```

The `security-events: write` permission is required for the upload step. The SARIF upload is optional; annotations and the job summary work without it. See [GitHub Actions integration](docs/github-actions.md) for details.

- [Composite action definition](action.yml)
- [Consumer workflow example](examples/consumer-workflow.yml)
- [CI workflow for this project](.github/workflows/ci.yml)

## Validation API

WorkflowGuard also exposes `validateWorkflow` for Node.js projects:

```js
import { readFile } from "node:fs/promises";
import { validateWorkflow } from "@yehia-official/workflowguard";

const workflow = JSON.parse(await readFile("workflow.json", "utf8"));
const report = validateWorkflow(workflow, { file: "workflow.json" });

if (!report.valid) {
  console.error(report.errors);
  process.exitCode = 1;
}
```

The report contains `valid`, `file`, `nodeCount`, `connectionCount`, `errors`, and `warnings`. Each diagnostic includes a code, JSON path, and message.

## Diagnostic reference

| Code range | What it covers |
| --- | --- |
| `WG001–WG027` | Invalid JSON, malformed workflow structure, nodes, and connections |
| `WG101–WG103` | Structural warnings, connection mismatches, and disconnected nodes |
| `WG201` | Heuristic detection of likely hardcoded secrets |
| `WG202–WG205` | HTTP Request timeout, transport, TLS, and credential/authentication checks |
| `WG206` | Literal expression references to missing node names |

See **[the complete diagnostic reference](docs/diagnostics.md)** for every code and its behavior.

## Scope and limitations

WorkflowGuard performs **static checks on exported JSON**. A passing report does not prove that a workflow will execute successfully.

It does not verify that credentials exist or are authorized, that external APIs are available, that node-specific business logic is correct, or that an expression behaves as intended at runtime. Secret detection is heuristic and can produce false positives or miss values that do not match its patterns. GitHub annotations point to the workflow file; the JSON path in each finding identifies the field because WorkflowGuard does not currently calculate source line numbers.

Use it alongside your n8n review and security practices, then test important workflows in your own n8n instance with safe data before activating them. WorkflowGuard complements runtime testing; it does not replace it.

## Development

Clone the repository and run the checks:

```bash
npm install
npm run check
npm run validate:example
```

The test suite runs with Node.js 22, 24, and 26 in GitHub Actions.

## Contributing

Bug reports, focused pull requests, and additional regression fixtures are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## Real-world testing

WorkflowGuard is looking for n8n builders to try it on real development workflows and CI pipelines.

Install it with npm:

```bash
npm install --global @yehia-official/workflowguard
workflowguard ./workflows --strict
```

Or run it without a global install:

```bash
npx --yes --package=@yehia-official/workflowguard -- workflowguard ./workflows --strict
```

We would especially value reports about confusing diagnostics, false positives, missed issues, and setup friction. Share your experience through the [real-world testing feedback form](https://github.com/yehia-official/workflowguard/issues/new?template=real-world-feedback.yml).

**Privacy:** Do not upload exported production workflows, credentials, customer data, or screenshots containing sensitive information. Share sanitized diagnostic output and the minimum context needed to reproduce the issue.

## Security

Please report suspected vulnerabilities privately using the instructions in [SECURITY.md](SECURITY.md). Do not include real credentials or sensitive workflow exports in public issues.

## License

WorkflowGuard is released under the [MIT License](LICENSE).

---

<div align="center">

**Built by [Yehia Mohammed](https://github.com/yehia-official)**

*Software Engineer & AI Product Builder*

</div>