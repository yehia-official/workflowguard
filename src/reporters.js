import path from "node:path";
import { appendFile } from "node:fs/promises";

const SARIF_SCHEMA = "https://json.schemastore.org/sarif-2.1.0.json";
const PROJECT_URL = "https://github.com/yehia-official/workflowguard";
const DIAGNOSTICS_URL = PROJECT_URL + "/blob/main/docs/diagnostics.md";
const code = (value) => String.fromCharCode(96) + value + String.fromCharCode(96);

function allIssues(report) {
  return [
    ...report.errors.map((issue) => ({ ...issue, severity: "error" })),
    ...report.warnings.map((issue) => ({ ...issue, severity: "warning" })),
  ];
}

function sarifUri(file, cwd) {
  return path.relative(cwd, path.resolve(file))
    .split(path.sep)
    .map((part) => encodeURIComponent(part))
    .join("/");
}

export function createSarifReport(reports, options = {}) {
  const cwd = options.cwd ?? process.cwd();
  const ruleMap = new Map();
  for (const report of reports) {
    for (const issue of allIssues(report)) {
      if (!ruleMap.has(issue.code)) {
        const tags = issue.code === "WG201" || ["WG203", "WG204", "WG205"].includes(issue.code)
          ? ["security"]
          : issue.code === "WG206" ? ["correctness"] : ["reliability"];
        ruleMap.set(issue.code, {
          id: issue.code,
          shortDescription: { text: issue.code },
          helpUri: DIAGNOSTICS_URL,
          defaultConfiguration: { level: issue.severity },
          properties: { tags },
        });
      }
    }
  }

  const results = reports.flatMap((report) => allIssues(report).map((issue) => ({
    ruleId: issue.code,
    level: issue.severity,
    message: { text: issue.path + ": " + issue.message },
    locations: [{
      physicalLocation: {
        artifactLocation: { uri: sarifUri(report.file, cwd) },
      },
    }],
    properties: { jsonPath: issue.path, severity: issue.severity },
  })));

  return {
    $schema: SARIF_SCHEMA,
    version: "2.1.0",
    runs: [{
      tool: {
        driver: {
          name: "WorkflowGuard",
          informationUri: PROJECT_URL,
          semanticVersion: options.version ?? "0.5.0",
          rules: [...ruleMap.values()],
        },
      },
      results,
    }],
  };
}

function escapeProperty(value) {
  return String(value)
    .replace(/%/g, "%25")
    .replace(/\r/g, "%0D")
    .replace(/\n/g, "%0A")
    .replace(/:/g, "%3A")
    .replace(/,/g, "%2C");
}

function escapeData(value) {
  return String(value)
    .replace(/%/g, "%25")
    .replace(/\r/g, "%0D")
    .replace(/\n/g, "%0A");
}

function workspaceRelativePath(file, workspace) {
  if (!workspace) return undefined;
  const relative = path.relative(path.resolve(workspace), path.resolve(file));
  if (!relative || relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) {
    return undefined;
  }
  return relative.split(path.sep).join("/");
}

export function createGitHubAnnotations(reports, options = {}) {
  const commands = [];
  for (const report of reports) {
    const file = workspaceRelativePath(report.file, options.workspace);
    for (const issue of allIssues(report)) {
      const level = issue.severity === "error" || options.strict ? "error" : "warning";
      const properties = [];
      if (file) properties.push("file=" + escapeProperty(file));
      properties.push("title=" + escapeProperty("WorkflowGuard " + issue.code));
      const message = issue.path + ": " + issue.message;
      commands.push("::" + level + " " + properties.join(",") + "::" + escapeData(message));
    }
  }
  return commands.join("\n");
}

function markdownCell(value) {
  return String(value ?? "")
    .replace(/\r?\n/g, " ")
    .replace(/\|/g, "\\|")
    .replace(new RegExp(String.fromCharCode(96), "g"), "\\" + String.fromCharCode(96))
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function summaryFilePath(file, options = {}) {
  const fromWorkspace = workspaceRelativePath(file, options.workspace);
  if (fromWorkspace) return fromWorkspace;
  return path.relative(options.cwd ?? process.cwd(), path.resolve(file)).split(path.sep).join("/");
}

export function createGitHubSummary(reports, summary, options = {}) {
  const errorCount = reports.reduce((count, report) => count + report.errors.length, 0);
  const warningCount = reports.reduce((count, report) => count + report.warnings.length, 0);
  const lines = [
    "## WorkflowGuard report",
    "",
    "**Result:** " + (summary.failed === 0 ? "Passed" : "Failed") + (options.strict ? " (strict mode)" : ""),
    "",
    "| Metric | Count |",
    "| --- | ---: |",
    "| Files inspected | " + summary.files + " |",
    "| Files passed | " + summary.passed + " |",
    "| Files failed | " + summary.failed + " |",
    "| Nodes inspected | " + summary.nodes + " |",
    "| Connections inspected | " + summary.connections + " |",
    "| Errors | " + errorCount + " |",
    "| Warnings | " + warningCount + " |",
    "",
    "### File results",
    "",
    "| Status | File | Nodes | Connections | Errors | Warnings |",
    "| --- | --- | ---: | ---: | ---: | ---: |",
  ];

  for (const report of reports) {
    const failed = !report.valid || (options.strict && report.warnings.length > 0);
    lines.push(
      "| " + (failed ? "FAIL" : "PASS") + " | " + code(markdownCell(summaryFilePath(report.file, options))) +
      " | " + report.nodeCount + " | " + report.connectionCount + " | " +
      report.errors.length + " | " + report.warnings.length + " |"
    );
  }

  const findings = reports.flatMap((report) =>
    allIssues(report).map((issue) => ({ ...issue, file: summaryFilePath(report.file, options) }))
  );
  if (findings.length) {
    lines.push(
      "",
      "### Findings",
      "",
      "| Severity | Rule | File | JSON path | Finding |",
      "| --- | --- | --- | --- | --- |",
    );
    for (const issue of findings) {
      const severity = issue.severity === "error" || options.strict ? "Error" : "Warning";
      lines.push(
        "| " + severity + " | " + code(markdownCell(issue.code)) + " | " +
        code(markdownCell(issue.file)) + " | " + code(markdownCell(issue.path)) + " | " +
        markdownCell(issue.message) + " |"
      );
    }
  } else {
    lines.push("", "No findings. All inspected workflow files passed.");
  }

  lines.push(
    "",
    "---",
    "<sub>Generated by [WorkflowGuard](" + PROJECT_URL + "). Static analysis only; workflows are not executed.</sub>",
    "",
  );
  return lines.join("\n");
}

export async function publishGitHubFeedback(reports, summary, options = {}) {
  const env = options.env ?? process.env;
  if (env.GITHUB_ACTIONS !== "true") return;

  if (options.annotations !== false) {
    const annotations = createGitHubAnnotations(reports, {
      workspace: env.GITHUB_WORKSPACE,
      strict: options.strict,
    });
    if (annotations) process.stdout.write(annotations + "\n");
  }

  if (env.GITHUB_STEP_SUMMARY) {
    try {
      await appendFile(
        env.GITHUB_STEP_SUMMARY,
        createGitHubSummary(reports, summary, {
          strict: options.strict,
          workspace: env.GITHUB_WORKSPACE,
        }) + "\n",
        "utf8",
      );
    } catch (error) {
      process.stderr.write("WorkflowGuard: unable to write GitHub job summary: " + error.message + "\n");
    }
  }
}