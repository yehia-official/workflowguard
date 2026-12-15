import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(root, "src", "cli.js");

function runCli(args) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd: root,
    encoding: "utf8",
  });
}

test("prints help and version", () => {
  const help = runCli(["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage:/);

  const version = runCli(["--version"]);
  assert.equal(version.status, 0);
  assert.match(version.stdout.trim(), /^0\.4\.0$/);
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
