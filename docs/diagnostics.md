# Diagnostic reference

Errors make the selected file fail validation. Warnings are informational by default and become failures with `--strict`.

| Code | Severity | Meaning |
|---|---|---|
| `WG001` | Error | Workflow root is not a JSON object. |
| `WG002` | Error | `nodes` is missing, not an array, or empty. |
| `WG003` | Error | A node entry is not an object. |
| `WG004` | Error | Node name is missing or empty. |
| `WG005` | Error | Duplicate node name. |
| `WG006` | Error | Node ID is missing or empty. |
| `WG007` | Error | Duplicate node ID. |
| `WG008` | Error | Node type is missing or empty. |
| `WG009` | Error | Node parameters are not an object. |
| `WG010` | Error | Node position is not two finite numbers. |
| `WG011` | Error | Node type version is not a finite number. |
| `WG012` | Error | Node credentials are not an object. |
| `WG013` | Error | Credential reference is not an object. |
| `WG014` | Error | Credential name is missing or empty. |
| `WG015` | Error | Credential ID has an unsupported type. |
| `WG016` | Error | Workflow connections are missing or not an object. |
| `WG017` | Error | Connection source does not match a node name. |
| `WG018` | Error | Connection outputs are not an object. |
| `WG019` | Error | Output groups are not an array. |
| `WG020` | Error | An output group is not an array. |
| `WG021` | Error | A connection entry is not an object. |
| `WG022` | Error | Connection target name is missing or empty. |
| `WG023` | Error | Connection target does not match a node name. |
| `WG024` | Error | Connection type is missing or empty. |
| `WG025` | Error | Connection index is not a non-negative integer. |
| `WG026` | Error | Input file could not be read. |
| `WG027` | Error | Input file contains invalid JSON. |
| `WG101` | Warning | Node has no `parameters` property. |
| `WG102` | Warning | Connection type differs from its containing output key. |
| `WG103` | Warning | Node is not connected to any workflow edge. |
| `WG201` | Warning | Node parameters may contain a hardcoded secret. The value is never printed. |
| `WG202` | Warning | HTTP Request node has no positive timeout configured. |
| `WG203` | Warning | HTTP Request uses a plain HTTP URL instead of HTTPS. |
| `WG204` | Warning | HTTP Request is configured to ignore TLS certificate validation. |
| `WG205` | Warning | HTTP Request has credential references but authentication is set to `none`, so n8n may ignore those credentials. |
| `WG206` | Warning | An n8n expression contains a literal reference to a node name that does not exist in the workflow. |

`WG206` checks common literal reference forms in expression-mode parameter values: `$('Node Name')`, `$node["Node Name"]`, and `$items("Node Name")`. It cannot resolve dynamically computed node names, does not parse arbitrary Code node source, and does not determine whether a referenced node executes on the current branch. Treat it as a targeted static warning, not a proof that every expression is valid.

Every diagnostic includes a JSON path to help locate the affected field. Codes are intended to remain stable across compatible releases. Secret detection is heuristic: review each finding, and remember that a clean report cannot prove that a workflow contains no secrets.

The HTTP Request security checks follow n8n's node configuration: `allowUnauthorizedCerts` opts out of TLS certificate validation, and credential references paired with `authentication: "none"` may not be used. These checks inspect static exported fields only; dynamic URLs and runtime authentication behavior cannot be fully verified.
