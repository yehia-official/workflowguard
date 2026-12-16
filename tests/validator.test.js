import test from "node:test";
import assert from "node:assert/strict";
import { validateWorkflow } from "../src/validator.js";

function validWorkflow() {
  return {
    name: "WorkflowGuard example",
    nodes: [
      {
        id: "node-trigger",
        name: "Manual Trigger",
        type: "n8n-nodes-base.manualTrigger",
        typeVersion: 1,
        position: [0, 0],
        parameters: {},
      },
      {
        id: "node-set",
        name: "Prepare Data",
        type: "n8n-nodes-base.set",
        typeVersion: 3.4,
        position: [220, 0],
        parameters: { assignments: { assignments: [] } },
      },
      {
        id: "node-end",
        name: "Finish",
        type: "n8n-nodes-base.noOp",
        typeVersion: 1,
        position: [440, 0],
        parameters: {},
      },
    ],
    connections: {
      "Manual Trigger": {
        main: [[{ node: "Prepare Data", type: "main", index: 0 }]],
      },
      "Prepare Data": {
        main: [[{ node: "Finish", type: "main", index: 0 }]],
      },
    },
  };
}

test("accepts a structurally valid n8n workflow", () => {
  const result = validateWorkflow(validWorkflow(), { file: "example.json" });
  assert.equal(result.valid, true);
  assert.equal(result.nodeCount, 3);
  assert.equal(result.connectionCount, 2);
  assert.equal(result.errors.length, 0);
  assert.equal(result.file, "example.json");
});

test("rejects a non-object workflow root", () => {
  const result = validateWorkflow([]);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((issue) => issue.code === "WG001"));
});

test("rejects missing or empty nodes", () => {
  const workflow = validWorkflow();
  workflow.nodes = [];
  const result = validateWorkflow(workflow);
  assert.ok(result.errors.some((issue) => issue.code === "WG002"));
});

test("rejects duplicate node names and IDs", () => {
  const workflow = validWorkflow();
  workflow.nodes[1].name = workflow.nodes[0].name;
  workflow.nodes[1].id = workflow.nodes[0].id;
  const result = validateWorkflow(workflow);
  assert.ok(result.errors.some((issue) => issue.code === "WG005"));
  assert.ok(result.errors.some((issue) => issue.code === "WG007"));
});

test("rejects a connection to a node that does not exist", () => {
  const workflow = validWorkflow();
  workflow.connections["Manual Trigger"].main[0][0].node = "Missing Node";
  const result = validateWorkflow(workflow);
  assert.ok(result.errors.some((issue) => issue.code === "WG023"));
});

test("rejects malformed connection groups and indexes", () => {
  const workflow = validWorkflow();
  workflow.connections["Manual Trigger"].main = [{ node: "Prepare Data" }];
  workflow.connections["Prepare Data"].main[0][0].index = -1;
  const result = validateWorkflow(workflow);
  assert.ok(result.errors.some((issue) => issue.code === "WG020"));
  assert.ok(result.errors.some((issue) => issue.code === "WG025"));
});

test("validates credential reference metadata without exposing credential values", () => {
  const workflow = validWorkflow();
  workflow.nodes[1].credentials = {
    httpHeaderAuth: { id: "credential-1", name: "API Header" },
  };
  assert.equal(validateWorkflow(workflow).valid, true);

  workflow.nodes[1].credentials.httpHeaderAuth = { id: "credential-1" };
  const result = validateWorkflow(workflow);
  assert.ok(result.errors.some((issue) => issue.code === "WG014"));
});

test("reports disconnected nodes as warnings, not errors", () => {
  const workflow = validWorkflow();
  workflow.nodes.push({
    id: "unused-node",
    name: "Unused Node",
    type: "n8n-nodes-base.noOp",
    parameters: {},
  });
  const result = validateWorkflow(workflow);
  assert.equal(result.valid, true);
  assert.ok(result.warnings.some((issue) => issue.code === "WG103"));
});

test("does not warn about n8n sticky notes that are not connected", () => {
  const workflow = validWorkflow();
  workflow.nodes.push({
    id: "note-1",
    name: "Read Me",
    type: "n8n-nodes-base.stickyNote",
    parameters: { content: "Documentation note" },
  });
  const result = validateWorkflow(workflow);
  assert.equal(result.warnings.length, 0);
});

test("requires a connections object", () => {
  const workflow = validWorkflow();
  delete workflow.connections;
  const result = validateWorkflow(workflow);
  assert.ok(result.errors.some((issue) => issue.code === "WG016"));
});


test("warns about hardcoded secrets without printing their values", () => {
  const workflow = validWorkflow();
  const secret = "ghp_1234567890abcdefghijklmnopqrstuvwxyzABCD";
  workflow.nodes[1].parameters.headerParameters = {
    parameters: [{ name: "Authorization", value: `Bearer ${secret}` }],
  };
  const result = validateWorkflow(workflow);
  const finding = result.warnings.find((issue) => issue.code === "WG201");
  assert.ok(finding);
  assert.match(finding.path, /headerParameters/);
  assert.equal(JSON.stringify(finding).includes(secret), false);
  assert.match(finding.message, /value is intentionally not shown/i);
});

test("detects hardcoded secret literals even when mixed with n8n expressions", () => {
  const workflow = validWorkflow();
  const secret = "ghp_1234567890abcdefghijklmnopqrstuvwxyzABCD";
  workflow.nodes[1].parameters = {
    apiKey: `${secret}{{$json.suffix}}`,
    headerParameters: {
      parameters: [{ name: "Authorization", value: `Bearer ${secret}{{$json.dynamicSuffix}}` }],
    },
  };

  const result = validateWorkflow(workflow);
  const findings = result.warnings.filter((issue) => issue.code === "WG201");

  assert.equal(findings.length, 2);
  assert.ok(findings.some((issue) => issue.path.endsWith(".apiKey")));
  assert.ok(findings.some((issue) => issue.path.includes("headerParameters")));
  assert.equal(JSON.stringify(findings).includes(secret), false);
});

test("does not flag environment expressions, placeholders, or credential references", () => {
  const workflow = validWorkflow();
  workflow.nodes[1].parameters = {
    apiKey: "={{$env.API_KEY}}",
    token: "YOUR_API_TOKEN_HERE",
    headerParameters: { parameters: [{ name: "Authorization", value: "Bearer {{$env.SERVICE_TOKEN}}" }] },
  };
  workflow.nodes[1].credentials = {
    httpHeaderAuth: { id: "credential-1", name: "Production API" },
  };
  const result = validateWorkflow(workflow);
  assert.equal(result.warnings.some((issue) => issue.code === "WG201"), false);
});

test("warns when an HTTP Request node has no positive timeout", () => {
  const workflow = validWorkflow();
  workflow.nodes[1].type = "n8n-nodes-base.httpRequest";
  workflow.nodes[1].parameters = { url: "https://example.com" };
  const result = validateWorkflow(workflow);
  assert.ok(result.warnings.some((issue) => issue.code === "WG202"));
});

test("accepts an HTTP Request node with a positive timeout", () => {
  const workflow = validWorkflow();
  workflow.nodes[1].type = "n8n-nodes-base.httpRequest";
  workflow.nodes[1].parameters = { url: "https://example.com", options: { timeout: 15000 } };
  const result = validateWorkflow(workflow);
  assert.equal(result.warnings.some((issue) => issue.code === "WG202"), false);
});


test("warns when an HTTP Request node uses a cleartext HTTP URL", () => {
  const workflow = validWorkflow();
  workflow.nodes[1].type = "n8n-nodes-base.httpRequest";
  workflow.nodes[1].parameters = { url: "http://api.example.com/v1", options: { timeout: 15000 } };
  const result = validateWorkflow(workflow);
  assert.ok(result.warnings.some((issue) => issue.code === "WG203"));
});

test("does not warn for HTTPS URLs or expression-based URLs", () => {
  const secure = validWorkflow();
  secure.nodes[1].type = "n8n-nodes-base.httpRequest";
  secure.nodes[1].parameters = { url: "https://api.example.com/v1", options: { timeout: 15000 } };
  const expression = validWorkflow();
  expression.nodes[1].type = "n8n-nodes-base.httpRequest";
  expression.nodes[1].parameters = { url: "={{$json.endpoint}}", options: { timeout: 15000 } };
  assert.equal(validateWorkflow(secure).warnings.some((issue) => issue.code === "WG203"), false);
  assert.equal(validateWorkflow(expression).warnings.some((issue) => issue.code === "WG203"), false);
});

test("warns when HTTP Request disables TLS certificate validation", () => {
  const workflow = validWorkflow();
  workflow.nodes[1].type = "n8n-nodes-base.httpRequest";
  workflow.nodes[1].parameters = { url: "https://api.example.com", allowUnauthorizedCerts: true, options: { timeout: 15000 } };
  assert.ok(validateWorkflow(workflow).warnings.some((issue) => issue.code === "WG204"));
});

test("does not warn when HTTP Request keeps TLS certificate validation enabled", () => {
  const workflow = validWorkflow();
  workflow.nodes[1].type = "n8n-nodes-base.httpRequest";
  workflow.nodes[1].parameters = { url: "https://api.example.com", allowUnauthorizedCerts: false, options: { timeout: 15000 } };
  assert.equal(validateWorkflow(workflow).warnings.some((issue) => issue.code === "WG204"), false);
});

test("warns when HTTP Request has credential references but authentication is none", () => {
  const workflow = validWorkflow();
  workflow.nodes[1].type = "n8n-nodes-base.httpRequest";
  workflow.nodes[1].parameters = { url: "https://api.example.com", authentication: "none", options: { timeout: 15000 } };
  workflow.nodes[1].credentials = { httpHeaderAuth: { id: "credential-1", name: "API Header" } };
  assert.ok(validateWorkflow(workflow).warnings.some((issue) => issue.code === "WG205"));
});

test("does not warn about credentials when a credential-backed auth mode is selected", () => {
  const workflow = validWorkflow();
  workflow.nodes[1].type = "n8n-nodes-base.httpRequest";
  workflow.nodes[1].parameters = { url: "https://api.example.com", authentication: "genericCredentialType", options: { timeout: 15000 } };
  workflow.nodes[1].credentials = { httpHeaderAuth: { id: "credential-1", name: "API Header" } };
  assert.equal(validateWorkflow(workflow).warnings.some((issue) => issue.code === "WG205"), false);
});

test("warns when an n8n expression references a node that does not exist", () => {
  const workflow = validWorkflow();
  workflow.nodes[1].parameters = {
    email: "={{ $('Deleted Node').item.json.email }}",
  };
  const result = validateWorkflow(workflow);
  const finding = result.warnings.find((issue) => issue.code === "WG206");
  assert.ok(finding);
  assert.match(finding.path, /nodes\[1\]\.parameters\.email/);
  assert.match(finding.message, /Deleted Node/);
  assert.equal(result.valid, true, "static reference findings remain warnings by default");
});

test("checks supported legacy node reference syntaxes", () => {
  const workflow = validWorkflow();
  workflow.nodes[1].parameters = {
    legacyNode: '={{ $node["Removed Node"].json.id }}',
    legacyItems: "={{ $items('Another Removed Node')[0].json.id }}",
  };
  const result = validateWorkflow(workflow);
  const findings = result.warnings.filter((issue) => issue.code === "WG206");
  assert.equal(findings.length, 2);
  assert.ok(findings.some((issue) => issue.message.includes("Removed Node")));
  assert.ok(findings.some((issue) => issue.message.includes("Another Removed Node")));
});

test("does not warn when expression references resolve to existing workflow nodes", () => {
  const workflow = validWorkflow();
  workflow.nodes[1].parameters = {
    modern: "={{ $('Manual Trigger').item.json.event }}",
    legacy: '={{ $node["Prepare Data"].json.value }}',
    items: "={{ $items('Finish')[0].json.status }}",
  };
  const result = validateWorkflow(workflow);
  assert.equal(result.warnings.some((issue) => issue.code === "WG206"), false);
});

test("ignores dynamic node references and non-expression documentation text", () => {
  const workflow = validWorkflow();
  workflow.nodes[1].parameters = {
    dynamic: "={{ $('' + $json.target).item.json.value }}",
    description: "Example: $('Not A Node') is shown here as plain text.",
  };
  const result = validateWorkflow(workflow);
  assert.equal(result.warnings.some((issue) => issue.code === "WG206"), false);
});

test("does not scan sticky note documentation for expression references", () => {
  const workflow = validWorkflow();
  workflow.nodes.push({
    id: "note-2",
    name: "Reference example",
    type: "n8n-nodes-base.stickyNote",
    parameters: { content: "Example syntax: {{ $('Deleted Node').item.json.id }}" },
  });
  const result = validateWorkflow(workflow);
  assert.equal(result.warnings.some((issue) => issue.code === "WG206"), false);
});
