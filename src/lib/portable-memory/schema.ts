import type {
  CanonicalEntityRecord,
  ChunkRecord,
  CitationRecord,
  DocumentRecord,
  EvidenceLinkRecord,
  EntityRelationshipRecord,
  GraphEdgeRecord,
  GraphNodeRecord,
  MatterRecord,
  MatterTimelineEventRecord,
  PlatformMode,
} from "@/lib/platform/types";

export const portableMemoryPackageFormatVersion = "1.0.0" as const;
export const portableMemorySchemaVersion = "phase2a-portable-memory-v1" as const;

export type PortableMemoryPackageClass = "full-memory-package" | "derived-memory-package" | "review-package";
export type PortableMemoryAttachmentPolicy = "none" | "references-only" | "embedded";
export type PortableMemoryDataClassification = "synthetic-demo" | "mixed" | "production";

export type PortableMemoryPackageManifest = {
  packageId: string;
  packageFormatVersion: typeof portableMemoryPackageFormatVersion;
  memorySchemaVersion: typeof portableMemorySchemaVersion;
  packageClass: PortableMemoryPackageClass;
  exportTimestamp: string;
  exportedBy: string;
  sourceRuntimeMode: PlatformMode;
  sourceMatterId: string;
  sourceMatterReferenceCode: string;
  sourceMatterName: string;
  sourceOrganizationId: string;
  dataClassification: PortableMemoryDataClassification;
  attachmentPolicy: PortableMemoryAttachmentPolicy;
  snapshotMetrics: {
    documentCount: number;
    chunkCount: number;
    citationCount: number;
    entityCount: number;
    relationshipCount: number;
    timelineEventCount: number;
    graphNodeCount: number;
    graphEdgeCount: number;
    evidenceLinkCount: number;
  };
};

export type PortableMemoryPackageProvenance = {
  exportedAt: string;
  exporterVersion: string;
  sourceTag: string | null;
  sourceCommitSha: string | null;
  reviewStateIncluded: boolean;
  syntheticDataOnly: boolean;
  notes: string[];
};

export type PortableMemoryPackagePayload = {
  matter: MatterRecord;
  documents: DocumentRecord[];
  chunks: ChunkRecord[];
  citations: CitationRecord[];
  canonicalEntities: CanonicalEntityRecord[];
  entityRelationships: EntityRelationshipRecord[];
  timelineEvents: MatterTimelineEventRecord[];
  graphNodes: GraphNodeRecord[];
  graphEdges: GraphEdgeRecord[];
  evidenceLinks: EvidenceLinkRecord[];
};

export type PortableMemoryPackage = {
  manifest: PortableMemoryPackageManifest;
  provenance: PortableMemoryPackageProvenance;
  payload: PortableMemoryPackagePayload;
};

export type PortableMemoryPackageValidationResult = {
  valid: boolean;
  errors: string[];
};

export function validatePortableMemoryPackage(value: unknown): PortableMemoryPackageValidationResult {
  const errors: string[] = [];

  if (!isRecord(value)) {
    return { valid: false, errors: ["Package must be an object."] };
  }

  const manifest = value.manifest;
  const provenance = value.provenance;
  const payload = value.payload;

  if (!isRecord(manifest)) {
    errors.push("manifest must be an object.");
  } else {
    if (manifest.packageFormatVersion !== portableMemoryPackageFormatVersion) {
      errors.push(`packageFormatVersion must be ${portableMemoryPackageFormatVersion}.`);
    }
    if (manifest.memorySchemaVersion !== portableMemorySchemaVersion) {
      errors.push(`memorySchemaVersion must be ${portableMemorySchemaVersion}.`);
    }
    requireNonEmptyString(manifest.packageId, "manifest.packageId", errors);
    requireNonEmptyString(manifest.exportTimestamp, "manifest.exportTimestamp", errors);
    requireNonEmptyString(manifest.exportedBy, "manifest.exportedBy", errors);
    requireNonEmptyString(manifest.sourceMatterId, "manifest.sourceMatterId", errors);
    requireNonEmptyString(manifest.sourceMatterReferenceCode, "manifest.sourceMatterReferenceCode", errors);
    requireNonEmptyString(manifest.sourceMatterName, "manifest.sourceMatterName", errors);
    requireNonEmptyString(manifest.sourceOrganizationId, "manifest.sourceOrganizationId", errors);
    requireOneOf(manifest.packageClass, ["full-memory-package", "derived-memory-package", "review-package"], "manifest.packageClass", errors);
    requireOneOf(manifest.sourceRuntimeMode, ["local-fallback", "supabase-ready"], "manifest.sourceRuntimeMode", errors);
    requireOneOf(manifest.dataClassification, ["synthetic-demo", "mixed", "production"], "manifest.dataClassification", errors);
    requireOneOf(manifest.attachmentPolicy, ["none", "references-only", "embedded"], "manifest.attachmentPolicy", errors);

    if (!isRecord(manifest.snapshotMetrics)) {
      errors.push("manifest.snapshotMetrics must be an object.");
    } else {
      requireNumber(manifest.snapshotMetrics.documentCount, "manifest.snapshotMetrics.documentCount", errors);
      requireNumber(manifest.snapshotMetrics.chunkCount, "manifest.snapshotMetrics.chunkCount", errors);
      requireNumber(manifest.snapshotMetrics.citationCount, "manifest.snapshotMetrics.citationCount", errors);
      requireNumber(manifest.snapshotMetrics.entityCount, "manifest.snapshotMetrics.entityCount", errors);
      requireNumber(manifest.snapshotMetrics.relationshipCount, "manifest.snapshotMetrics.relationshipCount", errors);
      requireNumber(manifest.snapshotMetrics.timelineEventCount, "manifest.snapshotMetrics.timelineEventCount", errors);
      requireNumber(manifest.snapshotMetrics.graphNodeCount, "manifest.snapshotMetrics.graphNodeCount", errors);
      requireNumber(manifest.snapshotMetrics.graphEdgeCount, "manifest.snapshotMetrics.graphEdgeCount", errors);
      requireNumber(manifest.snapshotMetrics.evidenceLinkCount, "manifest.snapshotMetrics.evidenceLinkCount", errors);
    }
  }

  if (!isRecord(provenance)) {
    errors.push("provenance must be an object.");
  } else {
    requireNonEmptyString(provenance.exportedAt, "provenance.exportedAt", errors);
    requireNonEmptyString(provenance.exporterVersion, "provenance.exporterVersion", errors);
    if (!(provenance.sourceTag === null || typeof provenance.sourceTag === "string")) {
      errors.push("provenance.sourceTag must be a string or null.");
    }
    if (!(provenance.sourceCommitSha === null || typeof provenance.sourceCommitSha === "string")) {
      errors.push("provenance.sourceCommitSha must be a string or null.");
    }
    if (typeof provenance.reviewStateIncluded !== "boolean") {
      errors.push("provenance.reviewStateIncluded must be a boolean.");
    }
    if (typeof provenance.syntheticDataOnly !== "boolean") {
      errors.push("provenance.syntheticDataOnly must be a boolean.");
    }
    if (!Array.isArray(provenance.notes) || provenance.notes.some((note) => typeof note !== "string")) {
      errors.push("provenance.notes must be a string array.");
    }
  }

  if (!isRecord(payload)) {
    errors.push("payload must be an object.");
  } else {
    if (!isRecord(payload.matter)) {
      errors.push("payload.matter must be an object.");
    }
    requireArray(payload.documents, "payload.documents", errors);
    requireArray(payload.chunks, "payload.chunks", errors);
    requireArray(payload.citations, "payload.citations", errors);
    requireArray(payload.canonicalEntities, "payload.canonicalEntities", errors);
    requireArray(payload.entityRelationships, "payload.entityRelationships", errors);
    requireArray(payload.timelineEvents, "payload.timelineEvents", errors);
    requireArray(payload.graphNodes, "payload.graphNodes", errors);
    requireArray(payload.graphEdges, "payload.graphEdges", errors);
    requireArray(payload.evidenceLinks, "payload.evidenceLinks", errors);
  }

  if (isRecord(manifest) && isRecord(payload)) {
    compareArrayCount(payload.documents, manifest.snapshotMetrics, "documentCount", "payload.documents", errors);
    compareArrayCount(payload.chunks, manifest.snapshotMetrics, "chunkCount", "payload.chunks", errors);
    compareArrayCount(payload.citations, manifest.snapshotMetrics, "citationCount", "payload.citations", errors);
    compareArrayCount(payload.canonicalEntities, manifest.snapshotMetrics, "entityCount", "payload.canonicalEntities", errors);
    compareArrayCount(payload.entityRelationships, manifest.snapshotMetrics, "relationshipCount", "payload.entityRelationships", errors);
    compareArrayCount(payload.timelineEvents, manifest.snapshotMetrics, "timelineEventCount", "payload.timelineEvents", errors);
    compareArrayCount(payload.graphNodes, manifest.snapshotMetrics, "graphNodeCount", "payload.graphNodes", errors);
    compareArrayCount(payload.graphEdges, manifest.snapshotMetrics, "graphEdgeCount", "payload.graphEdges", errors);
    compareArrayCount(payload.evidenceLinks, manifest.snapshotMetrics, "evidenceLinkCount", "payload.evidenceLinks", errors);
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

function compareArrayCount(
  value: unknown,
  metrics: Record<string, unknown>,
  metricKey: string,
  fieldName: string,
  errors: string[],
): void {
  if (!Array.isArray(value) || typeof metrics[metricKey] !== "number") {
    return;
  }

  if (value.length !== metrics[metricKey]) {
    errors.push(`${fieldName} length must match manifest.snapshotMetrics.${metricKey}.`);
  }
}

function requireArray(value: unknown, fieldName: string, errors: string[]): void {
  if (!Array.isArray(value)) {
    errors.push(`${fieldName} must be an array.`);
  }
}

function requireNumber(value: unknown, fieldName: string, errors: string[]): void {
  if (typeof value !== "number" || Number.isNaN(value)) {
    errors.push(`${fieldName} must be a number.`);
  }
}

function requireNonEmptyString(value: unknown, fieldName: string, errors: string[]): void {
  if (typeof value !== "string" || value.trim().length === 0) {
    errors.push(`${fieldName} must be a non-empty string.`);
  }
}

function requireOneOf(value: unknown, allowed: string[], fieldName: string, errors: string[]): void {
  if (typeof value !== "string" || !allowed.includes(value)) {
    errors.push(`${fieldName} must be one of: ${allowed.join(", ")}.`);
  }
}

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === "object" && value !== null;
}