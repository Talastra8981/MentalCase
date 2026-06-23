import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createMatter,
  getWorkspaceSnapshot,
  rebuildMatterMemory,
  runRetrieval,
  uploadDocument,
} from "@/lib/platform/service";
import { readPlatformState, writePlatformState } from "@/lib/platform/store";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { PlatformState, WorkspaceSnapshot } from "@/lib/platform/types";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const supabaseEnvKeys = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_STORAGE_BUCKET",
];

const seededDocuments = [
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

const demoQuery = "Summarize the termination, settlement approval, and hearing schedule.";

const expectedSummary = {
  documentCount: 3,
  chunkCount: 3,
  citationCount: 6,
  entityCount: 8,
  relationshipCount: 7,
  timelineEventCount: 4,
  graphNodeCount: 16,
  graphEdgeCount: 14,
  evidenceLinkCount: 27,
  canonicalLabels: [
    "$42,000",
    "Acme Corp",
    "April 12, 2025",
    "Jordan Hale",
    "March 3, 2025",
    "May 20, 2025",
    "Redwood LLC",
    "Superior Court",
  ],
  timelineTitles: [
    "On March 3, 2025, Acme Corp emailed Redwood LLC about the contract termination notice.",
    "The witness approved $42,000 on April 12, 2025",
    "Court event scheduled for May 20, 2025",
    "The court ordered the parties to file a joint status report before the hearing date.",
  ],
};

loadEnvFile(path.join(__dirname, "..", ".env.local"));

async function main() {
  const hostedConfigured = isSupabaseConfigured();
  const results = [] as Array<Record<string, unknown>>;

  results.push(
    await withSupabaseMode(false, async () =>
      verifyMode({
        mode: "local-private",
        expectedDataSourceMode: "local-fallback",
        referenceCode: "DEMO-MEMORY-LOCAL",
        matterName: "Demo Memory Local Matter",
      }),
    ),
  );

  if (hostedConfigured) {
    results.push(
      await withSupabaseMode(true, async () =>
        verifyMode({
          mode: "supabase-backed",
          expectedDataSourceMode: "supabase-ready",
          referenceCode: "DEMO-MEMORY-HOSTED",
          matterName: "Demo Memory Hosted Matter",
        }),
      ),
    );
  }

  console.log(
    JSON.stringify(
      {
        hostedConfigured,
        expectedSummary,
        results,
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

async function verifyMode(input: {
  mode: string;
  expectedDataSourceMode: WorkspaceSnapshot["dataSource"]["mode"];
  referenceCode: string;
  matterName: string;
}) {
  await resetDemoMatter(input.referenceCode);
  const firstPass = await seedAndVerifyMatter(input.referenceCode, input.matterName, input.expectedDataSourceMode);
  const secondPass = await seedAndVerifyMatter(input.referenceCode, input.matterName, input.expectedDataSourceMode);
  assertNoDuplicateDrift(firstPass, secondPass, input.mode);

  return {
    mode: input.mode,
    dataSourceMode: firstPass.dataSourceMode,
    duplicateFree: true,
    firstPass,
    secondPass,
  };
}

async function seedAndVerifyMatter(
  referenceCode: string,
  matterName: string,
  expectedDataSourceMode: WorkspaceSnapshot["dataSource"]["mode"],
) {
  const state = await readPlatformState();
  const existingMatter = state.matters.find((candidate) => candidate.referenceCode === referenceCode);
  const matter = existingMatter
    ?? await createMatter({
      name: matterName,
      referenceCode,
    });

  const latestState = existingMatter ? await readPlatformState() : state;
  const existingDocumentTitles = new Set(
    latestState.documents
      .filter((document) => document.matterId === matter.id)
      .map((document) => document.title.toLowerCase()),
  );

  for (const document of seededDocuments) {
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
    queryText: demoQuery,
  });

  const snapshot = await getWorkspaceSnapshot(matter.id);
  return assertDemoSnapshot(snapshot, referenceCode, expectedDataSourceMode);
}

async function resetDemoMatter(referenceCode: string): Promise<void> {
  const state = await readPlatformState();
  const matter = state.matters.find((candidate) => candidate.referenceCode === referenceCode);

  if (!matter) {
    return;
  }

  const matterId = matter.id;
  const documentIds = new Set(state.documents.filter((document) => document.matterId === matterId).map((document) => document.id));
  const ingestionJobIds = new Set(state.ingestionJobs.filter((job) => job.matterId === matterId).map((job) => job.id));
  const retrievalRunIds = new Set(state.retrievalRuns.filter((run) => run.matterId === matterId).map((run) => run.id));
  const canonicalEntityIds = new Set(state.canonicalEntities.filter((entity) => entity.matterId === matterId).map((entity) => entity.id));
  const extractedEntityIds = new Set(state.extractedEntities.filter((entity) => entity.matterId === matterId).map((entity) => entity.id));

  state.matters = state.matters.filter((candidate) => candidate.id !== matterId);
  state.documents = state.documents.filter((candidate) => candidate.matterId !== matterId);
  state.documentVersions = state.documentVersions.filter((candidate) => !documentIds.has(candidate.documentId));
  state.uploadSessions = state.uploadSessions.filter((candidate) => candidate.matterId !== matterId);
  state.ingestionJobs = state.ingestionJobs.filter((candidate) => candidate.matterId !== matterId);
  state.ingestionJobSteps = state.ingestionJobSteps.filter(
    (candidate) => candidate.matterId !== matterId && !ingestionJobIds.has(candidate.ingestionJobId),
  );
  state.documentArtifacts = state.documentArtifacts.filter((candidate) => candidate.matterId !== matterId);
  state.documentPages = state.documentPages.filter((candidate) => candidate.matterId !== matterId);
  state.textBlocks = state.textBlocks.filter((candidate) => candidate.matterId !== matterId);
  state.chunks = state.chunks.filter((candidate) => candidate.matterId !== matterId);
  state.chunkEmbeddings = state.chunkEmbeddings.filter((candidate) => candidate.matterId !== matterId);
  state.sourceSpans = state.sourceSpans.filter((candidate) => candidate.matterId !== matterId);
  state.citations = state.citations.filter((candidate) => candidate.matterId !== matterId);
  state.retrievalRuns = state.retrievalRuns.filter((candidate) => candidate.matterId !== matterId);
  state.retrievalResults = state.retrievalResults.filter((candidate) => !retrievalRunIds.has(candidate.retrievalRunId));
  state.extractedEntities = state.extractedEntities.filter((candidate) => candidate.matterId !== matterId);
  state.canonicalEntities = state.canonicalEntities.filter((candidate) => candidate.matterId !== matterId);
  state.entityAliases = state.entityAliases.filter(
    (candidate) => !canonicalEntityIds.has(candidate.canonicalEntityId) && !(candidate.extractedEntityId && extractedEntityIds.has(candidate.extractedEntityId)),
  );
  state.entityRelationships = state.entityRelationships.filter((candidate) => candidate.matterId !== matterId);
  state.extractedEvents = state.extractedEvents.filter((candidate) => candidate.matterId !== matterId);
  state.matterTimelineEvents = state.matterTimelineEvents.filter((candidate) => candidate.matterId !== matterId);
  state.evidenceLinks = state.evidenceLinks.filter((candidate) => candidate.matterId !== matterId);
  state.graphNodes = state.graphNodes.filter((candidate) => candidate.matterId !== matterId);
  state.graphEdges = state.graphEdges.filter((candidate) => candidate.matterId !== matterId);

  await writePlatformState(state);
}

function assertDemoSnapshot(
  snapshot: WorkspaceSnapshot,
  referenceCode: string,
  expectedDataSourceMode: WorkspaceSnapshot["dataSource"]["mode"],
) {
  if (!snapshot.selectedMatter || snapshot.selectedMatter.referenceCode !== referenceCode) {
    throw new Error(`Seeded matter ${referenceCode} was not available in ${snapshot.dataSource.mode}.`);
  }

  if (snapshot.dataSource.mode !== expectedDataSourceMode) {
    throw new Error(`Expected data source mode ${expectedDataSourceMode}, received ${snapshot.dataSource.mode}.`);
  }

  if (snapshot.documents.length !== expectedSummary.documentCount) {
    throw new Error(`Expected ${expectedSummary.documentCount} documents, received ${snapshot.documents.length}.`);
  }

  assertEqual(snapshot.metrics.chunkCount, expectedSummary.chunkCount, "chunk count");
  assertEqual(snapshot.metrics.citationCount, expectedSummary.citationCount, "citation count");
  assertEqual(snapshot.metrics.entityCount, expectedSummary.entityCount, "entity count");
  assertEqual(snapshot.metrics.relationshipCount, expectedSummary.relationshipCount, "relationship count");
  assertEqual(snapshot.metrics.timelineEventCount, expectedSummary.timelineEventCount, "timeline count");
  assertEqual(snapshot.metrics.graphNodeCount, expectedSummary.graphNodeCount, "graph node count");
  assertEqual(snapshot.metrics.graphEdgeCount, expectedSummary.graphEdgeCount, "graph edge count");
  assertEqual(snapshot.metrics.evidenceLinkCount, expectedSummary.evidenceLinkCount, "evidence link count");

  const canonicalLabels = snapshot.canonicalEntities.map((entity) => entity.preferredLabel).sort();
  const timelineTitles = snapshot.timelineEvents.map((event) => event.title);
  const retrievalResultCount = snapshot.latestRetrievalRun?.results.length ?? 0;

  assertArrayEqual(canonicalLabels, expectedSummary.canonicalLabels, "canonical labels");
  assertArrayEqual(timelineTitles, expectedSummary.timelineTitles, "timeline titles");

  if (retrievalResultCount < 1) {
    throw new Error("Expected at least one retrieval result for the seeded matter.");
  }

  return {
    referenceCode,
    dataSourceMode: snapshot.dataSource.mode,
    documentCount: snapshot.documents.length,
    chunkCount: snapshot.metrics.chunkCount,
    citationCount: snapshot.metrics.citationCount,
    entityCount: snapshot.metrics.entityCount,
    relationshipCount: snapshot.metrics.relationshipCount,
    timelineEventCount: snapshot.metrics.timelineEventCount,
    graphNodeCount: snapshot.metrics.graphNodeCount,
    graphEdgeCount: snapshot.metrics.graphEdgeCount,
    evidenceLinkCount: snapshot.metrics.evidenceLinkCount,
    retrievalResultCount,
    canonicalLabels,
    timelineTitles,
  };
}

function assertNoDuplicateDrift(
  firstPass: ReturnType<typeof assertDemoSnapshot>,
  secondPass: ReturnType<typeof assertDemoSnapshot>,
  mode: string,
): void {
  const firstSerialized = JSON.stringify(firstPass);
  const secondSerialized = JSON.stringify(secondPass);
  if (firstSerialized !== secondSerialized) {
    throw new Error(`Seeded demo rerun drift detected in ${mode}.`);
  }
}

function assertEqual(actual: number, expected: number, label: string): void {
  if (actual !== expected) {
    throw new Error(`Expected ${label} ${expected}, received ${actual}.`);
  }
}

function assertArrayEqual(actual: string[], expected: string[], label: string): void {
  if (actual.length !== expected.length) {
    throw new Error(`Expected ${label} length ${expected.length}, received ${actual.length}.`);
  }

  actual.forEach((value, index) => {
    if (value !== expected[index]) {
      throw new Error(`Expected ${label}[${index}] to be ${expected[index]}, received ${value}.`);
    }
  });
}

async function withSupabaseMode<T>(enabled: boolean, work: () => Promise<T>): Promise<T> {
  const previousValues = new Map<string, string | undefined>();
  for (const key of supabaseEnvKeys) {
    previousValues.set(key, process.env[key]);
  }

  if (!enabled) {
    for (const key of supabaseEnvKeys) {
      delete process.env[key];
    }
  }

  try {
    return await work();
  } finally {
    for (const [key, value] of previousValues.entries()) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
}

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