import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readPlatformState } from "@/lib/platform/store";
import { createMatter, getWorkspaceSnapshot, rebuildMatterMemory, runRetrieval, uploadDocument } from "@/lib/platform/service";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

loadEnvFile(path.join(__dirname, "..", ".env.local"));

async function main() {
  const matterName = "Analyst Demo Matter";
  const matterReferenceCode = "DEMO-SEED-001";
  const state = await readPlatformState();
  const existingMatter = state.matters.find((candidate) => candidate.referenceCode === matterReferenceCode);
  const matter = existingMatter
    ?? await createMatter({
      name: matterName,
      referenceCode: matterReferenceCode,
    });

  const documents = [
    {
      title: "Contract Termination Email",
      documentType: "email",
      fileName: "contract-termination-email.txt",
      text: [
        "On March 3, 2025, Acme Corp emailed Redwood LLC about the contract termination notice.",
        "Jordan Hale asked outside counsel to prepare the filing strategy and preserve settlement communications.",
      ].join("\n\n"),
    },
    {
      title: "Witness Statement",
      documentType: "statement",
      fileName: "witness-statement.txt",
      text: [
        "The witness stated that Jordan Hale approved a $42,000 settlement proposal on April 12, 2025.",
        "Counsel for Redwood LLC responded that the proposal should remain open until the next hearing.",
      ].join("\n\n"),
    },
    {
      title: "Court Notice",
      documentType: "court_notice",
      fileName: "court-notice.txt",
      text: [
        "Superior Court scheduled a hearing for May 20, 2025 in the Acme Corp v. Redwood LLC matter.",
        "The court ordered the parties to file a joint status report before the hearing date.",
      ].join("\n\n"),
    },
  ];

  const latestState = existingMatter ? await readPlatformState() : state;
  const existingDocumentTitles = new Set(
    latestState.documents
      .filter((document) => document.matterId === matter.id)
      .map((document) => document.title.toLowerCase()),
  );

  for (const document of documents) {
    if (existingDocumentTitles.has(document.title.toLowerCase())) {
      continue;
    }

    await uploadDocument({
      matterId: matter.id,
      title: document.title,
      documentType: document.documentType,
      file: new File([document.text], document.fileName, { type: "text/plain" }),
    });
  }

  await rebuildMatterMemory(matter.id);

  await runRetrieval({
    matterId: matter.id,
    queryText: "Summarize the termination, settlement approval, and hearing schedule.",
  });

  const snapshot = await getWorkspaceSnapshot(matter.id);
  console.log(
    JSON.stringify(
      {
        matter: snapshot.selectedMatter,
        metrics: snapshot.metrics,
        documents: snapshot.documents.map((document) => ({
          title: document.title,
          ingestionStatus: document.ingestionStatus,
        })),
        canonicalEntities: snapshot.canonicalEntities.map((entity) => ({
          label: entity.preferredLabel,
          type: entity.entityType,
        })),
        timelineEvents: snapshot.timelineEvents.map((event) => ({
          title: event.title,
          date: event.eventDate,
        })),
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