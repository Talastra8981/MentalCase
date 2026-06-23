import type {
  CanonicalEntityRecord,
  CitationRecord,
  DocumentRecord,
  EntityRelationshipRecord,
  EvidenceLinkRecord,
  ExtractedEntityRecord,
  ExtractedEventRecord,
  GraphEdgeRecord,
  GraphNodeRecord,
  MatterRecord,
  MatterTimelineEventRecord,
  SourceSpanRecord,
} from "@/lib/platform/types";

export function buildGraphProjection(
  createId: (prefix: string) => string,
  matter: MatterRecord,
  documents: DocumentRecord[],
  canonicalEntities: CanonicalEntityRecord[],
  relationships: EntityRelationshipRecord[],
  extractedEntities: ExtractedEntityRecord[],
  extractedEvents: ExtractedEventRecord[],
  timelineEvents: MatterTimelineEventRecord[],
  sourceSpans: SourceSpanRecord[],
  citations: CitationRecord[],
): {
  graphNodes: GraphNodeRecord[];
  graphEdges: GraphEdgeRecord[];
  evidenceLinks: EvidenceLinkRecord[];
} {
  const graphNodes: GraphNodeRecord[] = [];
  const graphEdges: GraphEdgeRecord[] = [];
  const evidenceLinks: EvidenceLinkRecord[] = [];

  const matterNodeId = createId("graph_node");
  graphNodes.push({
    id: matterNodeId,
    orgId: matter.orgId,
    matterId: matter.id,
    nodeType: "matter",
    label: matter.name,
    sourceEntityId: null,
    sourceEventId: null,
    sourceDocumentId: null,
    reviewStatus: "approved",
    metadata: {
      referenceCode: matter.referenceCode,
    },
    createdAt: new Date().toISOString(),
  });

  const documentNodeById = new Map<string, string>();
  documents.forEach((document) => {
    const nodeId = createId("graph_node");
    documentNodeById.set(document.id, nodeId);
    graphNodes.push({
      id: nodeId,
      orgId: document.orgId,
      matterId: document.matterId,
      nodeType: "document",
      label: document.title,
      sourceEntityId: null,
      sourceEventId: null,
      sourceDocumentId: document.id,
      reviewStatus: "approved",
      metadata: {
        documentType: document.documentType,
      },
      createdAt: new Date().toISOString(),
    });

    graphEdges.push({
      id: createId("graph_edge"),
      orgId: document.orgId,
      matterId: document.matterId,
      fromNodeId: matterNodeId,
      toNodeId: nodeId,
      edgeType: "contains_document",
      confidence: 1,
      sourceRelationshipId: null,
      sourceTimelineEventId: null,
      reviewStatus: "approved",
      metadata: {},
      createdAt: new Date().toISOString(),
    });
  });

  const entityNodeByCanonicalId = new Map<string, string>();
  canonicalEntities.forEach((entity) => {
    const nodeId = createId("graph_node");
    entityNodeByCanonicalId.set(entity.id, nodeId);
    graphNodes.push({
      id: nodeId,
      orgId: entity.orgId,
      matterId: entity.matterId,
      nodeType: "entity",
      label: entity.preferredLabel,
      sourceEntityId: entity.id,
      sourceEventId: null,
      sourceDocumentId: null,
      reviewStatus: entity.reviewStatus,
      metadata: {
        entityType: entity.entityType,
      },
      createdAt: entity.createdAt,
    });
  });

  const eventNodeByTimelineId = new Map<string, string>();
  timelineEvents.forEach((event) => {
    const nodeId = createId("graph_node");
    eventNodeByTimelineId.set(event.id, nodeId);
    graphNodes.push({
      id: nodeId,
      orgId: event.orgId,
      matterId: event.matterId,
      nodeType: "event",
      label: event.title,
      sourceEntityId: null,
      sourceEventId: event.id,
      sourceDocumentId: null,
      reviewStatus: event.reviewStatus,
      metadata: {
        eventDate: event.eventDate ?? "",
      },
      createdAt: event.createdAt,
    });
  });

  relationships.forEach((relationship) => {
    const fromNodeId = entityNodeByCanonicalId.get(relationship.subjectEntityId);
    const toNodeId = entityNodeByCanonicalId.get(relationship.objectEntityId);
    if (!fromNodeId || !toNodeId) {
      return;
    }

    graphEdges.push({
      id: createId("graph_edge"),
      orgId: relationship.orgId,
      matterId: relationship.matterId,
      fromNodeId,
      toNodeId,
      edgeType: relationship.relationshipType,
      confidence: relationship.confidence,
      sourceRelationshipId: relationship.id,
      sourceTimelineEventId: null,
      reviewStatus: relationship.reviewStatus,
      metadata: relationship.metadata,
      createdAt: relationship.createdAt,
    });

    const citation = relationship.evidenceSpanId
      ? citations.find((candidate) => candidate.sourceSpanId === relationship.evidenceSpanId)
      : null;
    evidenceLinks.push({
      id: createId("evidence_link"),
      orgId: relationship.orgId,
      matterId: relationship.matterId,
      sourceSpanId: relationship.evidenceSpanId,
      citationId: citation?.id ?? null,
      extractedEntityId: null,
      extractedEventId: null,
      linkType: "relationship_evidence",
      confidence: relationship.confidence,
      metadata: {
        relationshipType: relationship.relationshipType,
      },
      createdAt: relationship.createdAt,
    });
  });

  timelineEvents.forEach((event) => {
    const eventNodeId = eventNodeByTimelineId.get(event.id);
    const extractedEvent = extractedEvents.find((candidate) => candidate.id === event.extractedEventId);
    if (!eventNodeId || !extractedEvent) {
      return;
    }

    const sourceSpan = extractedEvent.sourceSpanId ? sourceSpans.find((span) => span.id === extractedEvent.sourceSpanId) : null;
    const sourceDocumentNodeId = sourceSpan ? documentNodeById.get(extractedEvent.documentId) : documentNodeById.get(extractedEvent.documentId);
    if (sourceDocumentNodeId) {
      graphEdges.push({
        id: createId("graph_edge"),
        orgId: event.orgId,
        matterId: event.matterId,
        fromNodeId: sourceDocumentNodeId,
        toNodeId: eventNodeId,
        edgeType: "documents_event",
        confidence: event.confidence,
        sourceRelationshipId: null,
        sourceTimelineEventId: event.id,
        reviewStatus: event.reviewStatus,
        metadata: {},
        createdAt: event.createdAt,
      });
    }
  });

  extractedEntities.forEach((entity) => {
    const citation = entity.sourceSpanId ? citations.find((candidate) => candidate.sourceSpanId === entity.sourceSpanId) : null;
    evidenceLinks.push({
      id: createId("evidence_link"),
      orgId: entity.orgId,
      matterId: entity.matterId,
      sourceSpanId: entity.sourceSpanId,
      citationId: citation?.id ?? null,
      extractedEntityId: entity.id,
      extractedEventId: null,
      linkType: "entity_evidence",
      confidence: entity.confidence,
      metadata: {
        entityType: entity.entityType,
      },
      createdAt: entity.createdAt,
    });
  });

  extractedEvents.forEach((event) => {
    const citation = event.sourceSpanId ? citations.find((candidate) => candidate.sourceSpanId === event.sourceSpanId) : null;
    evidenceLinks.push({
      id: createId("evidence_link"),
      orgId: event.orgId,
      matterId: event.matterId,
      sourceSpanId: event.sourceSpanId,
      citationId: citation?.id ?? null,
      extractedEntityId: null,
      extractedEventId: event.id,
      linkType: "event_evidence",
      confidence: event.confidence,
      metadata: {
        eventType: event.eventType,
      },
      createdAt: event.createdAt,
    });

    const timelineEvent = timelineEvents.find((candidate) => candidate.extractedEventId === event.id);
    if (timelineEvent) {
      evidenceLinks.push({
        id: createId("evidence_link"),
        orgId: timelineEvent.orgId,
        matterId: timelineEvent.matterId,
        sourceSpanId: event.sourceSpanId,
        citationId: citation?.id ?? null,
        extractedEntityId: null,
        extractedEventId: event.id,
        linkType: "timeline_evidence",
        confidence: timelineEvent.confidence,
        metadata: {
          timelineEventId: timelineEvent.id,
        },
        createdAt: timelineEvent.createdAt,
      });
    }
  });

  return { graphNodes, graphEdges, evidenceLinks };
}