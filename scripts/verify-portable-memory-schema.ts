import assert from "node:assert/strict";
import {
  createPortableMemoryIntegrityMetadata,
  portableMemoryPackageFormatVersion,
  portableMemorySchemaVersion,
  validatePortableMemoryPackage,
  type PortableMemoryPackage,
} from "@/lib/portable-memory/schema";

const syntheticPackageBase = {
  manifest: {
    packageFormatVersion: portableMemoryPackageFormatVersion,
    memorySchemaVersion: portableMemorySchemaVersion,
    packageClass: "full-memory-package",
    exportTimestamp: "2026-06-22T23:30:00.000Z",
    exportedBy: "verify-portable-memory-schema",
    sourceRuntimeMode: "local-fallback",
    sourceMatterId: "matter-demo-memory-001",
    sourceMatterReferenceCode: "DEMO-MEMORY-001",
    sourceMatterName: "Portable Memory Demo Matter",
    sourceOrganizationId: "org-demo-memory-001",
    dataClassification: "synthetic-demo",
    attachmentPolicy: "references-only",
    snapshotMetrics: {
      documentCount: 1,
      chunkCount: 1,
      citationCount: 1,
      entityCount: 2,
      relationshipCount: 1,
      timelineEventCount: 1,
      graphNodeCount: 3,
      graphEdgeCount: 2,
      evidenceLinkCount: 2,
    },
  },
  provenance: {
    exportedAt: "2026-06-22T23:30:00.000Z",
    exporterVersion: "phase2a-schema-slice-1",
    sourceTag: "memory-engine-mvp-v1",
    sourceCommitSha: "744da22",
    reviewStateIncluded: true,
    syntheticDataOnly: true,
    notes: ["Synthetic portable memory schema fixture only."],
  },
  payload: {
    matter: {
      id: "matter-demo-memory-001",
      orgId: "org-demo-memory-001",
      name: "Portable Memory Demo Matter",
      referenceCode: "DEMO-MEMORY-001",
      status: "active",
      createdAt: "2026-06-22T23:00:00.000Z",
    },
    documents: [
      {
        id: "doc-001",
        orgId: "org-demo-memory-001",
        matterId: "matter-demo-memory-001",
        title: "Synthetic Demo Document",
        documentType: "statement",
        sourceType: "generated",
        ingestionStatus: "ready",
        storageBucket: "demo-memory",
        storagePath: "DEMO-MEMORY-001/synthetic-demo-document.txt",
        mimeType: "text/plain",
        fileSizeBytes: 128,
        createdAt: "2026-06-22T23:00:00.000Z",
        updatedAt: "2026-06-22T23:00:00.000Z",
      },
    ],
    chunks: [
      {
        id: "chunk-001",
        orgId: "org-demo-memory-001",
        matterId: "matter-demo-memory-001",
        documentId: "doc-001",
        sourceArtifactId: null,
        chunkIndex: 0,
        chunkStrategy: "paragraph-window-v1",
        textContent: "Acme Corp emailed Redwood LLC on March 3, 2025.",
        tokenCount: 9,
        textBlockIds: ["block-001"],
        createdAt: "2026-06-22T23:00:00.000Z",
      },
    ],
    citations: [
      {
        id: "citation-001",
        orgId: "org-demo-memory-001",
        matterId: "matter-demo-memory-001",
        documentId: "doc-001",
        chunkId: "chunk-001",
        sourceSpanId: "span-001",
        citationLabel: "Synthetic Demo Document (DEMO-MEMORY-001 · p.1 · ¶1)",
        citationType: "paragraph",
        createdAt: "2026-06-22T23:00:00.000Z",
      },
    ],
    canonicalEntities: [
      {
        id: "entity-001",
        orgId: "org-demo-memory-001",
        matterId: "matter-demo-memory-001",
        entityType: "organization",
        preferredLabel: "Acme Corp",
        normalizedLabel: "acme corp",
        confidence: 0.9,
        reviewStatus: "candidate",
        metadata: {},
        createdAt: "2026-06-22T23:00:00.000Z",
      },
      {
        id: "entity-002",
        orgId: "org-demo-memory-001",
        matterId: "matter-demo-memory-001",
        entityType: "organization",
        preferredLabel: "Redwood LLC",
        normalizedLabel: "redwood llc",
        confidence: 0.9,
        reviewStatus: "candidate",
        metadata: {},
        createdAt: "2026-06-22T23:00:00.000Z",
      },
    ],
    entityRelationships: [
      {
        id: "relationship-001",
        orgId: "org-demo-memory-001",
        matterId: "matter-demo-memory-001",
        subjectEntityId: "entity-001",
        objectEntityId: "entity-002",
        relationshipType: "co-mentioned-in-source",
        confidence: 0.55,
        evidenceSpanId: "span-001",
        reviewStatus: "candidate",
        metadata: {},
        createdAt: "2026-06-22T23:00:00.000Z",
      },
    ],
    timelineEvents: [
      {
        id: "timeline-001",
        orgId: "org-demo-memory-001",
        matterId: "matter-demo-memory-001",
        extractedEventId: "event-001",
        title: "Acme Corp emailed Redwood LLC on March 3, 2025",
        eventDate: "2025-03-03",
        eventTimestamp: null,
        chronologyOrder: 1,
        confidence: 0.8,
        reviewStatus: "candidate",
        metadata: { eventType: "email" },
        createdAt: "2026-06-22T23:00:00.000Z",
      },
    ],
    graphNodes: [
      {
        id: "node-001",
        orgId: "org-demo-memory-001",
        matterId: "matter-demo-memory-001",
        nodeType: "matter",
        label: "Portable Memory Demo Matter",
        sourceEntityId: null,
        sourceEventId: null,
        sourceDocumentId: null,
        reviewStatus: "candidate",
        metadata: {},
        createdAt: "2026-06-22T23:00:00.000Z",
      },
      {
        id: "node-002",
        orgId: "org-demo-memory-001",
        matterId: "matter-demo-memory-001",
        nodeType: "entity",
        label: "Acme Corp",
        sourceEntityId: "entity-001",
        sourceEventId: null,
        sourceDocumentId: null,
        reviewStatus: "candidate",
        metadata: {},
        createdAt: "2026-06-22T23:00:00.000Z",
      },
      {
        id: "node-003",
        orgId: "org-demo-memory-001",
        matterId: "matter-demo-memory-001",
        nodeType: "event",
        label: "Acme Corp emailed Redwood LLC on March 3, 2025",
        sourceEntityId: null,
        sourceEventId: "timeline-001",
        sourceDocumentId: null,
        reviewStatus: "candidate",
        metadata: {},
        createdAt: "2026-06-22T23:00:00.000Z",
      },
    ],
    graphEdges: [
      {
        id: "edge-001",
        orgId: "org-demo-memory-001",
        matterId: "matter-demo-memory-001",
        fromNodeId: "node-001",
        toNodeId: "node-002",
        edgeType: "contains_entity",
        confidence: 1,
        sourceRelationshipId: null,
        sourceTimelineEventId: null,
        reviewStatus: "candidate",
        metadata: {},
        createdAt: "2026-06-22T23:00:00.000Z",
      },
      {
        id: "edge-002",
        orgId: "org-demo-memory-001",
        matterId: "matter-demo-memory-001",
        fromNodeId: "node-001",
        toNodeId: "node-003",
        edgeType: "contains_event",
        confidence: 1,
        sourceRelationshipId: null,
        sourceTimelineEventId: "timeline-001",
        reviewStatus: "candidate",
        metadata: {},
        createdAt: "2026-06-22T23:00:00.000Z",
      },
    ],
    evidenceLinks: [
      {
        id: "link-001",
        orgId: "org-demo-memory-001",
        matterId: "matter-demo-memory-001",
        sourceSpanId: "span-001",
        citationId: "citation-001",
        extractedEntityId: "entity-001",
        extractedEventId: null,
        linkType: "entity_evidence",
        confidence: 0.9,
        metadata: {},
        createdAt: "2026-06-22T23:00:00.000Z",
      },
      {
        id: "link-002",
        orgId: "org-demo-memory-001",
        matterId: "matter-demo-memory-001",
        sourceSpanId: "span-001",
        citationId: "citation-001",
        extractedEntityId: null,
        extractedEventId: "event-001",
        linkType: "timeline_evidence",
        confidence: 0.8,
        metadata: {},
        createdAt: "2026-06-22T23:00:00.000Z",
      },
    ],
  },
} satisfies Omit<PortableMemoryPackage, "manifest"> & {
  manifest: Omit<PortableMemoryPackage["manifest"], "packageId" | "integrity">;
};

const syntheticIntegrity = createPortableMemoryIntegrityMetadata(syntheticPackageBase);
const syntheticPackage: PortableMemoryPackage = {
  manifest: {
    packageId: syntheticIntegrity.packageId,
    integrity: syntheticIntegrity.integrity,
    ...syntheticPackageBase.manifest,
  },
  provenance: syntheticPackageBase.provenance,
  payload: syntheticPackageBase.payload,
};

const validResult = validatePortableMemoryPackage(syntheticPackage);
assert.equal(validResult.valid, true, validResult.errors.join("\n"));

const invalidPackage = {
  ...syntheticPackage,
  manifest: {
    ...syntheticPackage.manifest,
    snapshotMetrics: {
      ...syntheticPackage.manifest.snapshotMetrics,
      entityCount: 1,
    },
  },
};

const invalidResult = validatePortableMemoryPackage(invalidPackage);
assert.equal(invalidResult.valid, false, "Expected count mismatch to fail validation.");
assert.ok(
  invalidResult.errors.includes("payload.canonicalEntities length must match manifest.snapshotMetrics.entityCount."),
  `Unexpected invalid-package errors: ${invalidResult.errors.join(", ")}`,
);

const tamperedPackage = {
  ...syntheticPackage,
  payload: {
    ...syntheticPackage.payload,
    documents: syntheticPackage.payload.documents.map((document, index) => (
      index === 0
        ? {
            ...document,
            title: "Synthetic Demo Document (tampered)",
          }
        : document
    )),
  },
};

const tamperedResult = validatePortableMemoryPackage(tamperedPackage);
assert.equal(tamperedResult.valid, false, "Expected tampered package to fail integrity validation.");
assert.ok(
  tamperedResult.errors.includes("manifest.integrity.packageChecksum does not match package contents."),
  `Unexpected tampered-package errors: ${tamperedResult.errors.join(", ")}`,
);

console.log(
  JSON.stringify(
    {
      validPackage: validResult,
      invalidPackage: invalidResult,
      tamperedPackage: tamperedResult,
    },
    null,
    2,
  ),
);