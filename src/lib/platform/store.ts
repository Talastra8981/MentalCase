import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { loadSupabasePlatformState, saveSupabasePlatformState } from "@/lib/platform/supabase-store";
import type { PlatformState } from "@/lib/platform/types";

const storeDirectory = path.join(process.cwd(), ".data");
const storeFilePath = path.join(storeDirectory, "workspace.json");

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createSeedState(): PlatformState {
  const now = new Date().toISOString();
  const orgId = randomUUID();

  return {
    organization: {
      id: orgId,
      name: "Demo Legal Group",
      slug: "demo-legal-group",
      createdAt: now,
    },
    matters: [],
    documents: [],
    documentVersions: [],
    uploadSessions: [],
    ingestionJobs: [],
    ingestionJobSteps: [],
    documentArtifacts: [],
    documentPages: [],
    textBlocks: [],
    chunks: [],
    chunkEmbeddings: [],
    sourceSpans: [],
    citations: [],
    retrievalRuns: [],
    retrievalResults: [],
    extractedEntities: [],
    canonicalEntities: [],
    entityAliases: [],
    entityRelationships: [],
    extractedEvents: [],
    matterTimelineEvents: [],
    evidenceLinks: [],
    graphNodes: [],
    graphEdges: [],
  };
}

async function ensureStore(): Promise<void> {
  await mkdir(storeDirectory, { recursive: true });

  try {
    await readFile(storeFilePath, "utf8");
  } catch {
    await writeFile(storeFilePath, JSON.stringify(createSeedState(), null, 2), "utf8");
  }
}

async function readLocalPlatformState(): Promise<PlatformState> {
  await ensureStore();
  const content = await readFile(storeFilePath, "utf8");
  const parsed = JSON.parse(content) as PlatformState;
  const { state, changed } = normalizeLegacyPlatformState(parsed);

  if (changed) {
    await writeFile(storeFilePath, JSON.stringify(state, null, 2), "utf8");
  }

  return state;
}

async function writeLocalPlatformState(state: PlatformState): Promise<void> {
  await ensureStore();
  await writeFile(storeFilePath, JSON.stringify(state, null, 2), "utf8");
}

export async function readPlatformState(): Promise<PlatformState> {
  const localState = await readLocalPlatformState();

  if (!isSupabaseConfigured()) {
    return localState;
  }

  return loadSupabasePlatformState(localState);
}

export async function writePlatformState(state: PlatformState): Promise<void> {
  await writeLocalPlatformState(state);

  if (isSupabaseConfigured()) {
    await saveSupabasePlatformState(state);
  }
}

export function createId(prefix: string): string {
  return randomUUID();
}

export function sha256Hex(input: Buffer): string {
  return createHash("sha256").update(input).digest("hex");
}

function normalizeLegacyPlatformState(state: PlatformState): { state: PlatformState; changed: boolean } {
  const idMap = new Map<string, string>();
  let changed = false;

  const ensureUuid = (value: string | null | undefined): string | null => {
    if (!value) {
      return null;
    }

    if (uuidPattern.test(value)) {
      return value;
    }

    let mapped = idMap.get(value);
    if (!mapped) {
      mapped = randomUUID();
      idMap.set(value, mapped);
    }
    changed = true;
    return mapped;
  };

  const normalizedOrganizationId = ensureUuid(state.organization.id) ?? randomUUID();
  const organization = {
    ...state.organization,
    id: normalizedOrganizationId,
  };

  const matters = state.matters.map((matter) => ({
    ...matter,
    id: ensureUuid(matter.id) ?? matter.id,
    orgId: ensureUuid(matter.orgId) ?? normalizedOrganizationId,
  }));

  const documents = state.documents.map((document) => ({
    ...document,
    id: ensureUuid(document.id) ?? document.id,
    orgId: ensureUuid(document.orgId) ?? normalizedOrganizationId,
    matterId: ensureUuid(document.matterId) ?? document.matterId,
  }));

  const documentVersions = state.documentVersions.map((version) => ({
    ...version,
    id: ensureUuid(version.id) ?? version.id,
    documentId: ensureUuid(version.documentId) ?? version.documentId,
  }));

  const uploadSessions = state.uploadSessions.map((session) => ({
    ...session,
    id: ensureUuid(session.id) ?? session.id,
    orgId: ensureUuid(session.orgId) ?? normalizedOrganizationId,
    matterId: ensureUuid(session.matterId) ?? session.matterId,
    documentId: ensureUuid(session.documentId) ?? null,
  }));

  const ingestionJobs = state.ingestionJobs.map((job) => ({
    ...job,
    id: ensureUuid(job.id) ?? job.id,
    orgId: ensureUuid(job.orgId) ?? normalizedOrganizationId,
    matterId: ensureUuid(job.matterId) ?? job.matterId,
    documentId: ensureUuid(job.documentId) ?? job.documentId,
  }));

  const ingestionJobSteps = state.ingestionJobSteps.map((step) => ({
    ...step,
    id: ensureUuid(step.id) ?? step.id,
    ingestionJobId: ensureUuid(step.ingestionJobId) ?? step.ingestionJobId,
    orgId: ensureUuid(step.orgId) ?? normalizedOrganizationId,
    matterId: ensureUuid(step.matterId) ?? step.matterId,
    documentId: ensureUuid(step.documentId) ?? step.documentId,
  }));

  const documentArtifacts = state.documentArtifacts.map((artifact) => ({
    ...artifact,
    id: ensureUuid(artifact.id) ?? artifact.id,
    orgId: ensureUuid(artifact.orgId) ?? normalizedOrganizationId,
    matterId: ensureUuid(artifact.matterId) ?? artifact.matterId,
    documentId: ensureUuid(artifact.documentId) ?? artifact.documentId,
    sourceJobId: ensureUuid(artifact.sourceJobId) ?? null,
  }));

  const documentPages = state.documentPages.map((page) => ({
    ...page,
    id: ensureUuid(page.id) ?? page.id,
    orgId: ensureUuid(page.orgId) ?? normalizedOrganizationId,
    matterId: ensureUuid(page.matterId) ?? page.matterId,
    documentId: ensureUuid(page.documentId) ?? page.documentId,
    artifactId: ensureUuid(page.artifactId) ?? null,
  }));

  const textBlocks = state.textBlocks.map((block) => ({
    ...block,
    id: ensureUuid(block.id) ?? block.id,
    orgId: ensureUuid(block.orgId) ?? normalizedOrganizationId,
    matterId: ensureUuid(block.matterId) ?? block.matterId,
    documentId: ensureUuid(block.documentId) ?? block.documentId,
    pageId: ensureUuid(block.pageId) ?? null,
    artifactId: ensureUuid(block.artifactId) ?? null,
  }));

  const chunks = state.chunks.map((chunk) => ({
    ...chunk,
    id: ensureUuid(chunk.id) ?? chunk.id,
    orgId: ensureUuid(chunk.orgId) ?? normalizedOrganizationId,
    matterId: ensureUuid(chunk.matterId) ?? chunk.matterId,
    documentId: ensureUuid(chunk.documentId) ?? chunk.documentId,
    sourceArtifactId: ensureUuid(chunk.sourceArtifactId) ?? null,
    textBlockIds: chunk.textBlockIds.map((textBlockId) => ensureUuid(textBlockId) ?? textBlockId),
  }));

  const chunkEmbeddings = state.chunkEmbeddings.map((embedding) => ({
    ...embedding,
    id: ensureUuid(embedding.id) ?? embedding.id,
    orgId: ensureUuid(embedding.orgId) ?? normalizedOrganizationId,
    matterId: ensureUuid(embedding.matterId) ?? embedding.matterId,
    chunkId: ensureUuid(embedding.chunkId) ?? embedding.chunkId,
  }));

  const sourceSpans = state.sourceSpans.map((span) => ({
    ...span,
    id: ensureUuid(span.id) ?? span.id,
    orgId: ensureUuid(span.orgId) ?? normalizedOrganizationId,
    matterId: ensureUuid(span.matterId) ?? span.matterId,
    documentId: ensureUuid(span.documentId) ?? span.documentId,
    pageId: ensureUuid(span.pageId) ?? null,
    textBlockId: ensureUuid(span.textBlockId) ?? null,
    chunkId: ensureUuid(span.chunkId) ?? null,
  }));

  const citations = state.citations.map((citation) => ({
    ...citation,
    id: ensureUuid(citation.id) ?? citation.id,
    orgId: ensureUuid(citation.orgId) ?? normalizedOrganizationId,
    matterId: ensureUuid(citation.matterId) ?? citation.matterId,
    documentId: ensureUuid(citation.documentId) ?? citation.documentId,
    chunkId: ensureUuid(citation.chunkId) ?? null,
    sourceSpanId: ensureUuid(citation.sourceSpanId) ?? citation.sourceSpanId,
  }));

  const retrievalRuns = state.retrievalRuns.map((run) => ({
    ...run,
    id: ensureUuid(run.id) ?? run.id,
    orgId: ensureUuid(run.orgId) ?? normalizedOrganizationId,
    matterId: ensureUuid(run.matterId) ?? run.matterId,
  }));

  const retrievalResults = state.retrievalResults.map((result) => ({
    ...result,
    retrievalRunId: ensureUuid(result.retrievalRunId) ?? result.retrievalRunId,
    chunkId: ensureUuid(result.chunkId) ?? result.chunkId,
  }));

  const extractedEntities = state.extractedEntities.map((entity) => ({
    ...entity,
    id: ensureUuid(entity.id) ?? entity.id,
    orgId: ensureUuid(entity.orgId) ?? normalizedOrganizationId,
    matterId: ensureUuid(entity.matterId) ?? entity.matterId,
    documentId: ensureUuid(entity.documentId) ?? entity.documentId,
    sourceSpanId: ensureUuid(entity.sourceSpanId) ?? null,
    chunkId: ensureUuid(entity.chunkId) ?? null,
  }));

  const canonicalEntities = state.canonicalEntities.map((entity) => ({
    ...entity,
    id: ensureUuid(entity.id) ?? entity.id,
    orgId: ensureUuid(entity.orgId) ?? normalizedOrganizationId,
    matterId: ensureUuid(entity.matterId) ?? entity.matterId,
  }));

  const entityAliases = state.entityAliases.map((alias) => ({
    ...alias,
    id: ensureUuid(alias.id) ?? alias.id,
    canonicalEntityId: ensureUuid(alias.canonicalEntityId) ?? alias.canonicalEntityId,
    extractedEntityId: ensureUuid(alias.extractedEntityId) ?? null,
  }));

  const entityRelationships = state.entityRelationships.map((relationship) => ({
    ...relationship,
    id: ensureUuid(relationship.id) ?? relationship.id,
    orgId: ensureUuid(relationship.orgId) ?? normalizedOrganizationId,
    matterId: ensureUuid(relationship.matterId) ?? relationship.matterId,
    subjectEntityId: ensureUuid(relationship.subjectEntityId) ?? relationship.subjectEntityId,
    objectEntityId: ensureUuid(relationship.objectEntityId) ?? relationship.objectEntityId,
    evidenceSpanId: ensureUuid(relationship.evidenceSpanId) ?? null,
  }));

  const extractedEvents = state.extractedEvents.map((event) => ({
    ...event,
    id: ensureUuid(event.id) ?? event.id,
    orgId: ensureUuid(event.orgId) ?? normalizedOrganizationId,
    matterId: ensureUuid(event.matterId) ?? event.matterId,
    documentId: ensureUuid(event.documentId) ?? event.documentId,
    sourceSpanId: ensureUuid(event.sourceSpanId) ?? null,
    chunkId: ensureUuid(event.chunkId) ?? null,
  }));

  const matterTimelineEvents = state.matterTimelineEvents.map((event) => ({
    ...event,
    id: ensureUuid(event.id) ?? event.id,
    orgId: ensureUuid(event.orgId) ?? normalizedOrganizationId,
    matterId: ensureUuid(event.matterId) ?? event.matterId,
    extractedEventId: ensureUuid(event.extractedEventId) ?? null,
  }));

  const evidenceLinks = state.evidenceLinks.map((link) => ({
    ...link,
    id: ensureUuid(link.id) ?? link.id,
    orgId: ensureUuid(link.orgId) ?? normalizedOrganizationId,
    matterId: ensureUuid(link.matterId) ?? link.matterId,
    sourceSpanId: ensureUuid(link.sourceSpanId) ?? null,
    citationId: ensureUuid(link.citationId) ?? null,
    extractedEntityId: ensureUuid(link.extractedEntityId) ?? null,
    extractedEventId: ensureUuid(link.extractedEventId) ?? null,
  }));

  const graphNodes = state.graphNodes.map((node) => ({
    ...node,
    id: ensureUuid(node.id) ?? node.id,
    orgId: ensureUuid(node.orgId) ?? normalizedOrganizationId,
    matterId: ensureUuid(node.matterId) ?? node.matterId,
    sourceEntityId: ensureUuid(node.sourceEntityId) ?? null,
    sourceEventId: ensureUuid(node.sourceEventId) ?? null,
    sourceDocumentId: ensureUuid(node.sourceDocumentId) ?? null,
  }));

  const graphEdges = state.graphEdges.map((edge) => ({
    ...edge,
    id: ensureUuid(edge.id) ?? edge.id,
    orgId: ensureUuid(edge.orgId) ?? normalizedOrganizationId,
    matterId: ensureUuid(edge.matterId) ?? edge.matterId,
    fromNodeId: ensureUuid(edge.fromNodeId) ?? edge.fromNodeId,
    toNodeId: ensureUuid(edge.toNodeId) ?? edge.toNodeId,
    sourceRelationshipId: ensureUuid(edge.sourceRelationshipId) ?? null,
    sourceTimelineEventId: ensureUuid(edge.sourceTimelineEventId) ?? null,
  }));

  return {
    state: {
      organization,
      matters,
      documents,
      documentVersions,
      uploadSessions,
      ingestionJobs,
      ingestionJobSteps,
      documentArtifacts,
      documentPages,
      textBlocks,
      chunks,
      chunkEmbeddings,
      sourceSpans,
      citations,
      retrievalRuns,
      retrievalResults,
      extractedEntities,
      canonicalEntities,
      entityAliases,
      entityRelationships,
      extractedEvents,
      matterTimelineEvents,
      evidenceLinks,
      graphNodes,
      graphEdges,
    },
    changed,
  };
}

