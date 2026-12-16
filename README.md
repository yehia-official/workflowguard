<div align="center">

<img src="assets/workflowguard-logo.svg" alt="WorkflowGuard" width="112" />

# WorkflowGuard

### The preflight check for n8n workflows.

**Catch broken workflow structure and risky configuration before an export reaches review, import, or deployment.**

[![CI](https://github.com/yehia-official/workflowguard/actions/workflows/ci.yml/badge.svg)](https://github.com/yehia-official/workflowguard/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/@yehia-official/workflowguard?logo=npm)](https://www.npmjs.com/package/@yehia-official/workflowguard)
[![npm downloads](https://img.shields.io/npm/dm/@yehia-official/workflowguard)](https://www.npmjs.com/package/@yehia-official/workflowguard)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![License](https://img.shields.io/badge/License-MIT-2ea44f.svg)](LICENSE)

[Install](#-get-started) · [Checks](#-what-it-checks) · [GitHub Actions](#-put-it-in-ci) · [Diagnostics](docs/diagnostics.md)

</div>

---

## 
<p align="center">
  <img src="assets/readme-hero.svg" alt="WorkflowGuard validation pipeline" width="100%" />
</p>

A workflow can be valid JSON and still be unsafe to ship.

An n8n export may parse successfully while a connection points to a deleted node, an expression references a renamed node, or an HTTP Request is missing a timeout. These problems are easier and cheaper to fix before a workflow is imported or deployed.

**WorkflowGuard is a static preflight validator for exported n8n workflow JSON.** Run it locally, call it from Node.js, or make it a GitHub Actions quality gate.

<p align="center">
  <img src="assets/validation-pipeline.svg" alt="WorkflowGuard validation pipeline" width="100%" />
</p>

## At a glance

| For | What it provides |
| --- | --- |
| **n8n builders** | Fast feedback on malformed graphs, disconnected nodes, likely exposed secrets, and risky HTTP settings. |
| **Automation teams** | A repeatable check that can run before workflow imports and pull-request merges. |
| **Platform / security teams** | Stable diagnostic codes, JSON paths, text/JSON/SARIF reports, and CI annotations. |
| **Node.js tool authors** | A small validation API that can be embedded in another preflight process. |

## How the checks fit together

```mermaid
flowchart TD
    A["Export workflow JSON from n8n"] --> B["Parse and inspect structure"]
    B --> C["Validate nodes and connection graph"]
    C --> D["Audit secret and HTTP configuration"]
    D --> E["Check literal expression references"]
    E --> F{"Errors or strict warnings?"}
    F -->|No| G["PASS — continue your pipeline"]
    F -->|Yes| H["FAIL — fix the reported paths"]
    H --> I["Text / JSON / SARIF diagnostics"]
    G --> J["Import or deploy using your own process"]
```

## What it checks

<p align="center">
  <img src="assets/coverage-map.svg" alt="WorkflowGuard structural, security, reliability and expression checks" width="100%" />
</p>

### 1. Structure and connection integrity

- JSON parsing and workflow root shape.
- Required node names, IDs, and types.
- Duplicate node names and IDs.
- Parameter, position, type-version, and credential-reference shapes.
- Connection sources, destinations, output groups, types, and indexes.
- Disconnected-node warnings (n8n sticky notes are excluded from that warning).

### 2. Security and reliability signals

- Likely hardcoded secrets in node parameters. **Detected values are never printed.**
- HTTP Request nodes without a positive timeout.
- Static `http://` URLs that should normally use HTTPS.
- TLS certificate validation disabled.
- Credential references paired with `authentication: "none"`.

### 3. Literal expression-reference integrity

Common references to node names that no longer exist are flagged:

```js
$('Prepare Report')
$node["Prepare Report"]
$items("Prepare Report")
```

The check is deliberately scoped to expression-mode parameter values. It does not resolve computed names or inspect arbitrary JavaScript inside Code nodes.

## What a finding looks like

Diagnostics include a stable rule code, severity, JSON path, and a next step. For example:

```text
FAIL workflows/daily-report.json
  ERROR WG023 connections.Prepare Report.main[0][1].node
  Connection target does not exist: "Send Summary".

  WARNING WG202 nodes[4].parameters.options.timeout
  HTTP Request node has no positive timeout configured.
```

Errors fail validation. Warnings are advisory by default and become failures with `--strict`.

| Rule family | Coverage |
| --- | --- |
| `WG001–WG027` | JSON, workflow shape, nodes, IDs, and connections |
| `WG101–WG103` | Structural warnings and disconnected nodes |
| `WG201` | Heuristic likely-secret detection |
| `WG202–WG205` | HTTP timeout, transport, TLS, and authentication configuration |
| `WG206` | Literal references to missing node names |

See the [complete diagnostic reference](docs/diagnostics.md) for exact behavior and limitations.

## ⚡ Get started

**Requirements:** Node.js 22 or newer. WorkflowGuard has zero runtime dependencies.

Install it:

```bash
npm install --global @yehia-official/workflowguard
```

Check one export or a directory of exports:

```bash
workflowguard path/to/workflow.json
workflowguard ./workflows
```

Use strict mode in CI:

```bash
workflowguard ./workflows --strict
```

Choose a machine-readable report:

```bash
workflowguard ./workflows --format json
workflowguard ./workflows --format sarif > workflowguard.sarif
```

Or use it without a global install:

```bash
npx --yes --package=@yehia-official/workflowguard -- workflowguard ./workflows --strict
```

## Put it in GitHub Actions

The composite action adds file-level annotations and a Markdown job summary. Start with the minimal integration:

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

To publish results to GitHub Code Scanning, add `sarif-file: workflowguard.sarif` to the action and upload that file with `github/codeql-action/upload-sarif@v4`. That upload needs `security-events: write`; annotations and the job summary do not.

- [Composite action inputs](action.yml)
- [Consumer workflow example](examples/consumer-workflow.yml)
- [GitHub Actions integration guide](docs/github-actions.md)

## Use it as a Node.js library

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

The report contains `valid`, `file`, `nodeCount`, `connectionCount`, `errors`, and `warnings`.

## Design boundaries — what WorkflowGuard does not do

WorkflowGuard inspects **exported JSON statically**. A clean report is not proof that a workflow will execute successfully.

It does not run nodes, evaluate runtime expressions, verify that credentials exist or are authorized, call external APIs, validate business logic, or guarantee that a secret-pattern heuristic finds every secret. It also does not calculate source line numbers; each diagnostic identifies the relevant JSON path.

Use it as one layer in a responsible workflow lifecycle:

```mermaid
flowchart LR
    A["Static preflight<br/>WorkflowGuard"] --> B["Import into n8n"]
    B --> C["Test with safe data"]
    C --> D["Review credentials and permissions"]
    D --> E["Activate / deploy"]
```

## Development and verification

```bash
npm ci
npm run check
npm run validate:example
```

The repository CI runs syntax checks and tests on Node.js 22, 24, and 26, validates the example workflow, and checks SARIF output metadata.

## Contributing and security

Bug reports, focused pull requests, and sanitized real-world test feedback are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the [real-world testing feedback form](https://github.com/yehia-official/workflowguard/issues/new?template=real-world-feedback.yml).

**Using n8n in real projects?** I'm looking for 10 external testers for v0.5.0. See the [real-world testing call](https://github.com/yehia-official/workflowguard/issues/7) and share what worked, what didn't, and what the checks missed.

Do not publish exported production workflows, credentials, customer data, or secret values in an issue. Report suspected vulnerabilities privately using [SECURITY.md](SECURITY.md).

## License

MIT — see [LICENSE](LICENSE).

---

<div align="center">

**Built by [Yehia Mohammed](https://github.com/yehia-official)**

*Software Engineer · AI Product Builder · Developer Tools*

</div>
