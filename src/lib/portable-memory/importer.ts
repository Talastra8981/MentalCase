import { readFile } from "node:fs/promises";
import {
  createId,
  readPlatformState,
  writePlatformState,
} from "@/lib/platform/store";
import type {
  ChunkRecord,
  ExtractedEntityRecord,
  ExtractedEventRecord,
  MatterRecord,
  PlatformState,
  SourceSpanRecord,
} from "@/lib/platform/types";
import {
  validatePortableMemoryPackage,
  type PortableMemoryPackage,
} from "@/lib/portable-memory/schema";

const supportedEntityTypes = new Set([
  "person",
  "organization",
  "location",
  "court",
  "date",
  "agreement",
  "email",
  "monetary_amount",
]);

export type ImportPortableMemoryPackageInput = {
  packageFilePath?: string;
  packageData?: unknown;
  targetMatterReferenceCode?: string;
  targetMatterName?: string;
  resetExistingMatter?: boolean;
  importedBy?: string;
  importerVersion?: string;
};

export type ImportPortableMemoryPackageResult = {
  packageId: string;
  targetMatterId: string;
  targetMatterReferenceCode: string;
  targetMatterName: string;
  resetApplied: boolean;
  importedCounts: PortableMemoryPackage["manifest"]["snapshotMetrics"];
  placeholderCounts: {
    sourceSpanCount: number;
    extractedEntityCount: number;
    extractedEventCount: number;
  };
};

export async function importPortableMemoryPackage(
  input: ImportPortableMemoryPackageInput,
): Promise<ImportPortableMemoryPackageResult> {
  const loadedPackage = await loadPortableMemoryPackage(input);
  const validation = validatePortableMemoryPackage(loadedPackage);
  if (!validation.valid) {
    throw new Error(`Portable memory package validation failed: ${validation.errors.join(" ")}`);
  }

  const packageData = loadedPackage as PortableMemoryPackage;
  assertSyntheticDemoPackage(packageData);

  const targetMatterReferenceCode = (input.targetMatterReferenceCode ?? `${packageData.payload.matter.referenceCode}-IMPORTED`)
    .trim()
    .toUpperCase();
  const targetMatterName = (input.targetMatterName ?? `${packageData.payload.matter.name} Imported`).trim();

  if (!targetMatterReferenceCode || !targetMatterName) {
    throw new Error("A synthetic target matter reference code and name are required for import.");
  }

  if (!isSyntheticDemoMatter(targetMatterReferenceCode, targetMatterName)) {
    throw new Error("Portable memory importer slice 3 only allows synthetic/demo target matters.");
  }

  const state = await readPlatformState();
  const existingMatter = state.matters.find((candidate) => candidate.referenceCode === targetMatterReferenceCode);

  if (existingMatter && !input.resetExistingMatter) {
    throw new Error(
      `Target matter ${targetMatterReferenceCode} already exists. Re-run with resetExistingMatter=true for reset/recreate test mode.`,
    );
  }

  let resetApplied = false;
  if (existingMatter) {
    removeMatterScope(state, existingMatter.id);
    resetApplied = true;
  }

  const payload = packageData.payload;
  const targetMatterId = existingMatter?.id ?? createId("matter");
  const targetMatter: MatterRecord = {
    ...payload.matter,
    id: targetMatterId,
    orgId: state.organization.id,
    referenceCode: targetMatterReferenceCode,
    name: targetMatterName,
  };

  const documentIdMap = createIdMap(payload.documents.map((document) => document.id));
  const chunkIdMap = createIdMap(payload.chunks.map((chunk) => chunk.id));
  const citationIdMap = createIdMap(payload.citations.map((citation) => citation.id));
  const canonicalEntityIdMap = createIdMap(payload.canonicalEntities.map((entity) => entity.id));
  const relationshipIdMap = createIdMap(payload.entityRelationships.map((relationship) => relationship.id));
  const timelineEventIdMap = createIdMap(payload.timelineEvents.map((event) => event.id));
  const graphNodeIdMap = createIdMap(payload.graphNodes.map((node) => node.id));
  const graphEdgeIdMap = createIdMap(payload.graphEdges.map((edge) => edge.id));
  const evidenceLinkIdMap = createIdMap(payload.evidenceLinks.map((link) => link.id));

  const citationsById = new Map(payload.citations.map((citation) => [citation.id, citation]));
  const documentsById = new Map(payload.documents.map((document) => [document.id, document]));
  const chunksById = new Map(payload.chunks.map((chunk) => [chunk.id, chunk]));
  const timelineEventsById = new Map(payload.timelineEvents.map((event) => [event.id, event]));

  const sourceSpanIds = collectUniqueIds([
    ...payload.citations.map((citation) => citation.sourceSpanId),
    ...payload.entityRelationships.map((relationship) => relationship.evidenceSpanId),
    ...payload.evidenceLinks.map((link) => link.sourceSpanId),
  ]);
  const extractedEntityIds = collectUniqueIds(payload.evidenceLinks.map((link) => link.extractedEntityId));
  const extractedEventIds = collectUniqueIds([
    ...payload.timelineEvents.map((event) => event.extractedEventId),
    ...payload.evidenceLinks.map((link) => link.extractedEventId),
  ]);

  const sourceSpanIdMap = createIdMap(sourceSpanIds);
  const extractedEntityIdMap = createIdMap(extractedEntityIds);
  const extractedEventIdMap = createIdMap(extractedEventIds);

  const importedDocuments = payload.documents.map((document) => ({
    ...document,
    id: requireMappedId(documentIdMap, document.id, "document"),
    orgId: state.organization.id,
    matterId: targetMatterId,
  }));

  const importedChunks = payload.chunks.map((chunk) => ({
    ...chunk,
    id: requireMappedId(chunkIdMap, chunk.id, "chunk"),
    orgId: state.organization.id,
    matterId: targetMatterId,
    documentId: requireMappedId(documentIdMap, chunk.documentId, "chunk.documentId"),
    sourceArtifactId: null,
    textBlockIds: [],
  }));

  const importedSourceSpans = sourceSpanIds.map((sourceSpanId, index) => {
    const relatedCitation = payload.citations.find((citation) => citation.sourceSpanId === sourceSpanId)
      ?? payload.evidenceLinks
        .map((link) => (link.sourceSpanId === sourceSpanId && link.citationId ? citationsById.get(link.citationId) ?? null : null))
        .find((citation): citation is NonNullable<typeof citation> => Boolean(citation))
      ?? null;
    const relatedChunk = relatedCitation?.chunkId ? chunksById.get(relatedCitation.chunkId) ?? null : null;
    const originalDocumentId = relatedCitation?.documentId ?? payload.documents[0]?.id;

    if (!originalDocumentId) {
      throw new Error("Portable memory package did not contain any documents to anchor imported source spans.");
    }

    const quotedText = relatedChunk?.textContent ?? relatedCitation?.citationLabel ?? `Imported source span ${index + 1}`;
    return {
      id: requireMappedId(sourceSpanIdMap, sourceSpanId, "sourceSpan"),
      orgId: state.organization.id,
      matterId: targetMatterId,
      documentId: requireMappedId(documentIdMap, originalDocumentId, "sourceSpan.documentId"),
      pageId: null,
      textBlockId: null,
      chunkId: relatedChunk ? requireMappedId(chunkIdMap, relatedChunk.id, "sourceSpan.chunkId") : null,
      label: relatedCitation?.citationLabel ?? `Imported source span ${index + 1}`,
      quotedText,
      charStart: 0,
      charEnd: quotedText.length,
      createdAt: relatedCitation?.createdAt ?? packageData.manifest.exportTimestamp,
    } satisfies SourceSpanRecord;
  });

  const importedCitations = payload.citations.map((citation) => ({
    ...citation,
    id: requireMappedId(citationIdMap, citation.id, "citation"),
    orgId: state.organization.id,
    matterId: targetMatterId,
    documentId: requireMappedId(documentIdMap, citation.documentId, "citation.documentId"),
    chunkId: citation.chunkId ? requireMappedId(chunkIdMap, citation.chunkId, "citation.chunkId") : null,
    sourceSpanId: requireMappedId(sourceSpanIdMap, citation.sourceSpanId, "citation.sourceSpanId"),
  }));

  const importedExtractedEntities = extractedEntityIds.map((extractedEntityId, index) => {
    const relatedEvidenceLink = payload.evidenceLinks.find((link) => link.extractedEntityId === extractedEntityId) ?? null;
    const relatedCitation = relatedEvidenceLink?.citationId ? citationsById.get(relatedEvidenceLink.citationId) ?? null : null;
    const originalDocumentId = relatedCitation?.documentId ?? payload.documents[0]?.id;
    if (!originalDocumentId) {
      throw new Error("Portable memory package did not contain any documents to anchor imported extracted entities.");
    }

    const entityType = normalizeEntityType(relatedEvidenceLink?.metadata.entityType);
    const label = `Imported ${entityType} evidence ${index + 1}`;
    return {
      id: requireMappedId(extractedEntityIdMap, extractedEntityId, "extractedEntity"),
      orgId: state.organization.id,
      matterId: targetMatterId,
      documentId: requireMappedId(documentIdMap, originalDocumentId, "extractedEntity.documentId"),
      sourceSpanId: relatedEvidenceLink?.sourceSpanId
        ? requireMappedId(sourceSpanIdMap, relatedEvidenceLink.sourceSpanId, "extractedEntity.sourceSpanId")
        : null,
      chunkId: relatedCitation?.chunkId ? requireMappedId(chunkIdMap, relatedCitation.chunkId, "extractedEntity.chunkId") : null,
      entityType,
      label,
      normalizedLabel: label.toLowerCase(),
      confidence: relatedEvidenceLink?.confidence ?? 0.5,
      metadata: {
        importedBy: input.importedBy ?? "portable-memory-importer",
        importerVersion: input.importerVersion ?? "phase2a-importer-slice-3",
        originalExtractedEntityId: extractedEntityId,
        placeholder: "true",
      },
      createdAt: relatedEvidenceLink?.createdAt ?? packageData.manifest.exportTimestamp,
    } satisfies ExtractedEntityRecord;
  });

  const importedCanonicalEntities = payload.canonicalEntities.map((entity) => ({
    ...entity,
    id: requireMappedId(canonicalEntityIdMap, entity.id, "canonicalEntity"),
    orgId: state.organization.id,
    matterId: targetMatterId,
  }));

  const importedRelationships = payload.entityRelationships.map((relationship) => ({
    ...relationship,
    id: requireMappedId(relationshipIdMap, relationship.id, "relationship"),
    orgId: state.organization.id,
    matterId: targetMatterId,
    subjectEntityId: requireMappedId(canonicalEntityIdMap, relationship.subjectEntityId, "relationship.subjectEntityId"),
    objectEntityId: requireMappedId(canonicalEntityIdMap, relationship.objectEntityId, "relationship.objectEntityId"),
    evidenceSpanId: relationship.evidenceSpanId
      ? requireMappedId(sourceSpanIdMap, relationship.evidenceSpanId, "relationship.evidenceSpanId")
      : null,
  }));

  const importedExtractedEvents = extractedEventIds.map((extractedEventId, index) => {
    const relatedTimelineEvent = payload.timelineEvents.find((event) => event.extractedEventId === extractedEventId)
      ?? payload.evidenceLinks
        .map((link) => {
          const timelineEventId = link.metadata.timelineEventId;
          if (link.extractedEventId !== extractedEventId || typeof timelineEventId !== "string") {
            return null;
          }
          return timelineEventsById.get(timelineEventId) ?? null;
        })
        .find((event): event is NonNullable<typeof event> => Boolean(event))
      ?? null;
    const relatedEvidenceLink = payload.evidenceLinks.find((link) => link.extractedEventId === extractedEventId) ?? null;
    const relatedCitation = relatedEvidenceLink?.citationId ? citationsById.get(relatedEvidenceLink.citationId) ?? null : null;
    const originalDocumentId = relatedCitation?.documentId ?? payload.documents[0]?.id;

    if (!originalDocumentId) {
      throw new Error("Portable memory package did not contain any documents to anchor imported extracted events.");
    }

    return {
      id: requireMappedId(extractedEventIdMap, extractedEventId, "extractedEvent"),
      orgId: state.organization.id,
      matterId: targetMatterId,
      documentId: requireMappedId(documentIdMap, originalDocumentId, "extractedEvent.documentId"),
      sourceSpanId: relatedEvidenceLink?.sourceSpanId
        ? requireMappedId(sourceSpanIdMap, relatedEvidenceLink.sourceSpanId, "extractedEvent.sourceSpanId")
        : null,
      chunkId: relatedCitation?.chunkId ? requireMappedId(chunkIdMap, relatedCitation.chunkId, "extractedEvent.chunkId") : null,
      eventType: normalizeEventType(relatedEvidenceLink?.metadata.eventType),
      label: relatedTimelineEvent?.title ?? `Imported event ${index + 1}`,
      eventDate: relatedTimelineEvent?.eventDate ?? null,
      eventTimestamp: relatedTimelineEvent?.eventTimestamp ?? null,
      confidence: relatedTimelineEvent?.confidence ?? relatedEvidenceLink?.confidence ?? 0.5,
      metadata: {
        importedBy: input.importedBy ?? "portable-memory-importer",
        importerVersion: input.importerVersion ?? "phase2a-importer-slice-3",
        originalExtractedEventId: extractedEventId,
        placeholder: "true",
      },
      createdAt: relatedTimelineEvent?.createdAt ?? relatedEvidenceLink?.createdAt ?? packageData.manifest.exportTimestamp,
    } satisfies ExtractedEventRecord;
  });

  const importedTimelineEvents = payload.timelineEvents.map((event) => ({
    ...event,
    id: requireMappedId(timelineEventIdMap, event.id, "timelineEvent"),
    orgId: state.organization.id,
    matterId: targetMatterId,
    extractedEventId: event.extractedEventId
      ? requireMappedId(extractedEventIdMap, event.extractedEventId, "timelineEvent.extractedEventId")
      : null,
  }));

  const importedGraphNodes = payload.graphNodes.map((node) => ({
    ...node,
    id: requireMappedId(graphNodeIdMap, node.id, "graphNode"),
    orgId: state.organization.id,
    matterId: targetMatterId,
    sourceEntityId: node.sourceEntityId ? requireMappedId(canonicalEntityIdMap, node.sourceEntityId, "graphNode.sourceEntityId") : null,
    sourceEventId: node.sourceEventId ? requireMappedId(timelineEventIdMap, node.sourceEventId, "graphNode.sourceEventId") : null,
    sourceDocumentId: node.sourceDocumentId ? requireMappedId(documentIdMap, node.sourceDocumentId, "graphNode.sourceDocumentId") : null,
  }));

  const importedGraphEdges = payload.graphEdges.map((edge) => ({
    ...edge,
    id: requireMappedId(graphEdgeIdMap, edge.id, "graphEdge"),
    orgId: state.organization.id,
    matterId: targetMatterId,
    fromNodeId: requireMappedId(graphNodeIdMap, edge.fromNodeId, "graphEdge.fromNodeId"),
    toNodeId: requireMappedId(graphNodeIdMap, edge.toNodeId, "graphEdge.toNodeId"),
    sourceRelationshipId: edge.sourceRelationshipId
      ? requireMappedId(relationshipIdMap, edge.sourceRelationshipId, "graphEdge.sourceRelationshipId")
      : null,
    sourceTimelineEventId: edge.sourceTimelineEventId
      ? requireMappedId(timelineEventIdMap, edge.sourceTimelineEventId, "graphEdge.sourceTimelineEventId")
      : null,
  }));

  const importedEvidenceLinks = payload.evidenceLinks.map((link) => ({
    ...link,
    id: requireMappedId(evidenceLinkIdMap, link.id, "evidenceLink"),
    orgId: state.organization.id,
    matterId: targetMatterId,
    sourceSpanId: link.sourceSpanId ? requireMappedId(sourceSpanIdMap, link.sourceSpanId, "evidenceLink.sourceSpanId") : null,
    citationId: link.citationId ? requireMappedId(citationIdMap, link.citationId, "evidenceLink.citationId") : null,
    extractedEntityId: link.extractedEntityId
      ? requireMappedId(extractedEntityIdMap, link.extractedEntityId, "evidenceLink.extractedEntityId")
      : null,
    extractedEventId: link.extractedEventId
      ? requireMappedId(extractedEventIdMap, link.extractedEventId, "evidenceLink.extractedEventId")
      : null,
    metadata: remapEvidenceLinkMetadata(link.metadata, timelineEventIdMap),
  }));

  state.matters = [targetMatter, ...state.matters.filter((candidate) => candidate.id !== targetMatterId)];
  state.documents = [...state.documents, ...importedDocuments];
  state.sourceSpans = [...state.sourceSpans, ...importedSourceSpans];
  state.chunks = [...state.chunks, ...importedChunks];
  state.citations = [...state.citations, ...importedCitations];
  state.extractedEntities = [...state.extractedEntities, ...importedExtractedEntities];
  state.canonicalEntities = [...state.canonicalEntities, ...importedCanonicalEntities];
  state.entityRelationships = [...state.entityRelationships, ...importedRelationships];
  state.extractedEvents = [...state.extractedEvents, ...importedExtractedEvents];
  state.matterTimelineEvents = [...state.matterTimelineEvents, ...importedTimelineEvents];
  state.evidenceLinks = [...state.evidenceLinks, ...importedEvidenceLinks];
  state.graphNodes = [...state.graphNodes, ...importedGraphNodes];
  state.graphEdges = [...state.graphEdges, ...importedGraphEdges];

  await writePlatformState(state);

  return {
    packageId: packageData.manifest.packageId,
    targetMatterId,
    targetMatterReferenceCode,
    targetMatterName,
    resetApplied,
    importedCounts: packageData.manifest.snapshotMetrics,
    placeholderCounts: {
      sourceSpanCount: importedSourceSpans.length,
      extractedEntityCount: importedExtractedEntities.length,
      extractedEventCount: importedExtractedEvents.length,
    },
  };
}

async function loadPortableMemoryPackage(input: ImportPortableMemoryPackageInput): Promise<unknown> {
  if (typeof input.packageData !== "undefined") {
    return input.packageData;
  }

  if (input.packageFilePath) {
    return JSON.parse(await readFile(input.packageFilePath, "utf8")) as unknown;
  }

  throw new Error("Portable memory import requires packageData or packageFilePath.");
}

function assertSyntheticDemoPackage(packageData: PortableMemoryPackage): void {
  if (packageData.manifest.dataClassification !== "synthetic-demo" || !packageData.provenance.syntheticDataOnly) {
    throw new Error("Portable memory importer slice 3 only allows synthetic/demo packages.");
  }

  if (!isSyntheticDemoMatter(packageData.manifest.sourceMatterReferenceCode, packageData.manifest.sourceMatterName)) {
    throw new Error("Portable memory importer slice 3 only allows synthetic/demo matter packages.");
  }
}

function removeMatterScope(state: PlatformState, matterId: string): void {
  const documentIds = new Set(state.documents.filter((document) => document.matterId === matterId).map((document) => document.id));
  const ingestionJobIds = new Set(state.ingestionJobs.filter((job) => job.matterId === matterId).map((job) => job.id));
  const retrievalRunIds = new Set(state.retrievalRuns.filter((run) => run.matterId === matterId).map((run) => run.id));
  const sourceSpanIds = new Set(state.sourceSpans.filter((span) => span.matterId === matterId).map((span) => span.id));
  const extractedEntityIds = new Set(state.extractedEntities.filter((entity) => entity.matterId === matterId).map((entity) => entity.id));
  const canonicalEntityIds = new Set(state.canonicalEntities.filter((entity) => entity.matterId === matterId).map((entity) => entity.id));
  const extractedEventIds = new Set(state.extractedEvents.filter((event) => event.matterId === matterId).map((event) => event.id));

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
    (candidate) => !canonicalEntityIds.has(candidate.canonicalEntityId)
      && !(candidate.extractedEntityId && extractedEntityIds.has(candidate.extractedEntityId)),
  );
  state.entityRelationships = state.entityRelationships.filter((candidate) => candidate.matterId !== matterId);
  state.extractedEvents = state.extractedEvents.filter((candidate) => candidate.matterId !== matterId);
  state.matterTimelineEvents = state.matterTimelineEvents.filter((candidate) => candidate.matterId !== matterId);
  state.evidenceLinks = state.evidenceLinks.filter(
    (candidate) => candidate.matterId !== matterId
      && !(candidate.sourceSpanId && sourceSpanIds.has(candidate.sourceSpanId))
      && !(candidate.extractedEntityId && extractedEntityIds.has(candidate.extractedEntityId))
      && !(candidate.extractedEventId && extractedEventIds.has(candidate.extractedEventId)),
  );
  state.graphNodes = state.graphNodes.filter((candidate) => candidate.matterId !== matterId);
  state.graphEdges = state.graphEdges.filter((candidate) => candidate.matterId !== matterId);
}

function createIdMap(ids: string[]): Map<string, string> {
  return new Map(ids.map((id) => [id, createId("portable-memory")]));
}

function requireMappedId(idMap: Map<string, string>, originalId: string, label: string): string {
  const mappedId = idMap.get(originalId);
  if (!mappedId) {
    throw new Error(`Portable memory import could not resolve ${label} mapping for ${originalId}.`);
  }

  return mappedId;
}

function collectUniqueIds(values: Array<string | null | undefined>): string[] {
  return [...new Set(values.filter((value): value is string => typeof value === "string" && value.length > 0))];
}

function remapEvidenceLinkMetadata(
  metadata: Record<string, string>,
  timelineEventIdMap: Map<string, string>,
): Record<string, string> {
  const remapped = { ...metadata };
  const timelineEventId = remapped.timelineEventId;
  if (typeof timelineEventId === "string" && timelineEventIdMap.has(timelineEventId)) {
    remapped.timelineEventId = requireMappedId(timelineEventIdMap, timelineEventId, "evidenceLink.metadata.timelineEventId");
  }

  return remapped;
}

function normalizeEntityType(value: string | undefined): ExtractedEntityRecord["entityType"] {
  if (value && supportedEntityTypes.has(value)) {
    return value as ExtractedEntityRecord["entityType"];
  }

  return "agreement";
}

function normalizeEventType(value: string | undefined): string {
  const normalized = value?.trim();
  return normalized && normalized.length > 0 ? normalized : "imported_event";
}

function isSyntheticDemoMatter(referenceCode: string, name: string): boolean {
  const normalizedReferenceCode = referenceCode.toUpperCase();
  const normalizedName = name.toLowerCase();
  return normalizedReferenceCode.startsWith("DEMO-") || normalizedName.includes("demo") || normalizedName.includes("synthetic");
}