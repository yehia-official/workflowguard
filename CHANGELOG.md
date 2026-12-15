# Changelog

## 0.5.0 — GitHub-native CI reporting

- Add SARIF 2.1.0 output with stable rule IDs, diagnostic severity, JSON paths, and workflow file locations.
- Add `--format text|json|sarif` while preserving `--json` as a backward-compatible alias.
- Add `--sarif-file` to write SARIF alongside the regular terminal report.
- Emit GitHub Actions file annotations automatically, promoting warnings to error annotations in strict mode.
- Append a Markdown report with metrics and findings to `GITHUB_STEP_SUMMARY`.
- Add the optional `sarif-file` input to the composite action for GitHub Code Scanning uploads.
- Add regression coverage for report formats, GitHub annotations, job summaries, and SARIF file output.

## 0.4.0 — Expression reference integrity

- Detect literal n8n expression references to node names missing from the exported workflow (`WG206`).
- Cover modern `$('Node')`, legacy `$node["Node"]`, and `$items("Node")` reference forms.
- Keep the rule advisory to avoid treating dynamic references or branch execution semantics as statically provable.
- Add regression tests for missing, existing, legacy, dynamic, and sticky-note references.

## 0.3.0 — Safer HTTP Request configuration

- Warn when HTTP Request nodes use cleartext `http://` URLs.
- Warn when HTTP Request nodes disable TLS certificate validation.
- Detect HTTP Request nodes that contain credential references while authentication is set to `none`.
- Add regression tests for secure URLs, expressions, TLS validation, and credential authentication modes.
- Document the additional security diagnostics and npm CLI installation commands.

## 0.2.0 — Security and reliability checks

- Detect likely hardcoded secrets in node parameters without printing secret values.
- Warn when HTTP Request nodes do not define a positive timeout.
- Add regression tests for secret redaction, environment expressions, placeholders, and timeout configuration.

## 0.1.0 — Initial development release

- Add a dependency-free Node.js validator for exported n8n workflow structure.
- Validate nodes, unique names and IDs, credentials metadata, and connection graphs.
- Add CLI support for files, directories, strict mode, and JSON reports.
- Add a composite GitHub Action and example consumer workflow.
- Add regression tests and a Node.js 22/24/26 CI matrix.
