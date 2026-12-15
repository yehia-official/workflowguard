import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(root, "src", "cli.js");

function runCli(args, options = {}) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd: options.cwd ?? root,
    env: { ...process.env, ...(options.env ?? {}) },
    encoding: "utf8",
  });
}

test("prints help and version", () => {
  const help = runCli(["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage:/);
  assert.match(help.stdout, /--format/);

  const version = runCli(["--version"]);
  assert.equal(version.status, 0);
  assert.match(version.stdout.trim(), /^0\.5\.0$/);
});

test("validates the example workflow through the CLI", () => {
  const result = runCli(["examples/valid-workflow.json"]);
  assert.equal(result.status, 0, result.stderr + result.stdout);
  assert.match(result.stdout, /PASS/);
  assert.match(result.stdout, /3 nodes, 2 connections/);
});

test("prints a JSON report when requested", () => {
  const result = runCli(["examples/valid-workflow.json", "--json"]);
  assert.equal(result.status, 0);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.summary, {
    files: 1,
    passed: 1,
    failed: 0,
    nodes: 3,
    connections: 2,
    strict: false,
  });
});


test("prints a SARIF 2.1.0 report with rule metadata and file locations", () => {
  const result = runCli(["examples/with-warning.json", "--format", "sarif"]);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.version, "2.1.0");
  assert.ok(report.$schema.includes("sarif-2.1.0"));
  assert.equal(report.runs[0].tool.driver.name, "WorkflowGuard");
  assert.ok(report.runs[0].tool.driver.rules.some((rule) => rule.id === "WG103"));
  const finding = report.runs[0].results.find((item) => item.ruleId === "WG103");
  assert.equal(finding.level, "warning");
  assert.ok(finding.locations[0].physicalLocation.artifactLocation.uri.endsWith("examples/with-warning.json"));
});

test("keeps SARIF stdout clean in GitHub Actions", () => {
  const result = runCli(["examples/with-warning.json", "--format", "sarif"], {
    env: { GITHUB_ACTIONS: "true", GITHUB_WORKSPACE: root },
  });
  assert.equal(result.status, 0);
  assert.equal(JSON.parse(result.stdout).version, "2.1.0");
  assert.doesNotMatch(result.stdout, /::warning/);
});

test("writes a SARIF file while preserving text output", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "workflowguard-sarif-"));
  const output = path.join(directory, "workflowguard.sarif");
  try {
    const result = runCli(["examples/valid-workflow.json", "--sarif-file", output]);
    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.ok(result.stdout.includes("1/1 files passed"));
    assert.equal(JSON.parse(await readFile(output, "utf8")).version, "2.1.0");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("emits GitHub annotations and appends a job summary", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "workflowguard-summary-"));
  const summaryPath = path.join(directory, "summary.md");
  try {
    const result = runCli(["examples/with-warning.json"], {
      env: { GITHUB_ACTIONS: "true", GITHUB_WORKSPACE: root, GITHUB_STEP_SUMMARY: summaryPath },
    });
    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.ok(result.stdout.includes("::warning file=examples/with-warning.json,title=WorkflowGuard WG103::"));
    const summary = await readFile(summaryPath, "utf8");
    assert.match(summary, /## WorkflowGuard report/);
    assert.ok(summary.includes("| Warnings | 1 |"));
    assert.match(summary, /WG103/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("promotes warning annotations to errors in strict mode", () => {
  const result = runCli(["examples/with-warning.json", "--strict"], {
    env: { GITHUB_ACTIONS: "true", GITHUB_WORKSPACE: root },
  });
  assert.equal(result.status, 1);
  assert.ok(result.stdout.includes("::error file=examples/with-warning.json,title=WorkflowGuard WG103::"));
});

test("rejects invalid report formats and missing SARIF paths", () => {
  const invalid = runCli(["examples/valid-workflow.json", "--format", "xml"]);
  assert.equal(invalid.status, 2);
  assert.match(invalid.stderr, /Unsupported format/);
  const missing = runCli(["examples/valid-workflow.json", "--sarif-file"]);
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /requires an output path/);
});

test("recursively checks JSON files in a directory and ignores non-JSON files", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "workflowguard-"));
  try {
    await mkdir(path.join(directory, "nested"));
    const example = await readFile(path.join(root, "examples", "valid-workflow.json"), "utf8");
    await writeFile(path.join(directory, "nested", "workflow.json"), example);
    await writeFile(path.join(directory, "notes.txt"), "not JSON");
    const result = runCli([directory]);
    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.match(result.stdout, /1\/1 files passed/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("fails cleanly for invalid JSON and missing input", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "workflowguard-invalid-"));
  try {
    const invalidPath = path.join(directory, "broken.json");
    await writeFile(invalidPath, "{not valid JSON");
    const invalid = runCli([invalidPath]);
    assert.equal(invalid.status, 1);
    assert.match(invalid.stdout, /WG027/);

    const missing = runCli([path.join(directory, "missing.json")]);
    assert.equal(missing.status, 2);
    assert.match(missing.stderr, /Cannot access/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("strict mode treats structural warnings as failures", () => {
  const result = runCli(["examples/with-warning.json", "--strict"]);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /WG103/);
});
