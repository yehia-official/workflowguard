# GitHub Actions integration

WorkflowGuard's composite action provides three CI reporting paths:

1. **Workflow annotations:** every finding is emitted as a GitHub `warning` or `error` annotation attached to its workflow JSON file. In strict mode, warning findings become error annotations.
2. **Job summary:** a Markdown report is appended to `GITHUB_STEP_SUMMARY`, including file counts, node and connection totals, and each finding.
3. **SARIF 2.1.0:** an optional SARIF file can be uploaded to GitHub Code Scanning.

Annotations and the job summary are automatic when the CLI runs inside GitHub Actions. They do not require additional permissions. They are emitted in the default text mode; JSON and SARIF stdout modes remain machine-readable.

## Basic validation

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

## Upload SARIF to Code Scanning

The `sarif-file` action input writes a SARIF report in addition to the normal terminal output. This keeps annotations and the job summary active in the same run.

```yaml
name: Validate n8n workflows

on:
  pull_request:
    paths:
      - "workflows/**/*.json"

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

      - name: Upload WorkflowGuard SARIF
        if: always() && hashFiles('workflowguard.sarif') != ''
        uses: github/codeql-action/upload-sarif@v4
        with:
          sarif_file: workflowguard.sarif
          category: workflowguard
```

`security-events: write` is required by the SARIF upload action. If Code Scanning is unavailable for your repository, omit the upload step and its permission; file annotations and the job summary still work.

## CLI output formats

```bash
# Machine-readable JSON
workflowguard ./workflows --format json

# SARIF 2.1.0 to stdout (useful for piping or redirection)
workflowguard ./workflows --format sarif > workflowguard.sarif

# Write SARIF while retaining the regular terminal output
workflowguard ./workflows --sarif-file workflowguard.sarif
```

The legacy `--json` option remains an alias for `--format json`. Machine-readable JSON and SARIF modes do not append annotation commands to stdout, so redirected output remains valid. The Actions job summary is still written when `GITHUB_STEP_SUMMARY` is available.

## Annotation locations

Annotations identify the workflow file. The diagnostic's JSON path (for example, `nodes[2].parameters.url`) identifies the affected field. WorkflowGuard does not currently map JSON paths to source line numbers, so annotations are file-level rather than line-level.
