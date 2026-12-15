<div align="center">

# WorkflowGuard

**Catch broken n8n workflow exports before they reach production.**

A dependency-free Node.js CLI and GitHub Action for structural, security, and reliability checks on exported n8n workflow JSON.

[![CI](https://github.com/yehia-official/workflowguard/actions/workflows/ci.yml/badge.svg)](https://github.com/yehia-official/workflowguard/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@yehia-official/workflowguard)](https://www.npmjs.com/package/@yehia-official/workflowguard)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-3DA639.svg)](LICENSE)

</div>

---

## Why WorkflowGuard?

An n8n workflow is more than a JSON file. Nodes refer to each other by name, connections have nested output groups, and credential references have their own structure. A small edit to an exported file can leave a workflow that imports poorly or is difficult to debug.

WorkflowGuard checks the parts of that contract that can be validated statically, before you import or deploy the workflow.

## What it checks

- Valid JSON and an object-shaped workflow root.
- A non-empty `nodes` array.
- Required node names, IDs, and types.
- Duplicate node names and IDs.
- Node parameter, position, type-version, and credential-reference shapes.
- A valid `connections` object and nested output groups.
- Connection source nodes, destination nodes, connection types, and non-negative output indexes.
- Disconnected nodes as warnings, with n8n sticky notes excluded from that warning.
- Likely hardcoded secrets in node parameters, with values deliberately omitted from diagnostics.
- HTTP Request nodes without a positive timeout, using cleartext `http://` URLs, or disabling TLS certificate validation.
- HTTP Request nodes that contain credential references while `authentication` is set to `none`, which can cause n8n to ignore those credentials.
- Literal expression references to deleted or renamed nodes, including `$('Node')`, `$node["Node"]`, and `$items("Node")`.

Expression-reference checks only resolve literal node names in expression-mode parameters; dynamic references, arbitrary Code node source, and branch execution order are outside this static check. WorkflowGuard reports stable diagnostic codes (`WG001`, `WG002`, …), JSON paths, and actionable messages. Secret scanning is heuristic and conservative; keep sensitive values in n8n Credentials or environment variables. Use `--strict` to make warnings fail CI. See the [diagnostic reference](docs/diagnostics.md) for the full code list.

## Quick start

**Requirements:** Node.js 22 or newer. WorkflowGuard has no runtime dependencies.

Install globally:

```bash
npm install --global @yehia-official/workflowguard
workflowguard ./workflows --strict
```

Or run it without a global install:

```bash
npx --yes --package=@yehia-official/workflowguard -- workflowguard ./workflows --strict
```

Validate one exported workflow:

```bash
workflowguard path/to/exported-workflow.json
```

Validate every JSON file in a directory (recursively):

```bash
workflowguard ./workflows
```

Get a machine-readable report:

```bash
workflowguard ./workflows --json
```

## Example output

```text
PASS examples/valid-workflow.json — 3 nodes, 2 connections

WorkflowGuard: 1/1 files passed; 3 nodes and 2 connections inspected.
```

A broken connection produces a precise diagnostic:

```text
FAIL workflows/daily-report.json — 6 nodes, 4 connections
  ERROR WG023 connections.Prepare Report.main[0][1].node: Connection target does not exist: "Send Summary".

WorkflowGuard: 0/1 files passed; 6 nodes and 4 connections inspected.
```

## GitHub Action

After the repository has a published `v1` tag, add this workflow to the repository that stores your n8n exports:

```yaml
name: Validate n8n exports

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
      - uses: yehia-official/workflowguard@v1
        with:
          path: workflows/
          strict: true
```

The composite action is defined at the repository root in [`action.yml`](action.yml). A complete consumer-workflow example is available in [`examples/consumer-workflow.yml`](examples/consumer-workflow.yml). That file is a template for a repository using WorkflowGuard; it is not the CI workflow that tests this project.

## Validation API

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

## Publish to your GitHub account

The source is prepared as a standalone repository. On Windows, after installing and authenticating [GitHub CLI](https://cli.github.com/) with `gh auth login`, run this script from the project folder:

```powershell
.\scripts\publish.ps1
```

It initializes Git, creates the public repository `yehia-official/workflowguard`, and pushes the source. The repository must not already exist. On other platforms, create an empty public repository with that name and push the `main` branch using Git.

After the CI run is green, create and push the first action tag:

```bash
git tag v1
git push origin v1
```

Only after the repository and tag exist will the documented `uses: yehia-official/workflowguard@v1` reference be available. npm publication is a separate release step.

## Development

```bash
npm install
npm run check
npm run validate:example
```

The CI workflow runs the test suite on Node.js 22, 24, and 26, checks JavaScript syntax, and validates the example workflow.

## Scope and limitations

WorkflowGuard is a **static structural validator**, not an n8n runtime or deployment service. A passing report does not prove that:

- credentials exist, are authorized, or can reach their services;
- third-party APIs are available or correctly configured;
- expressions, node-specific parameters, or business logic will behave as intended;
- a workflow is compatible with every n8n version or installed community node;
- a workflow will complete successfully when executed.

Run a manual test in your own n8n instance with safe test data before activating a workflow. WorkflowGuard does not execute workflows, read secret values, or make network requests.

## Contributing

Bug reports, focused pull requests, and additional regression fixtures are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Security

Please report suspected vulnerabilities privately as described in [SECURITY.md](SECURITY.md). Do not include real credentials or sensitive workflow data in public issues.

## License

MIT. See [LICENSE](LICENSE).

---

<div align="center">
<sub>Built by <a href="https://github.com/yehia-official">Yehia Mohammed</a> · Software Engineer &amp; AI Product Builder</sub>
</div>
