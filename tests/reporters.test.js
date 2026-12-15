import test from "node:test";
import assert from "node:assert/strict";
import {
  createGitHubAnnotations,
  createGitHubSummary,
  createSarifReport,
} from "../src/reporters.js";

const reports = [{
  valid: true,
  file: "/workspace/workflows/order.json",
  nodeCount: 4,
  connectionCount: 3,
  errors: [],
  warnings: [{
    code: "WG206",
    path: "nodes[2].parameters.value",
    message: "Expression references a missing node: \"A | B\".",
  }],
}];
const summary = { files: 1, passed: 1, failed: 0, nodes: 4, connections: 3, strict: false };

test("creates SARIF with rule metadata, severity, JSON path, and source URI", () => {
  const sarif = createSarifReport(reports, { cwd: "/workspace", version: "0.5.0" });
  assert.equal(sarif.version, "2.1.0");
  assert.equal(sarif.runs[0].tool.driver.rules.length, 1);
  assert.equal(sarif.runs[0].results[0].ruleId, "WG206");
  assert.equal(sarif.runs[0].results[0].level, "warning");
  assert.equal(sarif.runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri, "workflows/order.json");
  assert.equal(sarif.runs[0].results[0].properties.jsonPath, "nodes[2].parameters.value");
});

test("creates strict GitHub error annotations with file paths", () => {
  const output = createGitHubAnnotations(reports, { workspace: "/workspace", strict: true });
  assert.ok(output.startsWith("::error file=workflows/order.json,title=WorkflowGuard WG206::"));
});

test("creates Markdown summary metrics and escapes table cells", () => {
  const output = createGitHubSummary(reports, summary, { workspace: "/workspace" });
  assert.ok(output.includes("| Files inspected | 1 |"));
  assert.ok(output.includes("workflows/order.json"));
  assert.ok(output.includes("A " + String.fromCharCode(92) + "| B"));
});
