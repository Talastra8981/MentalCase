import { redirect } from "next/navigation";
import { buildGraphProjection } from "@/lib/platform/graph";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { extractDocumentContent, persistUploadBinary } from "@/lib/platform/ingestion";
import {
  calculateLexicalScore,
  cosineSimilarity,
  createChunkEmbeddings,
  createChunks,
  createEmbedding,
  createSourceSpansAndCitations,
  createTextBlocks,
  tokenize,
} from "@/lib/platform/intelligence";
import { extractMatterIntelligenceWithFallback } from "@/lib/platform/model-extraction";
import {
  createId,
  readPlatformState,
  sha256Hex,
  writePlatformState,
} from "@/lib/platform/store";
import type {
  CanonicalEntityRecord,
  ChunkRecord,
  DocumentArtifactRecord,
  EntityAliasRecord,
  EntityRelationshipRecord,
  ExtractedEntityRecord,
  ExtractedEventRecord,
  DocumentPageRecord,
  DocumentRecord,
  IngestionJobRecord,
  IngestionJobStepRecord,
  MatterRecord,
  MatterTimelineEventRecord,
  PlatformState,
  RetrievalDisplayRun,
  RetrievalResultRecord,
  RetrievalRunRecord,
  UploadSessionRecord,
  WorkspaceSnapshot,
} from "@/lib/platform/types";

const defaultStorageBucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || "legal-documents";

type CreateMatterInput = {
  name: string;
  referenceCode: string;
};

type UploadDocumentInput = {
  matterId: string;
  title: string;
  documentType: string;
  file: File;
};

type RetrievalInput = {
  matterId: string;
  queryText: string;
  topK?: number;
};

type WorkerContext = {
  state: PlatformState;
  document: DocumentRecord;
  uploadSession: UploadSessionRecord;
  ingestionJob: IngestionJobRecord;
  fileBuffer: Buffer;
  fileName: string;
};

export async function getWorkspaceSnapshot(selectedMatterId?: string): Promise<WorkspaceSnapshot> {
  const state = await readPlatformState();
  const matters = [...state.matters].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  const selectedMatter = matters.find((matter) => matter.id === selectedMatterId) ?? matters[0] ?? null;
  const documents = state.documents
    .filter((document) => (selectedMatter ? document.matterId === selectedMatter.id : true))
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  const uploadSessions = state.uploadSessions
    .filter((session) => (selectedMatter ? session.matterId === selectedMatter.id : true))
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  const ingestionJobs = state.ingestionJobs
    .filter((job) => (selectedMatter ? job.matterId === selectedMatter.id : true))
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  const ingestionJobSteps = state.ingestionJobSteps
    .filter((step) => (selectedMatter ? step.matterId === selectedMatter.id : true))
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));

  const latestRun = selectedMatter
    ? state.retrievalRuns
        .filter((run) => run.matterId === selectedMatter.id)
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0] ?? null
    : null;

  const canonicalEntities = selectedMatter
    ? dedupeCanonicalEntities(state.canonicalEntities.filter((entity) => entity.matterId === selectedMatter.id))
    : dedupeCanonicalEntities(state.canonicalEntities);
  const entityRelationships = selectedMatter
    ? state.entityRelationships.filter((relationship) => relationship.matterId === selectedMatter.id)
    : state.entityRelationships;
  const timelineEvents = selectedMatter
    ? [...state.matterTimelineEvents].filter((event) => event.matterId === selectedMatter.id).sort(compareTimelineEvents)
    : [...state.matterTimelineEvents].sort(compareTimelineEvents);
  const evidenceLinks = selectedMatter
    ? state.evidenceLinks.filter((link) => link.matterId === selectedMatter.id)
    : state.evidenceLinks;
  const graphNodes = selectedMatter ? state.graphNodes.filter((node) => node.matterId === selectedMatter.id) : state.graphNodes;
  const graphEdges = selectedMatter ? state.graphEdges.filter((edge) => edge.matterId === selectedMatter.id) : state.graphEdges;

  return {
    dataSource: {
      mode: isSupabaseConfigured() ? "supabase-ready" : "local-fallback",
      supabaseConfigured: isSupabaseConfigured(),
      storageBucket: defaultStorageBucket,
      notes: buildRuntimeNotes(),
    },
    organization: state.organization,
    matters,
    selectedMatter,
    documents,
    uploadSessions,
    ingestionJobs,
    ingestionJobSteps,
    latestRetrievalRun: latestRun ? buildRetrievalDisplayRun(state, latestRun.id) : null,
    canonicalEntities,
    entityRelationships,
    timelineEvents,
    evidenceLinks,
    graphNodes,
    graphEdges,
    metrics: {
      matterCount: state.matters.length,
      documentCount: state.documents.length,
      readyDocumentCount: state.documents.filter((document) => document.ingestionStatus === "ready").length,
      chunkCount: selectedMatter ? state.chunks.filter((chunk) => chunk.matterId === selectedMatter.id).length : state.chunks.length,
      citationCount: selectedMatter ? state.citations.filter((citation) => citation.matterId === selectedMatter.id).length : state.citations.length,
      entityCount: canonicalEntities.length,
      relationshipCount: entityRelationships.length,
      timelineEventCount: timelineEvents.length,
      evidenceLinkCount: evidenceLinks.length,
      graphNodeCount: graphNodes.length,
      graphEdgeCount: graphEdges.length,
    },
  };
}

export async function reviewCanonicalEntity(
  matterId: string,
  entityId: string,
  reviewStatus: CanonicalEntityRecord["reviewStatus"],
): Promise<void> {
  const state = await readPlatformState();
  const entity = state.canonicalEntities.find((candidate) => candidate.id === entityId && candidate.matterId === matterId);
  if (!entity) {
    throw new Error("Canonical entity not found.");
  }

  entity.reviewStatus = reviewStatus;
  state.graphNodes
    .filter((node) => node.sourceEntityId === entityId)
    .forEach((node) => {
      node.reviewStatus = reviewStatus;
    });
  await writePlatformState(state);
}

export async function reviewEntityRelationship(
  matterId: string,
  relationshipId: string,
  reviewStatus: CanonicalEntityRecord["reviewStatus"],
): Promise<void> {
  const state = await readPlatformState();
  const relationship = state.entityRelationships.find(
    (candidate) => candidate.id === relationshipId && candidate.matterId === matterId,
  );
  if (!relationship) {
    throw new Error("Relationship not found.");
  }

  relationship.reviewStatus = reviewStatus;
  state.graphEdges
    .filter((edge) => edge.sourceRelationshipId === relationshipId)
    .forEach((edge) => {
      edge.reviewStatus = reviewStatus;
    });
  await writePlatformState(state);
}

export async function reviewTimelineEvent(
  matterId: string,
  timelineEventId: string,
  reviewStatus: MatterTimelineEventRecord["reviewStatus"],
): Promise<void> {
  const state = await readPlatformState();
  const timelineEvent = state.matterTimelineEvents.find(
    (candidate) => candidate.id === timelineEventId && candidate.matterId === matterId,
  );
  if (!timelineEvent) {
    throw new Error("Timeline event not found.");
  }

  timelineEvent.reviewStatus = reviewStatus;
  state.graphNodes
    .filter((node) => node.sourceEventId === timelineEventId)
    .forEach((node) => {
      node.reviewStatus = reviewStatus;
    });
  state.graphEdges
    .filter((edge) => edge.sourceTimelineEventId === timelineEventId)
    .forEach((edge) => {
      edge.reviewStatus = reviewStatus;
    });
  await writePlatformState(state);
}

export async function createMatter(input: CreateMatterInput): Promise<MatterRecord> {
  const name = input.name.trim();
  const referenceCode = input.referenceCode.trim().toUpperCase();

  if (!name || !referenceCode) {
    throw new Error("Matter name and reference code are required.");
  }

  const state = await readPlatformState();
  const now = new Date().toISOString();

  const matter: MatterRecord = {
    id: createId("matter"),
    orgId: state.organization.id,
    name,
    referenceCode,
    status: "active",
    createdAt: now,
  };

  state.matters.unshift(matter);
  await writePlatformState(state);
  return matter;
}

export async function uploadDocument(input: UploadDocumentInput): Promise<DocumentRecord> {
  const title = input.title.trim();
  const documentType = input.documentType.trim();
  const file = input.file;

  if (!title || !documentType) {
    throw new Error("Document title and type are required.");
  }

  if (!file || file.size === 0) {
    throw new Error("A file upload is required.");
  }

  const state = await readPlatformState();
  const matter = state.matters.find((candidate) => candidate.id === input.matterId);

  if (!matter) {
    throw new Error("Matter not found.");
  }

  const now = new Date().toISOString();
  const fileBuffer = Buffer.from(await file.arrayBuffer());
  const checksumSha256 = sha256Hex(fileBuffer);
  const safeName = sanitizeFileName(file.name || title);
  const relativeStoragePath = `${matter.referenceCode}/${Date.now()}-${safeName}`;

  await persistUploadBinary(relativeStoragePath, fileBuffer, file.type || null);

  const document: DocumentRecord = {
    id: createId("document"),
    orgId: state.organization.id,
    matterId: matter.id,
    title,
    documentType,
    sourceType: "upload",
    ingestionStatus: "processing",
    storageBucket: defaultStorageBucket,
    storagePath: relativeStoragePath,
    mimeType: file.type || null,
    fileSizeBytes: file.size,
    createdAt: now,
    updatedAt: now,
  };

  const uploadSession: UploadSessionRecord = {
    id: createId("upload"),
    orgId: state.organization.id,
    matterId: matter.id,
    documentId: document.id,
    originalFilename: file.name || title,
    mimeType: file.type || null,
    fileSizeBytes: file.size,
    storageBucket: defaultStorageBucket,
    storagePath: relativeStoragePath,
    status: "uploaded",
    checksumSha256,
    metadata: {
      source: "local-upload",
    },
    createdAt: now,
    updatedAt: now,
  };

  const documentVersion = {
    id: createId("version"),
    documentId: document.id,
    versionNumber: 1,
    storagePath: relativeStoragePath,
    mimeType: file.type || null,
    fileSizeBytes: file.size,
    createdAt: now,
  };

  const ingestionJob: IngestionJobRecord = {
    id: createId("job"),
    orgId: state.organization.id,
    matterId: matter.id,
    documentId: document.id,
    pipeline: "parse",
    status: "running",
    priority: 100,
    attemptCount: 1,
    errorMessage: null,
    payload: {
      uploadSessionId: uploadSession.id,
      filename: file.name || title,
    },
    createdAt: now,
    startedAt: now,
    completedAt: null,
  };

  state.documents.unshift(document);
  state.documentVersions.unshift(documentVersion);
  state.uploadSessions.unshift(uploadSession);
  state.ingestionJobs.unshift(ingestionJob);

  await runLocalIngestionWorker({
    state,
    document,
    uploadSession,
    ingestionJob,
    fileBuffer,
    fileName: file.name || title,
  });

  return document;
}

export async function runRetrieval(input: RetrievalInput): Promise<RetrievalRunRecord> {
  const queryText = input.queryText.trim();

  if (!queryText) {
    throw new Error("A retrieval query is required.");
  }

  const state = await readPlatformState();
  const matter = state.matters.find((candidate) => candidate.id === input.matterId);

  if (!matter) {
    throw new Error("Matter not found.");
  }

  const relevantChunks = state.chunks.filter((chunk) => chunk.matterId === matter.id);
  const queryEmbedding = createEmbedding(queryText);
  const queryTokens = tokenize(queryText);
  const run: RetrievalRunRecord = {
    id: createId("retrieval"),
    orgId: state.organization.id,
    matterId: matter.id,
    queryText,
    retrievalMode: "hybrid",
    provider: "local-demo",
    model: "deterministic-vector-v1",
    topK: input.topK ?? 8,
    createdAt: new Date().toISOString(),
  };

  state.retrievalRuns.unshift(run);

  const results = relevantChunks
    .map((chunk) => {
      const lexicalScore = calculateLexicalScore(queryTokens, tokenize(chunk.textContent));
      const embedding = state.chunkEmbeddings.find((candidate) => candidate.chunkId === chunk.id);
      const semanticScore = embedding ? cosineSimilarity(queryEmbedding, embedding.embedding) : 0;
      const finalScore = lexicalScore * 0.6 + semanticScore * 0.4;

      return {
        chunkId: chunk.id,
        lexicalScore,
        semanticScore,
        finalScore,
      };
    })
    .filter((result) => result.finalScore > 0)
    .sort((left, right) => right.finalScore - left.finalScore)
    .slice(0, run.topK)
    .map<RetrievalResultRecord>((result, index) => ({
      retrievalRunId: run.id,
      chunkId: result.chunkId,
      rank: index + 1,
      lexicalScore: Number(result.lexicalScore.toFixed(4)),
      semanticScore: Number(result.semanticScore.toFixed(4)),
      finalScore: Number(result.finalScore.toFixed(4)),
      selectedForContext: index < 4,
    }));

  state.retrievalResults = state.retrievalResults.filter((candidate) => candidate.retrievalRunId !== run.id);
  state.retrievalResults.unshift(...results);
  await writePlatformState(state);
  return run;
}

export async function rebuildMatterMemory(matterId: string): Promise<void> {
  const state = await readPlatformState();
  const matter = state.matters.find((candidate) => candidate.id === matterId);

  if (!matter) {
    throw new Error("Matter not found.");
  }

  const latestDocument = state.documents
    .filter((document) => document.matterId === matter.id)
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0];

  if (!latestDocument) {
    return;
  }

  await rebuildMatterIntelligence(state, matter, latestDocument);
  await writePlatformState(state);
}

async function runLocalIngestionWorker(context: WorkerContext): Promise<void> {
  const { state, document, uploadSession, ingestionJob, fileBuffer, fileName } = context;
  const jobId = ingestionJob.id;
  const matter = state.matters.find((candidate) => candidate.id === document.matterId);

  if (!matter) {
    throw new Error("Matter not found for ingestion.");
  }

  const steps = [
    createJobStep(state, ingestionJob, "extract_text"),
    createJobStep(state, ingestionJob, "segment_text"),
    createJobStep(state, ingestionJob, "build_chunks"),
    createJobStep(state, ingestionJob, "build_embeddings"),
    createJobStep(state, ingestionJob, "build_citations"),
  ];

  try {
    startStep(state, steps[0].id);
    const extractedContent = await extractDocumentContent(fileBuffer, fileName, document.mimeType);
    completeStep(state, steps[0].id, {
      chars: String(extractedContent.text.length),
      parser: extractedContent.metadata.parser ?? "unknown",
    });

    const artifact = createParsedArtifact(
      state,
      ingestionJob,
      document,
      extractedContent.text,
      extractedContent.artifactType,
      extractedContent.metadata,
    );
    const pages = createDocumentPages(state, document, artifact, extractedContent.pageTexts);

    startStep(state, steps[1].id);
    const blocks = createTextBlocks(createId, document, artifact.id, pages);
    state.textBlocks = state.textBlocks.filter((candidate) => candidate.documentId !== document.id);
    state.textBlocks.unshift(...blocks.slice().reverse());
    completeStep(state, steps[1].id, { blocks: String(blocks.length) });

    startStep(state, steps[2].id);
    const chunks = createChunks(createId, document, artifact.id, blocks);
    state.chunks = state.chunks.filter((candidate) => candidate.documentId !== document.id);
    state.chunks.unshift(...chunks.slice().reverse());
    completeStep(state, steps[2].id, { chunks: String(chunks.length) });

    startStep(state, steps[3].id);
    state.chunkEmbeddings = state.chunkEmbeddings.filter(
      (candidate) => candidate.matterId !== document.matterId || !chunks.some((chunk) => chunk.id === candidate.chunkId),
    );
    const embeddings = createChunkEmbeddings(createId, document, chunks);
    state.chunkEmbeddings.unshift(...embeddings.reverse());
    completeStep(state, steps[3].id, { dimensions: String(embeddings[0]?.dimensions ?? 0) });

    startStep(state, steps[4].id);
    const { sourceSpans, citations } = createSourceSpansAndCitations(
      createId,
      document,
      matter.referenceCode,
      pages,
      blocks,
      chunks,
    );
    state.sourceSpans = state.sourceSpans.filter((candidate) => candidate.documentId !== document.id);
    state.citations = state.citations.filter((candidate) => candidate.documentId !== document.id);
    state.sourceSpans.unshift(...sourceSpans.reverse());
    state.citations.unshift(...citations.reverse());
    completeStep(state, steps[4].id, { citations: String(state.citations.filter((citation) => citation.documentId === document.id).length) });

    const entityStep = createJobStep(state, ingestionJob, "extract_entities");
    startStep(state, entityStep.id);
    await rebuildMatterIntelligence(state, matter, document);
    completeStep(state, entityStep.id, {
      entities: String(state.extractedEntities.filter((entity) => entity.documentId === document.id).length),
    });

    const timelineStep = createJobStep(state, ingestionJob, "extract_timeline");
    startStep(state, timelineStep.id);
    completeStep(state, timelineStep.id, {
      events: String(state.extractedEvents.filter((event) => event.documentId === document.id).length),
    });

    const now = new Date().toISOString();
    updateDocumentStatus(state, document.id, "ready", now);
    updateUploadSessionStatus(state, uploadSession.id, "completed", now);
    updateJobStatus(state, jobId, "completed", now, null);
    await writePlatformState(state);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown ingestion failure.";
    failActiveSteps(state, jobId, message);
    const now = new Date().toISOString();
    updateDocumentStatus(state, document.id, "failed", now);
    updateUploadSessionStatus(state, uploadSession.id, "failed", now);
    updateJobStatus(state, jobId, "failed", now, message);
    await writePlatformState(state);
  }
}

function createParsedArtifact(
  state: PlatformState,
  ingestionJob: IngestionJobRecord,
  document: DocumentRecord,
  extractedText: string,
  artifactType: DocumentArtifactRecord["artifactType"],
  metadata: Record<string, string>,
): DocumentArtifactRecord {
  const artifact: DocumentArtifactRecord = {
    id: createId("artifact"),
    orgId: document.orgId,
    matterId: document.matterId,
    documentId: document.id,
    artifactType,
    status: "ready",
    versionNumber: 1,
    textContent: extractedText,
    metadata,
    sourceJobId: ingestionJob.id,
    createdAt: new Date().toISOString(),
  };

  state.documentArtifacts = state.documentArtifacts.filter(
    (candidate) => !(candidate.documentId === document.id && candidate.artifactType === artifact.artifactType),
  );
  state.documentArtifacts.unshift(artifact);
  return artifact;
}

function createDocumentPages(
  state: PlatformState,
  document: DocumentRecord,
  artifact: DocumentArtifactRecord,
  pageTexts: string[],
): DocumentPageRecord[] {
  state.documentPages = state.documentPages.filter((candidate) => candidate.documentId !== document.id);

  const pages = pageTexts.map((pageText, index) => ({
    id: createId("page"),
    orgId: document.orgId,
    matterId: document.matterId,
    documentId: document.id,
    artifactId: artifact.id,
    pageNumber: index + 1,
    extractedText: pageText.trim(),
    createdAt: new Date().toISOString(),
  } satisfies DocumentPageRecord));

  state.documentPages.unshift(...pages.reverse());
  return pages;
}

function createJobStep(
  state: PlatformState,
  ingestionJob: IngestionJobRecord,
  stepKey: string,
): IngestionJobStepRecord {
  const step: IngestionJobStepRecord = {
    id: createId("step"),
    ingestionJobId: ingestionJob.id,
    orgId: ingestionJob.orgId,
    matterId: ingestionJob.matterId,
    documentId: ingestionJob.documentId,
    stepKey,
    status: "queued",
    startedAt: null,
    completedAt: null,
    details: {},
    errorMessage: null,
    createdAt: new Date().toISOString(),
  };

  state.ingestionJobSteps.unshift(step);
  return step;
}

function startStep(state: PlatformState, stepId: string): void {
  const step = state.ingestionJobSteps.find((candidate) => candidate.id === stepId);
  if (!step) {
    return;
  }
  step.status = "running";
  step.startedAt = new Date().toISOString();
}

function completeStep(state: PlatformState, stepId: string, details: Record<string, string>): void {
  const step = state.ingestionJobSteps.find((candidate) => candidate.id === stepId);
  if (!step) {
    return;
  }
  step.status = "completed";
  step.details = details;
  step.completedAt = new Date().toISOString();
}

function failActiveSteps(state: PlatformState, ingestionJobId: string, errorMessage: string): void {
  state.ingestionJobSteps
    .filter((step) => step.ingestionJobId === ingestionJobId && step.status !== "completed")
    .forEach((step) => {
      step.status = step.status === "queued" ? "skipped" : "failed";
      step.errorMessage = errorMessage;
      step.completedAt = new Date().toISOString();
    });
}

function updateDocumentStatus(
  state: PlatformState,
  documentId: string,
  status: DocumentRecord["ingestionStatus"],
  timestamp: string,
): void {
  const document = state.documents.find((candidate) => candidate.id === documentId);
  if (!document) {
    return;
  }
  document.ingestionStatus = status;
  document.updatedAt = timestamp;
}

function updateUploadSessionStatus(
  state: PlatformState,
  uploadSessionId: string,
  status: UploadSessionRecord["status"],
  timestamp: string,
): void {
  const uploadSession = state.uploadSessions.find((candidate) => candidate.id === uploadSessionId);
  if (!uploadSession) {
    return;
  }
  uploadSession.status = status;
  uploadSession.updatedAt = timestamp;
}

function updateJobStatus(
  state: PlatformState,
  jobId: string,
  status: IngestionJobRecord["status"],
  timestamp: string,
  errorMessage: string | null,
): void {
  const job = state.ingestionJobs.find((candidate) => candidate.id === jobId);
  if (!job) {
    return;
  }

  job.status = status;
  job.errorMessage = errorMessage;
  job.completedAt = timestamp;
}

function buildRetrievalDisplayRun(state: PlatformState, retrievalRunId: string): RetrievalDisplayRun | null {
  const run = state.retrievalRuns.find((candidate) => candidate.id === retrievalRunId);

  if (!run) {
    return null;
  }

  const results = state.retrievalResults
    .filter((candidate) => candidate.retrievalRunId === run.id)
    .sort((left, right) => left.rank - right.rank)
    .map((result) => {
      const chunk = state.chunks.find((candidate) => candidate.id === result.chunkId);
      if (!chunk) {
        return null;
      }
      const document = state.documents.find((candidate) => candidate.id === chunk.documentId);
      const citations = state.citations
        .filter((candidate) => candidate.chunkId === chunk.id)
        .slice(0, 3)
        .map((candidate) => candidate.citationLabel);

      return {
        rank: result.rank,
        finalScore: result.finalScore,
        excerpt: chunk.textContent,
        documentTitle: document?.title ?? "Unknown document",
        citations,
      };
    })
    .filter((result): result is NonNullable<typeof result> => result !== null);

  return {
    id: run.id,
    queryText: run.queryText,
    retrievalMode: run.retrievalMode,
    createdAt: run.createdAt,
    results,
  };
}

function sanitizeFileName(fileName: string): string {
  return fileName.toLowerCase().replace(/[^a-z0-9.-]+/g, "-");
}

async function rebuildMatterIntelligence(state: PlatformState, matter: MatterRecord, latestDocument: DocumentRecord): Promise<void> {
  const matterDocumentIds = state.documents.filter((document) => document.matterId === matter.id).map((document) => document.id);
  const matterCanonicalEntityIds = new Set(
    state.canonicalEntities.filter((entity) => entity.matterId === matter.id).map((entity) => entity.id),
  );
  const matterExtractedEventIds = new Set(
    state.extractedEvents.filter((event) => event.matterId === matter.id).map((event) => event.id),
  );
  state.extractedEntities = state.extractedEntities.filter((entity) => entity.matterId !== matter.id);
  state.canonicalEntities = state.canonicalEntities.filter((entity) => entity.matterId !== matter.id);
  state.entityAliases = state.entityAliases.filter((alias) => !matterCanonicalEntityIds.has(alias.canonicalEntityId));
  state.entityRelationships = state.entityRelationships.filter((relationship) => relationship.matterId !== matter.id);
  state.extractedEvents = state.extractedEvents.filter((event) => event.matterId !== matter.id);
  state.matterTimelineEvents = state.matterTimelineEvents.filter((event) => event.matterId !== matter.id);
  state.evidenceLinks = state.evidenceLinks.filter((link) => link.matterId !== matter.id);
  state.graphNodes = state.graphNodes.filter((node) => node.matterId !== matter.id);
  state.graphEdges = state.graphEdges.filter((edge) => edge.matterId !== matter.id);

  const rebuiltExtractedEntities: ExtractedEntityRecord[] = [];
  const rebuiltCanonicalEntities: CanonicalEntityRecord[] = [];
  const rebuiltEntityAliases: EntityAliasRecord[] = [];
  const rebuiltEntityRelationships: EntityRelationshipRecord[] = [];
  const rebuiltExtractedEvents: ExtractedEventRecord[] = [];
  const rebuiltTimelineEvents: MatterTimelineEventRecord[] = [];

  for (const documentId of matterDocumentIds) {
    const document = state.documents.find((candidate) => candidate.id === documentId);
    if (!document) {
      continue;
    }

    const documentSpans = state.sourceSpans.filter((span) => span.documentId === documentId);
    const extracted = await extractMatterIntelligenceWithFallback(createId, matter, document, documentSpans);
    rebuiltExtractedEntities.push(...extracted.extractedEntities);
    rebuiltCanonicalEntities.push(...extracted.canonicalEntities);
    rebuiltEntityAliases.push(...extracted.entityAliases);
    rebuiltEntityRelationships.push(...extracted.entityRelationships);
    rebuiltExtractedEvents.push(...extracted.extractedEvents);
    rebuiltTimelineEvents.push(
      ...extracted.matterTimelineEvents
        .map((event) => ({
          ...event,
          metadata: {
            ...event.metadata,
            documentId,
            latestDocumentId: latestDocument.id,
          },
        }))
        ,
    );
  }

  const consolidatedMatterIntelligence = consolidateMatterIntelligence(
    rebuiltCanonicalEntities,
    rebuiltEntityAliases,
    rebuiltEntityRelationships,
  );
  const consolidatedMatterEvents = consolidateMatterEvents(rebuiltExtractedEvents, rebuiltTimelineEvents);

  state.extractedEntities.unshift(...rebuiltExtractedEntities.reverse());
  state.canonicalEntities.unshift(...consolidatedMatterIntelligence.canonicalEntities.reverse());
  state.entityAliases.unshift(...consolidatedMatterIntelligence.entityAliases.reverse());
  state.entityRelationships.unshift(...consolidatedMatterIntelligence.entityRelationships.reverse());
  state.extractedEvents.unshift(...consolidatedMatterEvents.extractedEvents.reverse());
  state.matterTimelineEvents.unshift(...consolidatedMatterEvents.timelineEvents.reverse());

  const matterDocuments = state.documents.filter((document) => document.matterId === matter.id);
  const matterCanonicalEntities = state.canonicalEntities.filter((entity) => entity.matterId === matter.id);
  const matterRelationships = state.entityRelationships.filter((relationship) => relationship.matterId === matter.id);
  const matterExtractedEntities = state.extractedEntities.filter((entity) => entity.matterId === matter.id);
  const matterExtractedEvents = state.extractedEvents.filter((event) => event.matterId === matter.id);
  const matterTimelineEvents = state.matterTimelineEvents.filter((event) => event.matterId === matter.id);
  const matterSourceSpans = state.sourceSpans.filter((span) => span.matterId === matter.id);
  const matterCitations = state.citations.filter((citation) => citation.matterId === matter.id);
  const graphProjection = buildGraphProjection(
    createId,
    matter,
    matterDocuments,
    matterCanonicalEntities,
    matterRelationships,
    matterExtractedEntities,
    matterExtractedEvents,
    matterTimelineEvents,
    matterSourceSpans,
    matterCitations,
  );

  state.evidenceLinks.unshift(...graphProjection.evidenceLinks.reverse());
  state.graphNodes.unshift(...graphProjection.graphNodes.reverse());
  state.graphEdges.unshift(...graphProjection.graphEdges.reverse());
}

function dedupeCanonicalEntities(entities: CanonicalEntityRecord[]): CanonicalEntityRecord[] {
  const map = new Map<string, CanonicalEntityRecord>();
  entities.forEach((entity) => {
    const key = `${entity.matterId}:${entity.entityType}:${entity.normalizedLabel}`;
    if (!map.has(key)) {
      map.set(key, entity);
    }
  });
  return [...map.values()];
}

function consolidateMatterIntelligence(
  canonicalEntities: CanonicalEntityRecord[],
  entityAliases: EntityAliasRecord[],
  entityRelationships: EntityRelationshipRecord[],
): {
  canonicalEntities: CanonicalEntityRecord[];
  entityAliases: EntityAliasRecord[];
  entityRelationships: EntityRelationshipRecord[];
} {
  const canonicalEntityMap = new Map<string, CanonicalEntityRecord>();
  const canonicalIdMap = new Map<string, string>();

  canonicalEntities.forEach((entity) => {
    const key = `${entity.matterId}:${entity.entityType}:${entity.normalizedLabel}`;
    const existing = canonicalEntityMap.get(key);
    if (!existing) {
      canonicalEntityMap.set(key, entity);
      canonicalIdMap.set(entity.id, entity.id);
      return;
    }

    const selectedEntity = shouldPreferCanonicalEntity(existing, entity) ? entity : existing;
    const mergedEntity = {
      ...selectedEntity,
      confidence: Math.max(existing.confidence, entity.confidence),
      metadata: {
        ...existing.metadata,
        ...entity.metadata,
      },
      reviewStatus: existing.reviewStatus === "approved" || entity.reviewStatus === "approved"
        ? "approved"
        : existing.reviewStatus === "rejected" && entity.reviewStatus === "rejected"
          ? "rejected"
          : "candidate",
      createdAt: existing.createdAt < entity.createdAt ? existing.createdAt : entity.createdAt,
    } satisfies CanonicalEntityRecord;

    canonicalEntityMap.set(key, mergedEntity);
    canonicalIdMap.set(existing.id, mergedEntity.id);
    canonicalIdMap.set(entity.id, mergedEntity.id);
  });

  const aliasMap = new Map<string, EntityAliasRecord>();
  entityAliases.forEach((alias) => {
    const canonicalEntityId = canonicalIdMap.get(alias.canonicalEntityId) ?? alias.canonicalEntityId;
    const key = `${canonicalEntityId}:${alias.extractedEntityId ?? "none"}:${alias.alias.toLowerCase()}`;
    if (!aliasMap.has(key)) {
      aliasMap.set(key, {
        ...alias,
        canonicalEntityId,
      });
    }
  });

  const relationshipMap = new Map<string, EntityRelationshipRecord>();
  entityRelationships.forEach((relationship) => {
    const subjectEntityId = canonicalIdMap.get(relationship.subjectEntityId) ?? relationship.subjectEntityId;
    const objectEntityId = canonicalIdMap.get(relationship.objectEntityId) ?? relationship.objectEntityId;

    if (subjectEntityId === objectEntityId) {
      return;
    }

    const key = [
      relationship.matterId,
      subjectEntityId,
      objectEntityId,
      relationship.relationshipType,
      relationship.evidenceSpanId ?? "none",
    ].join(":");

    if (!relationshipMap.has(key)) {
      relationshipMap.set(key, {
        ...relationship,
        subjectEntityId,
        objectEntityId,
      });
    }
  });

  return {
    canonicalEntities: [...canonicalEntityMap.values()].sort((left, right) => left.preferredLabel.localeCompare(right.preferredLabel)),
    entityAliases: [...aliasMap.values()],
    entityRelationships: [...relationshipMap.values()],
  };
}

function shouldPreferCanonicalEntity(existing: CanonicalEntityRecord, candidate: CanonicalEntityRecord): boolean {
  if (candidate.confidence !== existing.confidence) {
    return candidate.confidence > existing.confidence;
  }

  if (candidate.preferredLabel.length !== existing.preferredLabel.length) {
    return candidate.preferredLabel.length > existing.preferredLabel.length;
  }

  return candidate.createdAt < existing.createdAt;
}

function consolidateMatterEvents(
  extractedEvents: ExtractedEventRecord[],
  timelineEvents: MatterTimelineEventRecord[],
): {
  extractedEvents: ExtractedEventRecord[];
  timelineEvents: MatterTimelineEventRecord[];
} {
  const extractedEventMap = new Map<string, ExtractedEventRecord>();
  const extractedEventIdMap = new Map<string, string>();

  extractedEvents.forEach((event) => {
    const key = buildMatterEventKey(event.eventType, event.eventDate, event.label);
    const existing = extractedEventMap.get(key);

    if (!existing) {
      extractedEventMap.set(key, event);
      extractedEventIdMap.set(event.id, event.id);
      return;
    }

    const selectedEvent = shouldPreferExtractedEvent(existing, event) ? event : existing;
    const mergedEvent = {
      ...selectedEvent,
      confidence: Math.max(existing.confidence, event.confidence),
      metadata: {
        ...existing.metadata,
        ...event.metadata,
      },
      createdAt: existing.createdAt < event.createdAt ? existing.createdAt : event.createdAt,
    } satisfies ExtractedEventRecord;

    extractedEventMap.set(key, mergedEvent);
    extractedEventIdMap.set(existing.id, mergedEvent.id);
    extractedEventIdMap.set(event.id, mergedEvent.id);
  });

  const timelineMap = new Map<string, MatterTimelineEventRecord>();
  timelineEvents.forEach((event) => {
    const resolvedExtractedEventId = event.extractedEventId
      ? (extractedEventIdMap.get(event.extractedEventId) ?? event.extractedEventId)
      : null;
    const eventType = event.metadata.eventType ?? "undated_reference";
    const key = resolvedExtractedEventId
      ?? buildMatterEventKey(eventType, event.eventDate, event.title);
    const existing = timelineMap.get(key);

    if (!existing) {
      timelineMap.set(key, {
        ...event,
        extractedEventId: resolvedExtractedEventId,
      });
      return;
    }

    const selectedEvent = shouldPreferTimelineEvent(existing, event) ? event : existing;
    timelineMap.set(key, {
      ...selectedEvent,
      extractedEventId: resolvedExtractedEventId ?? existing.extractedEventId,
      confidence: Math.max(existing.confidence, event.confidence),
      reviewStatus: existing.reviewStatus === "approved" || event.reviewStatus === "approved"
        ? "approved"
        : existing.reviewStatus === "rejected" && event.reviewStatus === "rejected"
          ? "rejected"
          : "candidate",
      metadata: {
        ...existing.metadata,
        ...event.metadata,
      },
      createdAt: existing.createdAt < event.createdAt ? existing.createdAt : event.createdAt,
    });
  });

  const consolidatedExtractedEvents = [...extractedEventMap.values()].sort(compareEvents);
  const consolidatedTimelineEvents = [...timelineMap.values()]
    .sort(compareTimelineEvents)
    .map((event, index) => ({
      ...event,
      chronologyOrder: index + 1,
    }));

  return {
    extractedEvents: consolidatedExtractedEvents,
    timelineEvents: consolidatedTimelineEvents,
  };
}

function shouldPreferExtractedEvent(existing: ExtractedEventRecord, candidate: ExtractedEventRecord): boolean {
  if (candidate.confidence !== existing.confidence) {
    return candidate.confidence > existing.confidence;
  }

  if (candidate.label.length !== existing.label.length) {
    return candidate.label.length < existing.label.length;
  }

  return candidate.createdAt < existing.createdAt;
}

function shouldPreferTimelineEvent(existing: MatterTimelineEventRecord, candidate: MatterTimelineEventRecord): boolean {
  if (candidate.confidence !== existing.confidence) {
    return candidate.confidence > existing.confidence;
  }

  if (candidate.title.length !== existing.title.length) {
    return candidate.title.length < existing.title.length;
  }

  return candidate.createdAt < existing.createdAt;
}

function buildMatterEventKey(eventType: string, eventDate: string | null, label: string): string {
  return [eventType, eventDate ?? "undated", normalizeEventLabel(label, eventDate)].join(":");
}

function normalizeEventLabel(label: string, eventDate: string | null): string {
  const withoutIsoDate = eventDate ? label.replace(new RegExp(`\\bon ${eventDate}\\b`, "ig"), "") : label;
  return withoutIsoDate.toLowerCase().replace(/[^a-z0-9$]+/g, " ").trim();
}

function compareTimelineEvents(left: MatterTimelineEventRecord, right: MatterTimelineEventRecord): number {
  const leftKey = left.eventDate ?? left.createdAt;
  const rightKey = right.eventDate ?? right.createdAt;
  return leftKey.localeCompare(rightKey);
}

function compareEvents(left: ExtractedEventRecord, right: ExtractedEventRecord): number {
  if (left.eventDate && right.eventDate) {
    return left.eventDate.localeCompare(right.eventDate);
  }

  if (left.eventDate) {
    return -1;
  }

  if (right.eventDate) {
    return 1;
  }

  return left.createdAt.localeCompare(right.createdAt);
}

function buildRuntimeNotes(): string[] {
  const notes = isSupabaseConfigured()
    ? ["Supabase env vars are present. Local state is mirrored to Supabase-backed tables and storage."]
    : ["Supabase env vars are missing, so this workspace is persisting to .data/workspace.json for now."];

  notes.push("PDF parsing is enabled via pdf-parse and image OCR is enabled via Tesseract.js.");
  notes.push(
    process.env.OPENAI_API_KEY?.trim() || process.env.ANTHROPIC_API_KEY?.trim()
      ? "Model-backed extraction is enabled when the configured provider responds; deterministic extraction remains the fallback."
      : "Entity and timeline extraction are currently deterministic until a model provider is configured.",
  );
  return notes;
}

export function redirectToMatter(matterId?: string): never {
  redirect(matterId ? `/?matter=${encodeURIComponent(matterId)}` : "/");
}
