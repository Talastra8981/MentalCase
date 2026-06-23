export type PlatformMode = "local-fallback" | "supabase-ready";

export type OrganizationRecord = {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
};

export type MatterRecord = {
  id: string;
  orgId: string;
  name: string;
  referenceCode: string;
  status: "active" | "hold" | "closed";
  createdAt: string;
};

export type DocumentRecord = {
  id: string;
  orgId: string;
  matterId: string;
  title: string;
  documentType: string;
  sourceType: "upload" | "email" | "import" | "generated";
  ingestionStatus: "pending" | "processing" | "ready" | "failed" | "archived";
  storageBucket: string;
  storagePath: string;
  mimeType: string | null;
  fileSizeBytes: number;
  createdAt: string;
  updatedAt: string;
};

export type DocumentVersionRecord = {
  id: string;
  documentId: string;
  versionNumber: number;
  storagePath: string;
  mimeType: string | null;
  fileSizeBytes: number;
  createdAt: string;
};

export type UploadSessionRecord = {
  id: string;
  orgId: string;
  matterId: string;
  documentId: string | null;
  originalFilename: string;
  mimeType: string | null;
  fileSizeBytes: number;
  storageBucket: string;
  storagePath: string;
  status: "pending" | "uploaded" | "processing" | "completed" | "failed" | "cancelled";
  checksumSha256: string;
  metadata: Record<string, string>;
  createdAt: string;
  updatedAt: string;
};

export type IngestionJobRecord = {
  id: string;
  orgId: string;
  matterId: string;
  documentId: string;
  pipeline: "upload" | "email" | "ocr" | "parse" | "classify";
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  priority: number;
  attemptCount: number;
  errorMessage: string | null;
  payload: Record<string, string>;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
};

export type IngestionJobStepRecord = {
  id: string;
  ingestionJobId: string;
  orgId: string;
  matterId: string;
  documentId: string;
  stepKey: string;
  status: "queued" | "running" | "completed" | "failed" | "skipped";
  startedAt: string | null;
  completedAt: string | null;
  details: Record<string, string>;
  errorMessage: string | null;
  createdAt: string;
};

export type DocumentArtifactRecord = {
  id: string;
  orgId: string;
  matterId: string;
  documentId: string;
  artifactType: "ocr_text" | "parsed_text" | "email_headers" | "email_body" | "attachment_manifest" | "page_map";
  status: "pending" | "ready" | "failed" | "superseded";
  versionNumber: number;
  textContent: string | null;
  metadata: Record<string, string>;
  sourceJobId: string | null;
  createdAt: string;
};

export type DocumentPageRecord = {
  id: string;
  orgId: string;
  matterId: string;
  documentId: string;
  artifactId: string | null;
  pageNumber: number;
  extractedText: string;
  createdAt: string;
};

export type TextBlockRecord = {
  id: string;
  orgId: string;
  matterId: string;
  documentId: string;
  pageId: string | null;
  artifactId: string | null;
  blockType: "page_header" | "paragraph" | "list_item" | "table_cell" | "footnote" | "signature_block";
  blockIndex: number;
  textContent: string;
  tokenCount: number;
  charStart: number;
  charEnd: number;
  createdAt: string;
};

export type ChunkRecord = {
  id: string;
  orgId: string;
  matterId: string;
  documentId: string;
  sourceArtifactId: string | null;
  chunkIndex: number;
  chunkStrategy: string;
  textContent: string;
  tokenCount: number;
  textBlockIds: string[];
  createdAt: string;
};

export type ChunkEmbeddingRecord = {
  id: string;
  orgId: string;
  matterId: string;
  chunkId: string;
  provider: string;
  model: string;
  dimensions: number;
  embedding: number[];
  createdAt: string;
};

export type SourceSpanRecord = {
  id: string;
  orgId: string;
  matterId: string;
  documentId: string;
  pageId: string | null;
  textBlockId: string | null;
  chunkId: string | null;
  label: string;
  quotedText: string;
  charStart: number;
  charEnd: number;
  createdAt: string;
};

export type CitationRecord = {
  id: string;
  orgId: string;
  matterId: string;
  documentId: string;
  chunkId: string | null;
  sourceSpanId: string;
  citationLabel: string;
  citationType: "page" | "paragraph" | "exhibit" | "email" | "deposition" | "order";
  createdAt: string;
};

export type RetrievalRunRecord = {
  id: string;
  orgId: string;
  matterId: string;
  queryText: string;
  retrievalMode: "lexical" | "semantic" | "hybrid";
  provider: string;
  model: string;
  topK: number;
  createdAt: string;
};

export type RetrievalResultRecord = {
  retrievalRunId: string;
  chunkId: string;
  rank: number;
  lexicalScore: number;
  semanticScore: number;
  finalScore: number;
  selectedForContext: boolean;
};

export type RetrievalDisplayResult = {
  rank: number;
  finalScore: number;
  excerpt: string;
  documentTitle: string;
  citations: string[];
};

export type RetrievalDisplayRun = {
  id: string;
  queryText: string;
  retrievalMode: string;
  createdAt: string;
  results: RetrievalDisplayResult[];
};

export type ExtractedEntityRecord = {
  id: string;
  orgId: string;
  matterId: string;
  documentId: string;
  sourceSpanId: string | null;
  chunkId: string | null;
  entityType: "person" | "organization" | "location" | "court" | "date" | "agreement" | "email" | "monetary_amount";
  label: string;
  normalizedLabel: string;
  confidence: number;
  metadata: Record<string, string>;
  createdAt: string;
};

export type CanonicalEntityRecord = {
  id: string;
  orgId: string;
  matterId: string;
  entityType: ExtractedEntityRecord["entityType"];
  preferredLabel: string;
  normalizedLabel: string;
  confidence: number;
  reviewStatus: "candidate" | "approved" | "rejected";
  metadata: Record<string, string>;
  createdAt: string;
};

export type EntityAliasRecord = {
  id: string;
  canonicalEntityId: string;
  extractedEntityId: string | null;
  alias: string;
  createdAt: string;
};

export type EntityRelationshipRecord = {
  id: string;
  orgId: string;
  matterId: string;
  subjectEntityId: string;
  objectEntityId: string;
  relationshipType: string;
  confidence: number;
  evidenceSpanId: string | null;
  reviewStatus: "candidate" | "approved" | "rejected";
  metadata: Record<string, string>;
  createdAt: string;
};

export type EvidenceLinkRecord = {
  id: string;
  orgId: string;
  matterId: string;
  sourceSpanId: string | null;
  citationId: string | null;
  extractedEntityId: string | null;
  extractedEventId: string | null;
  linkType: "entity_evidence" | "event_evidence" | "relationship_evidence" | "timeline_evidence";
  confidence: number;
  metadata: Record<string, string>;
  createdAt: string;
};

export type GraphNodeRecord = {
  id: string;
  orgId: string;
  matterId: string;
  nodeType: "entity" | "event" | "document" | "matter";
  label: string;
  sourceEntityId: string | null;
  sourceEventId: string | null;
  sourceDocumentId: string | null;
  reviewStatus: "candidate" | "approved" | "rejected";
  metadata: Record<string, string>;
  createdAt: string;
};

export type GraphEdgeRecord = {
  id: string;
  orgId: string;
  matterId: string;
  fromNodeId: string;
  toNodeId: string;
  edgeType: string;
  confidence: number;
  sourceRelationshipId: string | null;
  sourceTimelineEventId: string | null;
  reviewStatus: "candidate" | "approved" | "rejected";
  metadata: Record<string, string>;
  createdAt: string;
};

export type ExtractedEventRecord = {
  id: string;
  orgId: string;
  matterId: string;
  documentId: string;
  sourceSpanId: string | null;
  chunkId: string | null;
  eventType: string;
  label: string;
  eventDate: string | null;
  eventTimestamp: string | null;
  confidence: number;
  metadata: Record<string, string>;
  createdAt: string;
};

export type MatterTimelineEventRecord = {
  id: string;
  orgId: string;
  matterId: string;
  extractedEventId: string | null;
  title: string;
  eventDate: string | null;
  eventTimestamp: string | null;
  chronologyOrder: number | null;
  confidence: number;
  reviewStatus: "candidate" | "approved" | "rejected";
  metadata: Record<string, string>;
  createdAt: string;
};

export type WorkspaceSnapshot = {
  dataSource: {
    mode: PlatformMode;
    supabaseConfigured: boolean;
    storageBucket: string;
    notes: string[];
  };
  organization: OrganizationRecord;
  matters: MatterRecord[];
  selectedMatter: MatterRecord | null;
  documents: DocumentRecord[];
  uploadSessions: UploadSessionRecord[];
  ingestionJobs: IngestionJobRecord[];
  ingestionJobSteps: IngestionJobStepRecord[];
  latestRetrievalRun: RetrievalDisplayRun | null;
  canonicalEntities: CanonicalEntityRecord[];
  entityRelationships: EntityRelationshipRecord[];
  timelineEvents: MatterTimelineEventRecord[];
  evidenceLinks: EvidenceLinkRecord[];
  graphNodes: GraphNodeRecord[];
  graphEdges: GraphEdgeRecord[];
  metrics: {
    matterCount: number;
    documentCount: number;
    readyDocumentCount: number;
    chunkCount: number;
    citationCount: number;
    entityCount: number;
    relationshipCount: number;
    timelineEventCount: number;
    evidenceLinkCount: number;
    graphNodeCount: number;
    graphEdgeCount: number;
  };
};

export type PlatformState = {
  organization: OrganizationRecord;
  matters: MatterRecord[];
  documents: DocumentRecord[];
  documentVersions: DocumentVersionRecord[];
  uploadSessions: UploadSessionRecord[];
  ingestionJobs: IngestionJobRecord[];
  ingestionJobSteps: IngestionJobStepRecord[];
  documentArtifacts: DocumentArtifactRecord[];
  documentPages: DocumentPageRecord[];
  textBlocks: TextBlockRecord[];
  chunks: ChunkRecord[];
  chunkEmbeddings: ChunkEmbeddingRecord[];
  sourceSpans: SourceSpanRecord[];
  citations: CitationRecord[];
  retrievalRuns: RetrievalRunRecord[];
  retrievalResults: RetrievalResultRecord[];
  extractedEntities: ExtractedEntityRecord[];
  canonicalEntities: CanonicalEntityRecord[];
  entityAliases: EntityAliasRecord[];
  entityRelationships: EntityRelationshipRecord[];
  extractedEvents: ExtractedEventRecord[];
  matterTimelineEvents: MatterTimelineEventRecord[];
  evidenceLinks: EvidenceLinkRecord[];
  graphNodes: GraphNodeRecord[];
  graphEdges: GraphEdgeRecord[];
};
