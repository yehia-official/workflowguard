const isRecord = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isNonEmptyString = (value) =>
  typeof value === "string" && value.trim().length > 0;

const secretLabelPattern = /(?:api[_ -]?key|access[_ -]?token|refresh[_ -]?token|authorization|client[_ -]?secret|password|passwd|private[_ -]?key|secret)/i;
const secretValuePatterns = [
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9_]{30,}\b/,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
  /\bAIza[0-9A-Za-z_-]{30,}\b/,
  /\bsk_(?:live|test)_[A-Za-z0-9]{16,}\b/,
  /\bBearer\s+[A-Za-z0-9._~+\/-]{20,}/i,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
];

function isTemplatedOrPlaceholder(value) {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (/\{\{[\s\S]*?\}\}/.test(trimmed)) return true;
  if (/^(?:=\s*)?(?:\$env\.|\$vars\.|process\.env\.)/i.test(trimmed)) return true;
  if (/^(?:your|replace|change|insert|example|sample|dummy|fake|placeholder|test)[ _-]/i.test(trimmed)) return true;
  if (/^(?:<[^>]+>|\*{3,}|redacted|not set|n\/a)$/i.test(trimmed)) return true;
  return false;
}

function inspectForHardcodedSecrets(value, jsonPath, addWarning, seenPaths, label = "") {
  if (typeof value === "string") {
    const hasTemplateExpression = /\\{\\{[\\s\\S]*?\\}\\}/.test(value);
    const candidate = hasTemplateExpression
      ? value.replace(/\\{\\{[\\s\\S]*?\\}\\}/g, "").replace(/^\\s*=\\s*$/, "").trim()
      : value.trim();

    // Inspect the literal parts around n8n expressions. A dynamic-only value such as
    // "Bearer {{$env.API_TOKEN}}" is not a hardcoded secret, but a real token next to
    // an expression must not be hidden from the scanner.
    if (isTemplatedOrPlaceholder(candidate)) return;
    if (hasTemplateExpression && /^(?:Bearer|Basic)\\s*$/i.test(candidate)) return;

    const labelledSecret = secretLabelPattern.test(label);
    const recognisedSecret = secretValuePatterns.some((pattern) => pattern.test(candidate));
    if ((labelledSecret || recognisedSecret) && !seenPaths.has(jsonPath)) {
      seenPaths.add(jsonPath);
      addWarning(
        "WG201",
        jsonPath,
        "Potential hardcoded secret in node parameters. Move it to n8n Credentials or an environment variable. The value is intentionally not shown.",
      );
    }
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((item, index) => inspectForHardcodedSecrets(item, `${jsonPath}[${index}]`, addWarning, seenPaths));
    return;
  }

  if (!isRecord(value)) return;

  const fieldLabel = [value.name, value.key, value.parameter].find(isNonEmptyString) ?? "";
  for (const [key, child] of Object.entries(value)) {
    const childPath = `${jsonPath}.${key}`;
    const label = key === "value" && fieldLabel ? fieldLabel : key;
    inspectForHardcodedSecrets(child, childPath, addWarning, seenPaths, label);
  }
}

const nodeReferencePatterns = [
  /\$\(\s*(["'])((?:\\.|[^\\])*?)\1\s*(?=[,)])/g,
  /\$node\s*\[\s*(["'])((?:\\.|[^\\])*?)\1\s*\]/g,
  /\$items\s*\(\s*(["'])((?:\\.|[^\\])*?)\1\s*(?=[,)])/g,
];

function decodeReferenceName(value) {
  return value.replace(/\\(["'\\])/g, "$1");
}

function inspectExpressionNodeReferences(value, jsonPath, knownNodeNames, addWarning, seenPaths) {
  if (typeof value === "string") {
    // Only inspect n8n expression-mode values. Arbitrary prose and dynamic node names
    // cannot be resolved reliably from a static export.
    if (!value.includes("{{") || !value.includes("}}")) return;

    for (const pattern of nodeReferencePatterns) {
      pattern.lastIndex = 0;
      for (const match of value.matchAll(pattern)) {
        const referencedName = decodeReferenceName(match[2]);
        const findingKey = jsonPath + "\0" + referencedName;
        if (!referencedName || knownNodeNames.has(referencedName) || seenPaths.has(findingKey)) continue;
        seenPaths.add(findingKey);
        addWarning(
          "WG206",
          jsonPath,
          "Expression references a node that does not exist in this workflow: " + JSON.stringify(referencedName) + ". Check whether the node was deleted or renamed.",
        );
      }
    }
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      inspectExpressionNodeReferences(item, jsonPath + "[" + index + "]", knownNodeNames, addWarning, seenPaths),
    );
    return;
  }

  if (!isRecord(value)) return;
  for (const [key, child] of Object.entries(value)) {
    inspectExpressionNodeReferences(child, jsonPath + "." + key, knownNodeNames, addWarning, seenPaths);
  }
}
function inspectHttpRequestNode(node, basePath, addWarning) {
  const parameters = isRecord(node.parameters) ? node.parameters : {};
  const url = parameters.url;

  // Static URLs can be checked safely. Expressions are deliberately left to n8n runtime.
  if (typeof url === "string" && /^\s*http:\/\//i.test(url) && !url.includes("{{")) {
    addWarning(
      "WG203",
      basePath + ".parameters.url",
      "HTTP Request uses an unencrypted HTTP URL. Prefer HTTPS for external services; plain HTTP may expose data in transit.",
    );
  }

  if (parameters.allowUnauthorizedCerts === true) {
    addWarning(
      "WG204",
      basePath + ".parameters.allowUnauthorizedCerts",
      "HTTP Request is configured to ignore TLS certificate validation. Keep certificate validation enabled outside controlled testing.",
    );
  }

  if (parameters.authentication === "none" && isRecord(node.credentials) && Object.keys(node.credentials).length > 0) {
    addWarning(
      "WG205",
      basePath + ".parameters.authentication",
      "Credential references are present while HTTP Request authentication is set to none. n8n may ignore those credentials; choose a credential-backed authentication mode or remove the unused reference.",
    );
  }

  const timeout = isRecord(parameters.options) ? parameters.options.timeout : undefined;
  if (typeof timeout !== "number" || !Number.isFinite(timeout) || timeout <= 0) {
    addWarning(
      "WG202",
      basePath + ".parameters.options.timeout",
      "HTTP Request node has no positive timeout configured. Set a finite timeout to avoid requests hanging indefinitely.",
    );
  }
}
/**
 * Validate the portable structure of an exported n8n workflow.
 * This deliberately does not attempt to execute nodes or verify external credentials.
 *
 * @param {unknown} workflow Parsed workflow JSON.
 * @param {{ file?: string }} [options]
 * @returns {{ valid: boolean, file: string, nodeCount: number, connectionCount: number, errors: Array<{code:string,path:string,message:string}>, warnings: Array<{code:string,path:string,message:string}> }}
 */
export function validateWorkflow(workflow, options = {}) {
  const errors = [];
  const warnings = [];
  const file = options.file ?? "<input>";
  const addError = (code, path, message) => errors.push({ code, path, message });
  const addWarning = (code, path, message) => warnings.push({ code, path, message });

  if (!isRecord(workflow)) {
    addError("WG001", "$", "Workflow root must be a JSON object.");
    return { valid: false, file, nodeCount: 0, connectionCount: 0, errors, warnings };
  }

  const nodes = workflow.nodes;
  if (!Array.isArray(nodes) || nodes.length === 0) {
    addError("WG002", "nodes", "Workflow must contain a non-empty nodes array.");
  }

  const nodeNames = new Set();
  const nodeIds = new Set();
  const connectedNodes = new Set();
  const knownNodeNames = new Set();
  const safeNodes = Array.isArray(nodes) ? nodes : [];
  let connectionCount = 0;

  safeNodes.forEach((node, index) => {
    const basePath = `nodes[${index}]`;
    if (!isRecord(node)) {
      addError("WG003", basePath, "Node must be a JSON object.");
      return;
    }

    if (!isNonEmptyString(node.name)) {
      addError("WG004", `${basePath}.name`, "Node name must be a non-empty string.");
    } else {
      if (nodeNames.has(node.name)) {
        addError("WG005", `${basePath}.name`, `Duplicate node name: ${JSON.stringify(node.name)}.`);
      }
      nodeNames.add(node.name);
      knownNodeNames.add(node.name);
    }

    if (!isNonEmptyString(node.id)) {
      addError("WG006", `${basePath}.id`, "Node id must be a non-empty string.");
    } else {
      if (nodeIds.has(node.id)) {
        addError("WG007", `${basePath}.id`, `Duplicate node id: ${JSON.stringify(node.id)}.`);
      }
      nodeIds.add(node.id);
    }

    if (!isNonEmptyString(node.type)) {
      addError("WG008", `${basePath}.type`, "Node type must be a non-empty string.");
    }

    if (node.parameters !== undefined && !isRecord(node.parameters)) {
      addError("WG009", `${basePath}.parameters`, "Node parameters must be an object when present.");
    } else if (node.parameters === undefined) {
      addWarning("WG101", `${basePath}.parameters`, "Node has no parameters property.");
    } else {
      inspectForHardcodedSecrets(node.parameters, `${basePath}.parameters`, addWarning, new Set());
    }

    if (node.type === "n8n-nodes-base.httpRequest") {
      inspectHttpRequestNode(node, basePath, addWarning);
    }

    if (node.position !== undefined) {
      if (
        !Array.isArray(node.position) ||
        node.position.length !== 2 ||
        !node.position.every((coordinate) => typeof coordinate === "number" && Number.isFinite(coordinate))
      ) {
        addError("WG010", `${basePath}.position`, "Node position must contain exactly two finite numbers.");
      }
    }

    if (node.typeVersion !== undefined && (typeof node.typeVersion !== "number" || !Number.isFinite(node.typeVersion))) {
      addError("WG011", `${basePath}.typeVersion`, "Node typeVersion must be a finite number when present.");
    }

    if (node.credentials !== undefined) {
      if (!isRecord(node.credentials)) {
        addError("WG012", `${basePath}.credentials`, "Node credentials must be an object when present.");
      } else {
        for (const [credentialType, reference] of Object.entries(node.credentials)) {
          const credentialPath = `${basePath}.credentials.${credentialType}`;
          if (!isRecord(reference)) {
            addError("WG013", credentialPath, "Credential reference must be an object.");
            continue;
          }
          if (!isNonEmptyString(reference.name)) {
            addError("WG014", `${credentialPath}.name`, "Credential reference must include a non-empty name.");
          }
          if (reference.id !== undefined && !["string", "number"].includes(typeof reference.id)) {
            addError("WG015", `${credentialPath}.id`, "Credential id must be a string or number when present.");
          }
        }
      }
    }
  });

  if (!isRecord(workflow.connections)) {
    addError("WG016", "connections", "Workflow connections must be an object.");
  } else {
    for (const [sourceName, outputsByType] of Object.entries(workflow.connections)) {
      const sourcePath = `connections.${sourceName}`;
      if (!knownNodeNames.has(sourceName)) {
        addError("WG017", sourcePath, `Connection source does not exist: ${JSON.stringify(sourceName)}.`);
      } else {
        connectedNodes.add(sourceName);
      }

      if (!isRecord(outputsByType)) {
        addError("WG018", sourcePath, "Connection outputs must be an object keyed by output type.");
        continue;
      }

      for (const [outputType, groups] of Object.entries(outputsByType)) {
        const outputPath = `${sourcePath}.${outputType}`;
        if (!Array.isArray(groups)) {
          addError("WG019", outputPath, "Connection output groups must be an array.");
          continue;
        }

        groups.forEach((group, groupIndex) => {
          const groupPath = `${outputPath}[${groupIndex}]`;
          if (!Array.isArray(group)) {
            addError("WG020", groupPath, "Each connection group must be an array.");
            return;
          }

          group.forEach((connection, connectionIndex) => {
            const connectionPath = `${groupPath}[${connectionIndex}]`;
            connectionCount += 1;

            if (!isRecord(connection)) {
              addError("WG021", connectionPath, "Connection must be an object.");
              return;
            }

            if (!isNonEmptyString(connection.node)) {
              addError("WG022", `${connectionPath}.node`, "Connection target must be a non-empty node name.");
            } else if (!knownNodeNames.has(connection.node)) {
              addError("WG023", `${connectionPath}.node`, `Connection target does not exist: ${JSON.stringify(connection.node)}.`);
            } else {
              connectedNodes.add(connection.node);
            }

            if (!isNonEmptyString(connection.type)) {
              addError("WG024", `${connectionPath}.type`, "Connection type must be a non-empty string.");
            } else if (connection.type !== outputType) {
              addWarning("WG102", `${connectionPath}.type`, `Connection type ${JSON.stringify(connection.type)} differs from output key ${JSON.stringify(outputType)}.`);
            }

            if (!Number.isInteger(connection.index) || connection.index < 0) {
              addError("WG025", `${connectionPath}.index`, "Connection index must be a non-negative integer.");
            }
          });
        });
      }
    }
  }

  const seenExpressionReferences = new Set();
  safeNodes.forEach((node, index) => {
    if (!isRecord(node) || !isNonEmptyString(node.name)) return;
    if (node.type === "n8n-nodes-base.stickyNote") return;

    inspectExpressionNodeReferences(
      node.parameters,
      `nodes[${index}].parameters`,
      knownNodeNames,
      addWarning,
      seenExpressionReferences,
    );

    if (!connectedNodes.has(node.name)) {
      addWarning("WG103", `nodes[${index}]`, `Node ${JSON.stringify(node.name)} is not connected to any workflow edge.`);
    }
  });

  return {
    valid: errors.length === 0,
    file,
    nodeCount: safeNodes.length,
    connectionCount,
    errors,
    warnings,
  };
}
