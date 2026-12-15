# Changelog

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
