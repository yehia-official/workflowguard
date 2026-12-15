#!/usr/bin/env node
import { readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { validateWorkflow } from "./validator.js";
import { createSarifReport, publishGitHubFeedback } from "./reporters.js";

const VERSION = "0.5.0";

function printHelp() {
  process.stdout.write("WorkflowGuard " + VERSION + "\n\nValidate exported n8n workflow JSON before import or deployment.\n\nUsage:\n  workflowguard <file-or-directory...> [options]\n\nOptions:\n  --format <text|json|sarif>  Choose the report format (default: text)\n  --json                      Print a machine-readable JSON report (legacy alias)\n  --strict                    Exit with a failure when warnings are present\n  --sarif-file <path>         Also write a SARIF 2.1.0 report to a file\n  --help, -h                  Show this help\n  --version                   Show the version\n\nGitHub Actions:\n  Automatically emits file annotations and appends a Markdown job summary.\n\nExamples:\n  workflowguard workflow.json\n  workflowguard ./workflows --strict\n  workflowguard ./workflows --format json\n  workflowguard ./workflows --format sarif > workflowguard.sarif\n  workflowguard ./workflows --sarif-file workflowguard.sarif\n");
}

async function collectJsonFiles(target) {
  const absoluteTarget = path.resolve(target);
  let fileStat;
  try {
    fileStat = await stat(absoluteTarget);
  } catch (error) {
    throw new Error(`Cannot access ${target}: ${error.message}`, { cause: error });
  }

  if (fileStat.isFile()) {
    if (!absoluteTarget.toLowerCase().endsWith(".json")) {
      throw new Error(`Input file is not a .json file: ${target}`);
    }
    return [absoluteTarget];
  }

  if (!fileStat.isDirectory()) {
    throw new Error(`Input is neither a file nor a directory: ${target}`);
  }

  const found = [];
  async function walk(directory) {
    const entries = await readdir(directory, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".json")) {
        found.push(fullPath);
      }
    }
  }
  await walk(absoluteTarget);
  return found;
}

async function validateFile(file) {
  let content;
  try {
    content = await readFile(file, "utf8");
  } catch (error) {
    return {
      valid: false,
      file,
      nodeCount: 0,
      connectionCount: 0,
      errors: [{ code: "WG026", path: "$", message: `Unable to read file: ${error.message}` }],
      warnings: [],
    };
  }

  let workflow;
  try {
    workflow = JSON.parse(content);
  } catch (error) {
    return {
      valid: false,
      file,
      nodeCount: 0,
      connectionCount: 0,
      errors: [{ code: "WG027", path: "$", message: `Invalid JSON: ${error.message}` }],
      warnings: [],
    };
  }

  return validateWorkflow(workflow, { file });
}

function parseArgs(argv) {
  const result = { paths: [], json: false, format: "text", strict: false, sarifFile: undefined };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--json") {
      result.json = true;
      result.format = "json";
    } else if (argument === "--format") {
      const format = argv[index + 1];
      if (!format || format.startsWith("-")) throw new Error("--format requires one of: text, json, sarif.");
      if (!["text", "json", "sarif"].includes(format)) throw new Error("Unsupported format: " + format + ". Choose text, json, or sarif.");
      result.format = format;
      result.json = format === "json";
      index += 1;
    } else if (argument.startsWith("--format=")) {
      const format = argument.slice("--format=".length);
      if (!["text", "json", "sarif"].includes(format)) throw new Error("Unsupported format: " + format + ". Choose text, json, or sarif.");
      result.format = format;
      result.json = format === "json";
    } else if (argument === "--sarif-file") {
      const outputPath = argv[index + 1];
      if (!outputPath || outputPath.startsWith("-")) throw new Error("--sarif-file requires an output path.");
      result.sarifFile = outputPath;
      index += 1;
    } else if (argument.startsWith("--sarif-file=")) {
      const outputPath = argument.slice("--sarif-file=".length);
      if (!outputPath) throw new Error("--sarif-file requires an output path.");
      result.sarifFile = outputPath;
    } else if (argument === "--strict") result.strict = true;
    else if (argument === "--help" || argument === "-h") result.help = true;
    else if (argument === "--version") result.version = true;
    else if (argument.startsWith("-")) throw new Error("Unknown option: " + argument);
    else result.paths.push(argument);
  }
  return result;
}

function hasFailure(report, strict) {
  return !report.valid || (strict && report.warnings.length > 0);
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`Error: ${error.message}\n\n`);
    printHelp();
    process.exitCode = 2;
    return;
  }

  if (args.help) return printHelp();
  if (args.version) {
    process.stdout.write(`${VERSION}\n`);
    return;
  }
  if (args.paths.length === 0) {
    process.stderr.write("Error: provide at least one JSON file or directory.\n\n");
    printHelp();
    process.exitCode = 2;
    return;
  }

  const files = [];
  try {
    for (const target of args.paths) files.push(...await collectJsonFiles(target));
  } catch (error) {
    process.stderr.write(`Error: ${error.message}\n`);
    process.exitCode = 2;
    return;
  }

  const uniqueFiles = [...new Set(files)];
  if (uniqueFiles.length === 0) {
    process.stderr.write("Error: no .json files found in the supplied paths.\n");
    process.exitCode = 2;
    return;
  }

  const reports = await Promise.all(uniqueFiles.map(validateFile));
  const failedCount = reports.filter((report) => hasFailure(report, args.strict)).length;
  const summary = {
    files: reports.length,
    passed: reports.length - failedCount,
    failed: failedCount,
    nodes: reports.reduce((total, report) => total + report.nodeCount, 0),
    connections: reports.reduce((total, report) => total + report.connectionCount, 0),
    strict: args.strict,
  };

  if (args.sarifFile) {
    try {
      const sarif = createSarifReport(reports, { cwd: process.cwd(), version: VERSION });
      await writeFile(path.resolve(args.sarifFile), JSON.stringify(sarif, null, 2) + "\n", "utf8");
    } catch (error) {
      process.stderr.write("Error: unable to write SARIF report to " + args.sarifFile + ": " + error.message + "\n");
      process.exitCode = 2;
      return;
    }
  }

  if (args.format === "sarif") {
    const sarif = createSarifReport(reports, { cwd: process.cwd(), version: VERSION });
    process.stdout.write(JSON.stringify(sarif, null, 2) + "\n");
  } else if (args.json) {
    process.stdout.write(JSON.stringify({ summary, results: reports }, null, 2) + "\n");
  } else {
    for (const report of reports) {
      const status = hasFailure(report, args.strict) ? "FAIL" : "PASS";
      process.stdout.write(`${status} ${path.relative(process.cwd(), report.file)} — ${report.nodeCount} nodes, ${report.connectionCount} connections\n`);
      for (const issue of report.errors) {
        process.stdout.write(`  ERROR ${issue.code} ${issue.path}: ${issue.message}\n`);
      }
      for (const issue of report.warnings) {
        const level = args.strict ? "ERROR" : "WARN";
        process.stdout.write(`  ${level} ${issue.code} ${issue.path}: ${issue.message}\n`);
      }
    }
    process.stdout.write(`\nWorkflowGuard: ${summary.passed}/${summary.files} files passed; ${summary.nodes} nodes and ${summary.connections} connections inspected.\n`);
  }

  await publishGitHubFeedback(reports, summary, { strict: args.strict, annotations: args.format === "text" });
  if (failedCount > 0) process.exitCode = 1;
}

main().catch((error) => {
  process.stderr.write(`Unexpected error: ${error.stack || error.message}\n`);
  process.exitCode = 2;
});
