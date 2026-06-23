import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createMatter, getWorkspaceSnapshot, runRetrieval, uploadDocument } from "@/lib/platform/service";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

loadEnvFile(path.join(__dirname, "..", ".env.local"));

async function main() {
  const referenceCode = `VERIFY-${Date.now().toString().slice(-6)}`;
  const matter = await createMatter({
    name: "Hosted Verification Matter",
    referenceCode,
  });

  const file = new File(
    [
      [
        "On March 3, 2025, Acme Corp emailed Redwood LLC about the contract termination.",
        "The witness stated that Jordan Hale approved a $42,000 settlement proposal on April 12, 2025.",
        "A hearing was scheduled in Superior Court for May 20, 2025.",
      ].join("\n"),
    ],
    "verification-statement.txt",
    { type: "text/plain" },
  );

  await uploadDocument({
    matterId: matter.id,
    title: "Verification Statement",
    documentType: "statement",
    file,
  });

  await runRetrieval({
    matterId: matter.id,
    queryText: "What happened between Acme Corp and Redwood LLC, and when was the hearing scheduled?",
  });

  const snapshot = await getWorkspaceSnapshot(matter.id);
  console.log(
    JSON.stringify(
      {
        dataSourceMode: snapshot.dataSource.mode,
        selectedMatter: snapshot.selectedMatter,
        metrics: snapshot.metrics,
        retrievalResultCount: snapshot.latestRetrievalRun?.results.length ?? 0,
        canonicalEntities: snapshot.canonicalEntities.map((entity) => ({
          label: entity.preferredLabel,
          type: entity.entityType,
          reviewStatus: entity.reviewStatus,
        })),
        timelineEvents: snapshot.timelineEvents.map((event) => ({
          title: event.title,
          date: event.eventDate,
          reviewStatus: event.reviewStatus,
        })),
        graphSummary: {
          nodeCount: snapshot.graphNodes.length,
          edgeCount: snapshot.graphEdges.length,
          evidenceLinkCount: snapshot.evidenceLinks.length,
        },
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  process.exitCode = 1;
});

function loadEnvFile(filePath: string) {
  const content = readFileSync(filePath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    if (!line || line.trim().startsWith("#")) {
      continue;
    }

    const separatorIndex = line.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }

    const key = line.slice(0, separatorIndex).trim();
    const value = line.slice(separatorIndex + 1);
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}