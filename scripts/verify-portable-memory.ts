import { spawnSync } from "node:child_process";

type VerificationCommand = {
  script: string;
  label: string;
  maxAttempts?: number;
};

type VerificationResult = {
  script: string;
  label: string;
  passed: boolean;
  exitCode: number | null;
  durationMs: number;
  attempts: number;
  parsedOutput: unknown;
  stdout: string;
  stderr: string;
};

const verificationCommands: VerificationCommand[] = [
  { script: "verify:portable-memory-schema", label: "schema integrity" },
  { script: "verify:portable-memory-exporter", label: "export integrity" },
  { script: "verify:portable-memory-importer", label: "import roundtrip" },
  { script: "verify:demo-memory", label: "duplicate-free synthetic demo", maxAttempts: 2 },
  { script: "verify:portable-memory-conflicts", label: "conflict detection" },
  { script: "verify:portable-memory-snapshots", label: "snapshot restore" },
  { script: "verify:hosted", label: "hosted synthetic runtime", maxAttempts: 2 },
];

async function main() {
  const results = verificationCommands.map(runVerificationCommand);
  const failed = results.filter((result) => !result.passed);
  const summary = buildSummary(results);

  console.log(
    JSON.stringify(
      {
        portableMemoryVersion: "phase2a-portable-memory-v1",
        passed: failed.length === 0,
        executedScripts: verificationCommands.map((command) => command.script),
        subsystemChecks: {
          integrityChecks: getIntegrityStatus(results),
          snapshotRestore: isScriptPassing(results, "verify:portable-memory-snapshots"),
          importExportRoundtrip: isScriptPassing(results, "verify:portable-memory-exporter")
            && isScriptPassing(results, "verify:portable-memory-importer"),
          duplicateDetection: getDuplicateDetectionStatus(results),
          conflictDetection: getConflictDetectionStatus(results),
        },
        metrics: summary.metrics,
        scripts: results.map((result) => ({
          script: result.script,
          label: result.label,
          passed: result.passed,
          exitCode: result.exitCode,
          durationMs: result.durationMs,
          attempts: result.attempts,
        })),
        failures: failed.map((result) => ({
          script: result.script,
          label: result.label,
          exitCode: result.exitCode,
          stderr: result.stderr.trim() || null,
          stdoutTail: getOutputTail(result.stdout),
        })),
      },
      null,
      2,
    ),
  );

  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  process.exitCode = 1;
});

function runVerificationCommand(command: VerificationCommand): VerificationResult {
  const maxAttempts = command.maxAttempts ?? 1;
  let lastResult = runVerificationAttempt(command);

  for (let attempt = 2; attempt <= maxAttempts; attempt += 1) {
    if (lastResult.passed || !isRetryableFailure(lastResult)) {
      break;
    }

    lastResult = runVerificationAttempt(command, attempt);
  }

  return lastResult;
}

function runVerificationAttempt(command: VerificationCommand, attempt = 1): VerificationResult {
  const startedAt = Date.now();
  const execution = spawnSync("npm", ["run", command.script], {
    cwd: process.cwd(),
    env: process.env,
    encoding: "utf8",
  });
  const durationMs = Date.now() - startedAt;
  const stdout = execution.stdout ?? "";
  const stderr = execution.stderr ?? "";

  if (stdout.trim()) {
    process.stdout.write(stdout);
    if (!stdout.endsWith("\n")) {
      process.stdout.write("\n");
    }
  }

  if (stderr.trim()) {
    process.stderr.write(stderr);
    if (!stderr.endsWith("\n")) {
      process.stderr.write("\n");
    }
  }

  return {
    script: command.script,
    label: command.label,
    passed: execution.status === 0,
    exitCode: execution.status,
    durationMs,
    attempts: attempt,
    parsedOutput: tryParseLastJson(stdout),
    stdout,
    stderr,
  };
}

function buildSummary(results: VerificationResult[]): {
  metrics: {
    documents: number | null;
    chunks: number | null;
    citations: number | null;
    entities: number | null;
    relationships: number | null;
    timelineEvents: number | null;
    graphNodes: number | null;
    graphEdges: number | null;
    evidenceLinks: number | null;
  };
} {
  const demoMemory = getParsedOutput<Record<string, unknown>>(results, "verify:demo-memory");
  const expectedSummary = isRecord(demoMemory?.expectedSummary) ? demoMemory.expectedSummary : null;

  return {
    metrics: {
      documents: readNumericProperty(expectedSummary, "documentCount"),
      chunks: readNumericProperty(expectedSummary, "chunkCount"),
      citations: readNumericProperty(expectedSummary, "citationCount"),
      entities: readNumericProperty(expectedSummary, "entityCount"),
      relationships: readNumericProperty(expectedSummary, "relationshipCount"),
      timelineEvents: readNumericProperty(expectedSummary, "timelineEventCount"),
      graphNodes: readNumericProperty(expectedSummary, "graphNodeCount"),
      graphEdges: readNumericProperty(expectedSummary, "graphEdgeCount"),
      evidenceLinks: readNumericProperty(expectedSummary, "evidenceLinkCount"),
    },
  };
}

function getIntegrityStatus(results: VerificationResult[]) {
  const schemaOutput = getParsedOutput<Record<string, unknown>>(results, "verify:portable-memory-schema");
  const exporterOutput = getParsedOutput<Record<string, unknown>>(results, "verify:portable-memory-exporter");
  const importerOutput = getParsedOutput<Record<string, unknown>>(results, "verify:portable-memory-importer");

  return {
    passed: isScriptPassing(results, "verify:portable-memory-schema")
      && isScriptPassing(results, "verify:portable-memory-exporter")
      && isScriptPassing(results, "verify:portable-memory-importer"),
    schemaValidation: readBooleanPath(schemaOutput, ["validPackage", "valid"]),
    exporterValidation: readBooleanPath(exporterOutput, ["validation", "valid"]),
    importerTamperRejection: readBooleanProperty(importerOutput, "tamperedImportRejected"),
  };
}

function getDuplicateDetectionStatus(results: VerificationResult[]) {
  const demoOutput = getParsedOutput<Record<string, unknown>>(results, "verify:demo-memory");
  const conflictOutput = getParsedOutput<Record<string, unknown>>(results, "verify:portable-memory-conflicts");
  const runResults = Array.isArray(demoOutput?.results) ? demoOutput.results : [];
  const duplicateFreeModes = runResults
    .filter(isRecord)
    .filter((result) => result.duplicateFree === true)
    .map((result) => (typeof result.mode === "string" ? result.mode : "unknown"));

  return {
    passed: duplicateFreeModes.length > 0 && readNumericProperty(conflictOutput, "duplicatesDetected") !== null,
    duplicateFreeModes,
    duplicatesDetectedDuringConflictCheck: readNumericProperty(conflictOutput, "duplicatesDetected"),
    duplicateKinds: Array.isArray(conflictOutput?.duplicateKinds) ? conflictOutput.duplicateKinds : [],
  };
}

function isRetryableFailure(result: VerificationResult): boolean {
  if (result.passed) {
    return false;
  }

  const combinedOutput = `${result.stdout}\n${result.stderr}`.toLowerCase();
  return combinedOutput.includes("fetch failed");
}

function getConflictDetectionStatus(results: VerificationResult[]) {
  const conflictOutput = getParsedOutput<Record<string, unknown>>(results, "verify:portable-memory-conflicts");
  return {
    passed: isScriptPassing(results, "verify:portable-memory-conflicts"),
    conflictsDetected: readNumericProperty(conflictOutput, "conflictsDetected"),
    conflictKinds: Array.isArray(conflictOutput?.conflictKinds) ? conflictOutput.conflictKinds : [],
  };
}

function isScriptPassing(results: VerificationResult[], script: string): boolean {
  return results.find((result) => result.script === script)?.passed ?? false;
}

function getParsedOutput<T>(results: VerificationResult[], script: string): T | null {
  const value = results.find((result) => result.script === script)?.parsedOutput;
  return value as T | null;
}

function readNumericProperty(value: unknown, key: string): number | null {
  if (!isRecord(value)) {
    return null;
  }

  const candidate = value[key];
  return typeof candidate === "number" ? candidate : null;
}

function readBooleanProperty(value: unknown, key: string): boolean | null {
  if (!isRecord(value)) {
    return null;
  }

  const candidate = value[key];
  return typeof candidate === "boolean" ? candidate : null;
}

function readBooleanPath(value: unknown, path: string[]): boolean | null {
  let current: unknown = value;
  for (const segment of path) {
    if (!isRecord(current)) {
      return null;
    }
    current = current[segment];
  }

  return typeof current === "boolean" ? current : null;
}

function tryParseLastJson(output: string): unknown {
  const trimmed = output.trim();
  if (!trimmed) {
    return null;
  }

  const lines = trimmed.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const candidate = lines.slice(index).join("\n");
    try {
      return JSON.parse(candidate) as unknown;
    } catch {
      continue;
    }
  }

  return null;
}

function getOutputTail(output: string): string | null {
  const trimmed = output.trim();
  if (!trimmed) {
    return null;
  }

  return trimmed.split(/\r?\n/).slice(-20).join("\n");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}