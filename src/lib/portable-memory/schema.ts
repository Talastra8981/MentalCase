import { createHash } from "node:crypto";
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
export const portableMemoryChecksumAlgorithm = "sha256" as const;
export const portableMemoryCanonicalization = "json-stable-v1" as const;

export type PortableMemoryPackageClass = "full-memory-package" | "derived-memory-package" | "review-package";
export type PortableMemoryAttachmentPolicy = "none" | "references-only" | "embedded";
export type PortableMemoryDataClassification = "synthetic-demo" | "mixed" | "production";

export type PortableMemoryIntegritySectionName =
  | "manifest"
  | "provenance"
  | "matter"
  | "documents"
  | "chunks"
  | "citations"
  | "canonicalEntities"
  | "entityRelationships"
  | "timelineEvents"
  | "graphNodes"
  | "graphEdges"
  | "evidenceLinks";

export type PortableMemoryIntegritySection = {
  recordCount: number;
  checksum: string;
};

export type PortableMemoryIntegrityMetadata = {
  checksumAlgorithm: typeof portableMemoryChecksumAlgorithm;
  canonicalization: typeof portableMemoryCanonicalization;
  packageChecksum: string;
  sections: Record<PortableMemoryIntegritySectionName, PortableMemoryIntegritySection>;
};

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
  integrity: PortableMemoryIntegrityMetadata;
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

type PortableMemoryPackageForIntegrity = Omit<PortableMemoryPackage, "manifest"> & {
  manifest: Omit<PortableMemoryPackageManifest, "packageId" | "integrity"> & {
    packageId?: string;
    integrity?: PortableMemoryIntegrityMetadata;
  };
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
    validateIntegrityMetadata(manifest.integrity, errors);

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

  if (errors.length === 0) {
    errors.push(...validatePortableMemoryPackageIntegrity(value as PortableMemoryPackage));
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function createPortableMemoryIntegrityMetadata(
  value: PortableMemoryPackageForIntegrity,
): { packageId: string; integrity: PortableMemoryIntegrityMetadata } {
  const packageChecksum = checksumPortableMemoryValue(stripPackageComputedFields(value));
  const packageId = `pkg_${packageChecksum.slice(0, 16)}`;
  const manifestWithPackageId = {
    ...value.manifest,
    packageId,
  };

  return {
    packageId,
    integrity: {
      checksumAlgorithm: portableMemoryChecksumAlgorithm,
      canonicalization: portableMemoryCanonicalization,
      packageChecksum,
      sections: {
        manifest: createIntegritySection(stripManifestIntegrity(manifestWithPackageId)),
        provenance: createIntegritySection(value.provenance),
        matter: createIntegritySection(value.payload.matter),
        documents: createIntegritySection(value.payload.documents),
        chunks: createIntegritySection(value.payload.chunks),
        citations: createIntegritySection(value.payload.citations),
        canonicalEntities: createIntegritySection(value.payload.canonicalEntities),
        entityRelationships: createIntegritySection(value.payload.entityRelationships),
        timelineEvents: createIntegritySection(value.payload.timelineEvents),
        graphNodes: createIntegritySection(value.payload.graphNodes),
        graphEdges: createIntegritySection(value.payload.graphEdges),
        evidenceLinks: createIntegritySection(value.payload.evidenceLinks),
      },
    },
  };
}

export function validatePortableMemoryPackageIntegrity(value: PortableMemoryPackage): string[] {
  const errors: string[] = [];
  const integrity = value.manifest.integrity;

  if (!integrity) {
    return ["manifest.integrity must be present."];
  }

  const recomputedPackageChecksum = checksumPortableMemoryValue(stripPackageComputedFields(value));
  if (integrity.packageChecksum !== recomputedPackageChecksum) {
    errors.push("manifest.integrity.packageChecksum does not match package contents.");
  }

  const expectedPackageId = `pkg_${recomputedPackageChecksum.slice(0, 16)}`;
  if (value.manifest.packageId !== expectedPackageId) {
    errors.push("manifest.packageId does not match the deterministic package checksum.");
  }

  const sectionChecks: Array<[PortableMemoryIntegritySectionName, unknown, number]> = [
    ["manifest", stripManifestIntegrity(value.manifest), 1],
    ["provenance", value.provenance, 1],
    ["matter", value.payload.matter, 1],
    ["documents", value.payload.documents, value.payload.documents.length],
    ["chunks", value.payload.chunks, value.payload.chunks.length],
    ["citations", value.payload.citations, value.payload.citations.length],
    ["canonicalEntities", value.payload.canonicalEntities, value.payload.canonicalEntities.length],
    ["entityRelationships", value.payload.entityRelationships, value.payload.entityRelationships.length],
    ["timelineEvents", value.payload.timelineEvents, value.payload.timelineEvents.length],
    ["graphNodes", value.payload.graphNodes, value.payload.graphNodes.length],
    ["graphEdges", value.payload.graphEdges, value.payload.graphEdges.length],
    ["evidenceLinks", value.payload.evidenceLinks, value.payload.evidenceLinks.length],
  ];

  for (const [sectionName, sectionValue, expectedCount] of sectionChecks) {
    const actualSection = integrity.sections[sectionName];
    if (!actualSection) {
      errors.push(`manifest.integrity.sections.${sectionName} must be present.`);
      continue;
    }

    if (actualSection.recordCount !== expectedCount) {
      errors.push(`manifest.integrity.sections.${sectionName}.recordCount does not match package contents.`);
    }

    const expectedChecksum = checksumPortableMemoryValue(sectionValue);
    if (actualSection.checksum !== expectedChecksum) {
      errors.push(`manifest.integrity.sections.${sectionName}.checksum does not match package contents.`);
    }
  }

  return errors;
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

function createIntegritySection(value: unknown): PortableMemoryIntegritySection {
  return {
    recordCount: Array.isArray(value) ? value.length : 1,
    checksum: checksumPortableMemoryValue(value),
  };
}

function checksumPortableMemoryValue(value: unknown): string {
  return createHash(portableMemoryChecksumAlgorithm)
    .update(stableStringify(value))
    .digest("hex");
}

function stableStringify(value: unknown): string {
  return JSON.stringify(sortJsonValue(value));
}

function sortJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => sortJsonValue(entry));
  }

  if (!isRecord(value)) {
    return value;
  }

  return Object.keys(value)
    .sort()
    .reduce<Record<string, unknown>>((accumulator, key) => {
      accumulator[key] = sortJsonValue(value[key]);
      return accumulator;
    }, {});
}

function stripPackageComputedFields(value: PortableMemoryPackageForIntegrity): PortableMemoryPackageForIntegrity {
  return {
    ...value,
    manifest: stripManifestComputedFields(value.manifest),
  };
}

function stripManifestComputedFields(
  manifest: PortableMemoryPackageForIntegrity["manifest"],
): Omit<PortableMemoryPackageManifest, "packageId" | "integrity"> {
  const { packageId: _packageId, integrity: _integrity, ...rest } = manifest;
  return rest;
}

function stripManifestIntegrity<T extends { integrity?: PortableMemoryIntegrityMetadata }>(
  manifest: T,
): Omit<T, "integrity"> {
  const { integrity: _integrity, ...rest } = manifest;
  return rest;
}

function validateIntegrityMetadata(value: unknown, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push("manifest.integrity must be an object.");
    return;
  }

  if (value.checksumAlgorithm !== portableMemoryChecksumAlgorithm) {
    errors.push(`manifest.integrity.checksumAlgorithm must be ${portableMemoryChecksumAlgorithm}.`);
  }
  if (value.canonicalization !== portableMemoryCanonicalization) {
    errors.push(`manifest.integrity.canonicalization must be ${portableMemoryCanonicalization}.`);
  }
  requireNonEmptyString(value.packageChecksum, "manifest.integrity.packageChecksum", errors);

  if (!isRecord(value.sections)) {
    errors.push("manifest.integrity.sections must be an object.");
    return;
  }

  const sectionNames: PortableMemoryIntegritySectionName[] = [
    "manifest",
    "provenance",
    "matter",
    "documents",
    "chunks",
    "citations",
    "canonicalEntities",
    "entityRelationships",
    "timelineEvents",
    "graphNodes",
    "graphEdges",
    "evidenceLinks",
  ];

  sectionNames.forEach((sectionName) => {
    const section = value.sections[sectionName];
    if (!isRecord(section)) {
      errors.push(`manifest.integrity.sections.${sectionName} must be an object.`);
      return;
    }

    requireNumber(section.recordCount, `manifest.integrity.sections.${sectionName}.recordCount`, errors);
    requireNonEmptyString(section.checksum, `manifest.integrity.sections.${sectionName}.checksum`, errors);
  });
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