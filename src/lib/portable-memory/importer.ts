import { readFile } from "node:fs/promises";
import {
  createId,
  readPlatformState,
  writePlatformState,
} from "@/lib/platform/store";
import type {
  CanonicalEntityRecord,
  ChunkRecord,
  CitationRecord,
  EvidenceLinkRecord,
  EntityRelationshipRecord,
  ExtractedEntityRecord,
  ExtractedEventRecord,
  MatterRecord,
  MatterTimelineEventRecord,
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

export type PortableMemoryDuplicateKind = "duplicate-entity" | "duplicate-relationship" | "duplicate-timeline-event";
export type PortableMemoryConflictKind = "conflicting-entity-label" | "conflicting-relationship-evidence" | "conflicting-timeline-date" | "conflicting-timeline-evidence";

export type PortableMemoryImportDetectionProvenance = {
  packageId: string;
  sourceMatterReferenceCode: string;
  targetMatterId: string;
  targetMatterReferenceCode: string;
  importedRecordId: string;
  importedRecordType: "canonicalEntity" | "entityRelationship" | "timelineEvent";
  existingRecordId: string;
  existingRecordType: "canonicalEntity" | "entityRelationship" | "timelineEvent";
};

export type PortableMemoryImportDuplicate = {
  kind: PortableMemoryDuplicateKind;
  resolution: "skip-existing";
  message: string;
  provenance: PortableMemoryImportDetectionProvenance;
  importedValue: Record<string, string | null>;
  existingValue: Record<string, string | null>;
};

export type PortableMemoryImportConflict = {
  kind: PortableMemoryConflictKind;
  message: string;
  provenance: PortableMemoryImportDetectionProvenance;
  importedValue: Record<string, string | null>;
  existingValue: Record<string, string | null>;
};

export type PortableMemoryImportDetectionReport = {
  packageId: string;
  sourceMatterReferenceCode: string;
  targetMatterId: string;
  targetMatterReferenceCode: string;
  duplicates: PortableMemoryImportDuplicate[];
  conflicts: PortableMemoryImportConflict[];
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
  detectionReport: PortableMemoryImportDetectionReport;
};

export class PortableMemoryImportConflictError extends Error {
  readonly report: PortableMemoryImportDetectionReport;

  constructor(report: PortableMemoryImportDetectionReport) {
    super(
      `Portable memory import conflicts detected for ${report.targetMatterReferenceCode}: ${report.conflicts.map((conflict) => conflict.kind).join(", ")}`,
    );
    this.name = "PortableMemoryImportConflictError";
    this.report = report;
  }
}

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

  let resetApplied = false;
  if (existingMatter) {
    if (input.resetExistingMatter) {
      removeMatterScope(state, existingMatter.id);
      resetApplied = true;
    }
  }

  const payload = packageData.payload;
  const targetMatterId = existingMatter?.id ?? createId("matter");
  const targetMatter: MatterRecord = existingMatter && !resetApplied
    ? existingMatter
    : {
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

  const detection = existingMatter && !resetApplied
    ? detectPortableMemoryImportConflicts({
        packageData,
        state,
        targetMatter,
      })
    : createEmptyDetectionReport(packageData, targetMatterId, targetMatterReferenceCode);

  if (detection.report.conflicts.length > 0) {
    throw new PortableMemoryImportConflictError(detection.report);
  }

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

  const importedCanonicalEntities = payload.canonicalEntities
    .filter((entity) => !detection.entityIdResolutions.has(entity.id))
    .map((entity) => ({
    ...entity,
    id: requireMappedId(canonicalEntityIdMap, entity.id, "canonicalEntity"),
    orgId: state.organization.id,
    matterId: targetMatterId,
    }));

  const importedRelationships = payload.entityRelationships
    .filter((relationship) => !detection.relationshipIdResolutions.has(relationship.id))
    .map((relationship) => ({
    ...relationship,
    id: requireMappedId(relationshipIdMap, relationship.id, "relationship"),
    orgId: state.organization.id,
    matterId: targetMatterId,
    subjectEntityId: resolveMappedId(
      canonicalEntityIdMap,
      detection.entityIdResolutions,
      relationship.subjectEntityId,
      "relationship.subjectEntityId",
    ),
    objectEntityId: resolveMappedId(
      canonicalEntityIdMap,
      detection.entityIdResolutions,
      relationship.objectEntityId,
      "relationship.objectEntityId",
    ),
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

  const importedTimelineEvents = payload.timelineEvents
    .filter((event) => !detection.timelineEventIdResolutions.has(event.id))
    .map((event) => ({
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
    sourceEntityId: node.sourceEntityId
      ? resolveMappedId(canonicalEntityIdMap, detection.entityIdResolutions, node.sourceEntityId, "graphNode.sourceEntityId")
      : null,
    sourceEventId: node.sourceEventId
      ? resolveMappedId(timelineEventIdMap, detection.timelineEventIdResolutions, node.sourceEventId, "graphNode.sourceEventId")
      : null,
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
      ? resolveMappedId(
          relationshipIdMap,
          detection.relationshipIdResolutions,
          edge.sourceRelationshipId,
          "graphEdge.sourceRelationshipId",
        )
      : null,
    sourceTimelineEventId: edge.sourceTimelineEventId
      ? resolveMappedId(
          timelineEventIdMap,
          detection.timelineEventIdResolutions,
          edge.sourceTimelineEventId,
          "graphEdge.sourceTimelineEventId",
        )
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

  if (!existingMatter || resetApplied) {
    state.matters = [targetMatter, ...state.matters.filter((candidate) => candidate.id !== targetMatterId)];
  }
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
    detectionReport: detection.report,
  };
}

type DetectionResolution = {
  report: PortableMemoryImportDetectionReport;
  entityIdResolutions: Map<string, string>;
  relationshipIdResolutions: Map<string, string>;
  timelineEventIdResolutions: Map<string, string>;
};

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

function createEmptyDetectionReport(
  packageData: PortableMemoryPackage,
  targetMatterId: string,
  targetMatterReferenceCode: string,
): DetectionResolution {
  return {
    report: {
      packageId: packageData.manifest.packageId,
      sourceMatterReferenceCode: packageData.manifest.sourceMatterReferenceCode,
      targetMatterId,
      targetMatterReferenceCode,
      duplicates: [],
      conflicts: [],
    },
    entityIdResolutions: new Map(),
    relationshipIdResolutions: new Map(),
    timelineEventIdResolutions: new Map(),
  };
}

function detectPortableMemoryImportConflicts(input: {
  packageData: PortableMemoryPackage;
  state: PlatformState;
  targetMatter: MatterRecord;
}): DetectionResolution {
  const { packageData, state, targetMatter } = input;
  const report = createEmptyDetectionReport(
    packageData,
    targetMatter.id,
    targetMatter.referenceCode,
  );
  const existingEntities = state.canonicalEntities.filter((entity) => entity.matterId === targetMatter.id);
  const existingRelationships = state.entityRelationships.filter((relationship) => relationship.matterId === targetMatter.id);
  const existingTimelineEvents = state.matterTimelineEvents.filter((event) => event.matterId === targetMatter.id);
  const existingCitations = state.citations.filter((citation) => citation.matterId === targetMatter.id);
  const existingEvidenceLinks = state.evidenceLinks.filter((link) => link.matterId === targetMatter.id);

  const existingEntityById = new Map(existingEntities.map((entity) => [entity.id, entity]));
  const importedEntityById = new Map(packageData.payload.canonicalEntities.map((entity) => [entity.id, entity]));
  const importedCitationsById = new Map(packageData.payload.citations.map((citation) => [citation.id, citation]));

  const entityIdResolutions = new Map<string, string>();
  const relationshipIdResolutions = new Map<string, string>();
  const timelineEventIdResolutions = new Map<string, string>();

  for (const importedEntity of packageData.payload.canonicalEntities) {
    const candidates = existingEntities.filter(
      (existingEntity) => existingEntity.entityType === importedEntity.entityType && existingEntity.normalizedLabel === importedEntity.normalizedLabel,
    );

    if (candidates.length === 0) {
      continue;
    }

    const exactMatch = candidates.find((candidate) => candidate.preferredLabel === importedEntity.preferredLabel) ?? null;
    if (exactMatch) {
      entityIdResolutions.set(importedEntity.id, exactMatch.id);
      report.report.duplicates.push({
        kind: "duplicate-entity",
        resolution: "skip-existing",
        message: `Exact entity duplicate detected for ${importedEntity.preferredLabel}.`,
        provenance: buildDetectionProvenance(packageData, targetMatter, importedEntity.id, "canonicalEntity", exactMatch.id, "canonicalEntity"),
        importedValue: {
          entityType: importedEntity.entityType,
          normalizedLabel: importedEntity.normalizedLabel,
          preferredLabel: importedEntity.preferredLabel,
        },
        existingValue: {
          entityType: exactMatch.entityType,
          normalizedLabel: exactMatch.normalizedLabel,
          preferredLabel: exactMatch.preferredLabel,
        },
      });
      continue;
    }

    const conflicting = candidates[0];
    report.report.conflicts.push({
      kind: "conflicting-entity-label",
      message: `Entity label conflict detected for normalized label ${importedEntity.normalizedLabel}.`,
      provenance: buildDetectionProvenance(packageData, targetMatter, importedEntity.id, "canonicalEntity", conflicting.id, "canonicalEntity"),
      importedValue: {
        entityType: importedEntity.entityType,
        normalizedLabel: importedEntity.normalizedLabel,
        preferredLabel: importedEntity.preferredLabel,
      },
      existingValue: {
        entityType: conflicting.entityType,
        normalizedLabel: conflicting.normalizedLabel,
        preferredLabel: conflicting.preferredLabel,
      },
    });
  }

  for (const importedRelationship of packageData.payload.entityRelationships) {
    const importedSubject = importedEntityById.get(importedRelationship.subjectEntityId);
    const importedObject = importedEntityById.get(importedRelationship.objectEntityId);
    if (!importedSubject || !importedObject) {
      continue;
    }

    const importedEvidence = normalizeEvidenceRefs(getImportedSourceSpanEvidenceRefs(importedRelationship.evidenceSpanId, packageData.payload.citations));
    const candidates = existingRelationships.filter((existingRelationship) => {
      const existingSubject = existingEntityById.get(existingRelationship.subjectEntityId);
      const existingObject = existingEntityById.get(existingRelationship.objectEntityId);
      return Boolean(
        existingSubject
          && existingObject
          && existingRelationship.relationshipType === importedRelationship.relationshipType
          && existingSubject.normalizedLabel === importedSubject.normalizedLabel
          && existingObject.normalizedLabel === importedObject.normalizedLabel,
      );
    });

    if (candidates.length === 0) {
      continue;
    }

    const exactMatch = candidates.find((candidate) => {
      const existingEvidence = normalizeEvidenceRefs(getExistingSourceSpanEvidenceRefs(candidate.evidenceSpanId, existingCitations));
      return arraysEqual(importedEvidence, existingEvidence);
    }) ?? null;

    if (exactMatch) {
      relationshipIdResolutions.set(importedRelationship.id, exactMatch.id);
      report.report.duplicates.push({
        kind: "duplicate-relationship",
        resolution: "skip-existing",
        message: `Exact relationship duplicate detected for ${importedRelationship.relationshipType}.`,
        provenance: buildDetectionProvenance(packageData, targetMatter, importedRelationship.id, "entityRelationship", exactMatch.id, "entityRelationship"),
        importedValue: {
          relationshipType: importedRelationship.relationshipType,
          subjectLabel: importedSubject.preferredLabel,
          objectLabel: importedObject.preferredLabel,
          evidenceRefs: importedEvidence.join(" | ") || null,
        },
        existingValue: buildExistingRelationshipValue(exactMatch, existingEntityById, existingCitations),
      });
      continue;
    }

    const conflicting = candidates[0];
    report.report.conflicts.push({
      kind: "conflicting-relationship-evidence",
      message: `Relationship evidence conflict detected for ${importedRelationship.relationshipType}.`,
      provenance: buildDetectionProvenance(packageData, targetMatter, importedRelationship.id, "entityRelationship", conflicting.id, "entityRelationship"),
      importedValue: {
        relationshipType: importedRelationship.relationshipType,
        subjectLabel: importedSubject.preferredLabel,
        objectLabel: importedObject.preferredLabel,
        evidenceRefs: importedEvidence.join(" | ") || null,
      },
      existingValue: buildExistingRelationshipValue(conflicting, existingEntityById, existingCitations),
    });
  }

  for (const importedTimelineEvent of packageData.payload.timelineEvents) {
    const importedEvidence = normalizeEvidenceRefs(
      getImportedTimelineEvidenceRefs(importedTimelineEvent.id, packageData.payload.evidenceLinks, importedCitationsById),
    );
    const importedTitle = normalizeTitle(importedTimelineEvent.title);
    const candidates = existingTimelineEvents.filter((event) => normalizeTitle(event.title) === importedTitle);

    if (candidates.length === 0) {
      continue;
    }

    const exactMatch = candidates.find((candidate) => {
      const existingEvidence = normalizeEvidenceRefs(getExistingTimelineEvidenceRefs(candidate.id, existingEvidenceLinks, existingCitations));
      return candidate.eventDate === importedTimelineEvent.eventDate && arraysEqual(importedEvidence, existingEvidence);
    }) ?? null;

    if (exactMatch) {
      timelineEventIdResolutions.set(importedTimelineEvent.id, exactMatch.id);
      report.report.duplicates.push({
        kind: "duplicate-timeline-event",
        resolution: "skip-existing",
        message: `Exact timeline event duplicate detected for ${importedTimelineEvent.title}.`,
        provenance: buildDetectionProvenance(packageData, targetMatter, importedTimelineEvent.id, "timelineEvent", exactMatch.id, "timelineEvent"),
        importedValue: {
          title: importedTimelineEvent.title,
          eventDate: importedTimelineEvent.eventDate,
          evidenceRefs: importedEvidence.join(" | ") || null,
        },
        existingValue: buildExistingTimelineValue(exactMatch, existingEvidenceLinks, existingCitations),
      });
      continue;
    }

    const conflictingDate = candidates.find((candidate) => candidate.eventDate !== importedTimelineEvent.eventDate) ?? null;
    if (conflictingDate) {
      report.report.conflicts.push({
        kind: "conflicting-timeline-date",
        message: `Timeline date conflict detected for ${importedTimelineEvent.title}.`,
        provenance: buildDetectionProvenance(packageData, targetMatter, importedTimelineEvent.id, "timelineEvent", conflictingDate.id, "timelineEvent"),
        importedValue: {
          title: importedTimelineEvent.title,
          eventDate: importedTimelineEvent.eventDate,
          evidenceRefs: importedEvidence.join(" | ") || null,
        },
        existingValue: buildExistingTimelineValue(conflictingDate, existingEvidenceLinks, existingCitations),
      });
      continue;
    }

    const conflictingEvidence = candidates[0];
    report.report.conflicts.push({
      kind: "conflicting-timeline-evidence",
      message: `Timeline evidence conflict detected for ${importedTimelineEvent.title}.`,
      provenance: buildDetectionProvenance(packageData, targetMatter, importedTimelineEvent.id, "timelineEvent", conflictingEvidence.id, "timelineEvent"),
      importedValue: {
        title: importedTimelineEvent.title,
        eventDate: importedTimelineEvent.eventDate,
        evidenceRefs: importedEvidence.join(" | ") || null,
      },
      existingValue: buildExistingTimelineValue(conflictingEvidence, existingEvidenceLinks, existingCitations),
    });
  }

  return {
    report: report.report,
    entityIdResolutions,
    relationshipIdResolutions,
    timelineEventIdResolutions,
  };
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

function resolveMappedId(
  createdIdMap: Map<string, string>,
  resolvedIdMap: Map<string, string>,
  originalId: string,
  label: string,
): string {
  return resolvedIdMap.get(originalId) ?? requireMappedId(createdIdMap, originalId, label);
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

function buildDetectionProvenance(
  packageData: PortableMemoryPackage,
  targetMatter: MatterRecord,
  importedRecordId: string,
  importedRecordType: PortableMemoryImportDetectionProvenance["importedRecordType"],
  existingRecordId: string,
  existingRecordType: PortableMemoryImportDetectionProvenance["existingRecordType"],
): PortableMemoryImportDetectionProvenance {
  return {
    packageId: packageData.manifest.packageId,
    sourceMatterReferenceCode: packageData.manifest.sourceMatterReferenceCode,
    targetMatterId: targetMatter.id,
    targetMatterReferenceCode: targetMatter.referenceCode,
    importedRecordId,
    importedRecordType,
    existingRecordId,
    existingRecordType,
  };
}

function getImportedSourceSpanEvidenceRefs(sourceSpanId: string | null, citations: CitationRecord[]): string[] {
  if (!sourceSpanId) {
    return [];
  }

  return citations.filter((citation) => citation.sourceSpanId === sourceSpanId).map((citation) => citation.citationLabel);
}

function getExistingSourceSpanEvidenceRefs(sourceSpanId: string | null, citations: CitationRecord[]): string[] {
  if (!sourceSpanId) {
    return [];
  }

  return citations.filter((citation) => citation.sourceSpanId === sourceSpanId).map((citation) => citation.citationLabel);
}

function getImportedTimelineEvidenceRefs(
  timelineEventId: string,
  evidenceLinks: EvidenceLinkRecord[],
  citationsById: Map<string, CitationRecord>,
): string[] {
  return evidenceLinks
    .filter((link) => link.metadata.timelineEventId === timelineEventId)
    .map((link) => (link.citationId ? citationsById.get(link.citationId)?.citationLabel ?? null : null))
    .filter((label): label is string => Boolean(label));
}

function getExistingTimelineEvidenceRefs(
  timelineEventId: string,
  evidenceLinks: EvidenceLinkRecord[],
  citations: CitationRecord[],
): string[] {
  const citationsById = new Map(citations.map((citation) => [citation.id, citation]));
  return evidenceLinks
    .filter((link) => link.metadata.timelineEventId === timelineEventId)
    .map((link) => (link.citationId ? citationsById.get(link.citationId)?.citationLabel ?? null : null))
    .filter((label): label is string => Boolean(label));
}

function normalizeEvidenceRefs(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter((value) => value.length > 0))].sort();
}

function arraysEqual(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function normalizeTitle(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function buildExistingRelationshipValue(
  relationship: EntityRelationshipRecord,
  existingEntityById: Map<string, CanonicalEntityRecord>,
  citations: CitationRecord[],
): Record<string, string | null> {
  return {
    relationshipType: relationship.relationshipType,
    subjectLabel: existingEntityById.get(relationship.subjectEntityId)?.preferredLabel ?? null,
    objectLabel: existingEntityById.get(relationship.objectEntityId)?.preferredLabel ?? null,
    evidenceRefs: normalizeEvidenceRefs(getExistingSourceSpanEvidenceRefs(relationship.evidenceSpanId, citations)).join(" | ") || null,
  };
}

function buildExistingTimelineValue(
  event: MatterTimelineEventRecord,
  evidenceLinks: EvidenceLinkRecord[],
  citations: CitationRecord[],
): Record<string, string | null> {
  return {
    title: event.title,
    eventDate: event.eventDate,
    evidenceRefs: normalizeEvidenceRefs(getExistingTimelineEvidenceRefs(event.id, evidenceLinks, citations)).join(" | ") || null,
  };
}