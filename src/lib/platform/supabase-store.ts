import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  CanonicalEntityRecord,
  ChunkEmbeddingRecord,
  ChunkRecord,
  CitationRecord,
  DocumentArtifactRecord,
  DocumentPageRecord,
  DocumentRecord,
  DocumentVersionRecord,
  EvidenceLinkRecord,
  EntityAliasRecord,
  EntityRelationshipRecord,
  ExtractedEntityRecord,
  ExtractedEventRecord,
  GraphEdgeRecord,
  GraphNodeRecord,
  IngestionJobRecord,
  IngestionJobStepRecord,
  MatterRecord,
  MatterTimelineEventRecord,
  OrganizationRecord,
  PlatformState,
  RetrievalResultRecord,
  RetrievalRunRecord,
  SourceSpanRecord,
  TextBlockRecord,
  UploadSessionRecord,
} from "@/lib/platform/types";

type JsonRow = Record<string, unknown>;

function asRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return Object.fromEntries(Object.entries(value).map(([key, entryValue]) => [key, String(entryValue)]));
}

function asEmbeddingVector(value: unknown): number[] {
  if (Array.isArray(value)) {
    return value.map((entry) => Number(entry));
  }

  if (typeof value === "string") {
    return value
      .replace(/^[\[]|[\]]$/g, "")
      .split(",")
      .map((entry) => Number(entry.trim()))
      .filter((entry) => Number.isFinite(entry));
  }

  return [];
}

function vectorLiteral(embedding: number[]): string {
  return `[${embedding.join(",")}]`;
}

async function selectRows(table: string, filters: Record<string, string> = {}): Promise<JsonRow[]> {
  const client = createSupabaseServerClient();
  if (!client) {
    return [];
  }

  let query = client.from(table).select("*");
  Object.entries(filters).forEach(([column, value]) => {
    query = query.eq(column, value);
  });

  const { data, error } = await query;
  if (error) {
    throw new Error(`Supabase read failed for ${table}: ${error.message}`);
  }

  return (data ?? []) as JsonRow[];
}

async function selectRowsByIds(table: string, column: string, ids: string[]): Promise<JsonRow[]> {
  if (ids.length === 0) {
    return [];
  }

  const client = createSupabaseServerClient();
  if (!client) {
    return [];
  }

  const { data, error } = await client.from(table).select("*").in(column, ids);
  if (error) {
    throw new Error(`Supabase read failed for ${table}: ${error.message}`);
  }

  return (data ?? []) as JsonRow[];
}

async function upsertRows(table: string, rows: JsonRow[], conflict?: string): Promise<void> {
  if (rows.length === 0) {
    return;
  }

  const client = createSupabaseServerClient();
  if (!client) {
    return;
  }

  const { error } = await client.from(table).upsert(rows, conflict ? { onConflict: conflict } : undefined);
  if (error) {
    throw new Error(`Supabase write failed for ${table}: ${error.message}`);
  }
}

export async function loadSupabasePlatformState(fallbackState: PlatformState): Promise<PlatformState> {
  const client = createSupabaseServerClient();
  if (!client) {
    return fallbackState;
  }

  const { data: organizations, error } = await client.from("organizations").select("*").limit(1);
  if (error) {
    throw new Error(`Supabase read failed for organizations: ${error.message}`);
  }

  const organizationRow = organizations?.[0] as JsonRow | undefined;
  if (!organizationRow) {
    return fallbackState;
  }

  const organization: OrganizationRecord = {
    id: String(organizationRow.id),
    name: String(organizationRow.name),
    slug: String(organizationRow.slug),
    createdAt: String(organizationRow.created_at),
  };

  const mattersRows = await selectRows("matters", { org_id: organization.id });
  const matterIds = mattersRows.map((row) => String(row.id));
  const documentsRows = await selectRows("documents", { org_id: organization.id });
  const documentIds = documentsRows.map((row) => String(row.id));
  const documentVersionsRows = await selectRowsByIds("document_versions", "document_id", documentIds);
  const uploadSessionsRows = await selectRows("document_upload_sessions", { org_id: organization.id });
  const ingestionJobsRows = await selectRows("ingestion_jobs", { org_id: organization.id });
  const ingestionJobIds = ingestionJobsRows.map((row) => String(row.id));
  const ingestionJobStepsRows = await selectRowsByIds("ingestion_job_steps", "ingestion_job_id", ingestionJobIds);
  const documentArtifactsRows = await selectRows("document_artifacts", { org_id: organization.id });
  const documentPagesRows = await selectRows("document_pages", { org_id: organization.id });
  const textBlocksRows = await selectRows("text_blocks", { org_id: organization.id });
  const chunkRows = await selectRows("chunks", { org_id: organization.id });
  const chunkIds = chunkRows.map((row) => String(row.id));
  const chunkTextBlocksRows = await selectRowsByIds("chunk_text_blocks", "chunk_id", chunkIds);
  const chunkEmbeddingsRows = await selectRows("chunk_embeddings", { org_id: organization.id });
  const sourceSpansRows = await selectRows("source_spans", { org_id: organization.id });
  const citationsRows = await selectRows("citations", { org_id: organization.id });
  const retrievalRunsRows = await selectRows("retrieval_runs", { org_id: organization.id });
  const retrievalRunIds = retrievalRunsRows.map((row) => String(row.id));
  const retrievalResultsRows = await selectRowsByIds("retrieval_results", "retrieval_run_id", retrievalRunIds);
  const extractedEntitiesRows = await selectRows("extracted_entities", { org_id: organization.id });
  const canonicalEntitiesRows = await selectRows("canonical_entities", { org_id: organization.id });
  const canonicalEntityIds = canonicalEntitiesRows.map((row) => String(row.id));
  const entityAliasesRows = await selectRowsByIds("entity_aliases", "canonical_entity_id", canonicalEntityIds);
  const entityRelationshipsRows = await selectRows("entity_relationships", { org_id: organization.id });
  const extractedEventsRows = await selectRows("extracted_events", { org_id: organization.id });
  const matterTimelineEventsRows = await selectRows("matter_timeline_events", { org_id: organization.id });
  const evidenceLinksRows = await selectRows("evidence_links", { org_id: organization.id });
  const graphNodesRows = await selectRows("graph_nodes", { org_id: organization.id });
  const graphEdgesRows = await selectRows("graph_edges", { org_id: organization.id });

  const chunkTextBlockMap = new Map<string, string[]>();
  chunkTextBlocksRows.forEach((row) => {
    const chunkId = String(row.chunk_id);
    const current = chunkTextBlockMap.get(chunkId) ?? [];
    current.push(String(row.text_block_id));
    chunkTextBlockMap.set(chunkId, current);
  });

  return {
    organization,
    matters: mattersRows.map(
      (row): MatterRecord => ({
        id: String(row.id),
        orgId: String(row.org_id),
        name: String(row.name),
        referenceCode: String(row.reference_code ?? ""),
        status: String(row.status) as MatterRecord["status"],
        createdAt: String(row.created_at),
      }),
    ),
    documents: documentsRows.map(
      (row): DocumentRecord => ({
        id: String(row.id),
        orgId: String(row.org_id),
        matterId: String(row.matter_id),
        title: String(row.title),
        documentType: String(row.document_type),
        sourceType: String(row.source_type) as DocumentRecord["sourceType"],
        ingestionStatus: String(row.ingestion_status) as DocumentRecord["ingestionStatus"],
        storageBucket: String(row.storage_bucket),
        storagePath: String(row.storage_path),
        mimeType: row.mime_type ? String(row.mime_type) : null,
        fileSizeBytes: Number(row.file_size_bytes ?? 0),
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
      }),
    ),
    documentVersions: documentVersionsRows.map(
      (row): DocumentVersionRecord => ({
        id: String(row.id),
        documentId: String(row.document_id),
        versionNumber: Number(row.version_number),
        storagePath: String(row.storage_path),
        mimeType: row.mime_type ? String(row.mime_type) : null,
        fileSizeBytes: Number(row.file_size_bytes ?? 0),
        createdAt: String(row.created_at),
      }),
    ),
    uploadSessions: uploadSessionsRows.map(
      (row): UploadSessionRecord => ({
        id: String(row.id),
        orgId: String(row.org_id),
        matterId: String(row.matter_id),
        documentId: row.document_id ? String(row.document_id) : null,
        originalFilename: String(row.original_filename),
        mimeType: row.mime_type ? String(row.mime_type) : null,
        fileSizeBytes: Number(row.file_size_bytes ?? 0),
        storageBucket: String(row.storage_bucket),
        storagePath: String(row.storage_path),
        status: String(row.status) as UploadSessionRecord["status"],
        checksumSha256: String(row.checksum_sha256 ?? ""),
        metadata: asRecord(row.metadata),
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
      }),
    ),
    ingestionJobs: ingestionJobsRows.map(
      (row): IngestionJobRecord => ({
        id: String(row.id),
        orgId: String(row.org_id),
        matterId: String(row.matter_id),
        documentId: String(row.document_id),
        pipeline: String(row.pipeline) as IngestionJobRecord["pipeline"],
        status: String(row.status) as IngestionJobRecord["status"],
        priority: Number(row.priority ?? 0),
        attemptCount: Number(row.attempt_count ?? 0),
        errorMessage: row.error_message ? String(row.error_message) : null,
        payload: asRecord(row.payload),
        createdAt: String(row.created_at),
        startedAt: row.started_at ? String(row.started_at) : null,
        completedAt: row.completed_at ? String(row.completed_at) : null,
      }),
    ),
    ingestionJobSteps: ingestionJobStepsRows.map(
      (row): IngestionJobStepRecord => ({
        id: String(row.id),
        ingestionJobId: String(row.ingestion_job_id),
        orgId: String(row.org_id),
        matterId: String(row.matter_id),
        documentId: String(row.document_id),
        stepKey: String(row.step_key),
        status: String(row.status) as IngestionJobStepRecord["status"],
        startedAt: row.started_at ? String(row.started_at) : null,
        completedAt: row.completed_at ? String(row.completed_at) : null,
        details: asRecord(row.details),
        errorMessage: row.error_message ? String(row.error_message) : null,
        createdAt: String(row.created_at),
      }),
    ),
    documentArtifacts: documentArtifactsRows.map(
      (row): DocumentArtifactRecord => ({
        id: String(row.id),
        orgId: String(row.org_id),
        matterId: String(row.matter_id),
        documentId: String(row.document_id),
        artifactType: String(row.artifact_type) as DocumentArtifactRecord["artifactType"],
        status: String(row.status) as DocumentArtifactRecord["status"],
        versionNumber: Number(row.version_number),
        textContent: row.text_content ? String(row.text_content) : null,
        metadata: asRecord(row.metadata),
        sourceJobId: row.source_job_id ? String(row.source_job_id) : null,
        createdAt: String(row.created_at),
      }),
    ),
    documentPages: documentPagesRows.map(
      (row): DocumentPageRecord => ({
        id: String(row.id),
        orgId: String(row.org_id),
        matterId: String(row.matter_id),
        documentId: String(row.document_id),
        artifactId: row.artifact_id ? String(row.artifact_id) : null,
        pageNumber: Number(row.page_number),
        extractedText: String(row.extracted_text ?? ""),
        createdAt: String(row.created_at),
      }),
    ),
    textBlocks: textBlocksRows.map(
      (row): TextBlockRecord => ({
        id: String(row.id),
        orgId: String(row.org_id),
        matterId: String(row.matter_id),
        documentId: String(row.document_id),
        pageId: row.page_id ? String(row.page_id) : null,
        artifactId: row.artifact_id ? String(row.artifact_id) : null,
        blockType: String(row.block_type) as TextBlockRecord["blockType"],
        blockIndex: Number(row.block_index),
        textContent: String(row.text_content),
        tokenCount: Number(row.token_count ?? 0),
        charStart: Number(row.char_start ?? 0),
        charEnd: Number(row.char_end ?? 0),
        createdAt: String(row.created_at),
      }),
    ),
    chunks: chunkRows.map(
      (row): ChunkRecord => ({
        id: String(row.id),
        orgId: String(row.org_id),
        matterId: String(row.matter_id),
        documentId: String(row.document_id),
        sourceArtifactId: row.source_artifact_id ? String(row.source_artifact_id) : null,
        chunkIndex: Number(row.chunk_index),
        chunkStrategy: String(row.chunk_strategy),
        textContent: String(row.text_content),
        tokenCount: Number(row.token_count ?? 0),
        textBlockIds: chunkTextBlockMap.get(String(row.id)) ?? [],
        createdAt: String(row.created_at),
      }),
    ),
    chunkEmbeddings: chunkEmbeddingsRows.map(
      (row): ChunkEmbeddingRecord => ({
        id: String(row.id),
        orgId: String(row.org_id),
        matterId: String(row.matter_id),
        chunkId: String(row.chunk_id),
        provider: String(row.provider),
        model: String(row.model),
        dimensions: Number(row.dimensions),
        embedding: asEmbeddingVector(row.embedding),
        createdAt: String(row.created_at),
      }),
    ),
    sourceSpans: sourceSpansRows.map(
      (row): SourceSpanRecord => ({
        id: String(row.id),
        orgId: String(row.org_id),
        matterId: String(row.matter_id),
        documentId: String(row.document_id),
        pageId: row.page_id ? String(row.page_id) : null,
        textBlockId: row.text_block_id ? String(row.text_block_id) : null,
        chunkId: row.chunk_id ? String(row.chunk_id) : null,
        label: String(row.label),
        quotedText: String(row.quoted_text),
        charStart: Number(row.char_start ?? 0),
        charEnd: Number(row.char_end ?? 0),
        createdAt: String(row.created_at),
      }),
    ),
    citations: citationsRows.map(
      (row): CitationRecord => ({
        id: String(row.id),
        orgId: String(row.org_id),
        matterId: String(row.matter_id),
        documentId: String(row.document_id),
        chunkId: row.chunk_id ? String(row.chunk_id) : null,
        sourceSpanId: String(row.source_span_id),
        citationLabel: String(row.citation_label),
        citationType: String(row.citation_type) as CitationRecord["citationType"],
        createdAt: String(row.created_at),
      }),
    ),
    retrievalRuns: retrievalRunsRows.map(
      (row): RetrievalRunRecord => ({
        id: String(row.id),
        orgId: String(row.org_id),
        matterId: String(row.matter_id),
        queryText: String(row.query_text),
        retrievalMode: String(row.retrieval_mode) as RetrievalRunRecord["retrievalMode"],
        provider: String(row.provider ?? ""),
        model: String(row.model ?? ""),
        topK: Number(row.top_k ?? 0),
        createdAt: String(row.created_at),
      }),
    ),
    retrievalResults: retrievalResultsRows.map(
      (row): RetrievalResultRecord => ({
        retrievalRunId: String(row.retrieval_run_id),
        chunkId: String(row.chunk_id),
        rank: Number(row.rank),
        lexicalScore: Number(row.lexical_score ?? 0),
        semanticScore: Number(row.semantic_score ?? 0),
        finalScore: Number(row.final_score ?? 0),
        selectedForContext: Boolean(row.selected_for_context),
      }),
    ),
    extractedEntities: extractedEntitiesRows.map(
      (row): ExtractedEntityRecord => ({
        id: String(row.id),
        orgId: String(row.org_id),
        matterId: String(row.matter_id),
        documentId: String(row.document_id),
        sourceSpanId: row.source_span_id ? String(row.source_span_id) : null,
        chunkId: row.chunk_id ? String(row.chunk_id) : null,
        entityType: String(row.entity_type) as ExtractedEntityRecord["entityType"],
        label: String(row.label),
        normalizedLabel: String(row.normalized_label),
        confidence: Number(row.confidence ?? 0),
        metadata: asRecord(row.metadata),
        createdAt: String(row.created_at),
      }),
    ),
    canonicalEntities: canonicalEntitiesRows.map(
      (row): CanonicalEntityRecord => ({
        id: String(row.id),
        orgId: String(row.org_id),
        matterId: String(row.matter_id),
        entityType: String(row.entity_type) as CanonicalEntityRecord["entityType"],
        preferredLabel: String(row.preferred_label),
        normalizedLabel: String(row.normalized_label),
        confidence: Number(row.confidence ?? 0),
        reviewStatus: String(row.review_status ?? "candidate") as CanonicalEntityRecord["reviewStatus"],
        metadata: asRecord(row.metadata),
        createdAt: String(row.created_at),
      }),
    ),
    entityAliases: entityAliasesRows.map(
      (row): EntityAliasRecord => ({
        id: String(row.id),
        canonicalEntityId: String(row.canonical_entity_id),
        extractedEntityId: row.extracted_entity_id ? String(row.extracted_entity_id) : null,
        alias: String(row.alias),
        createdAt: String(row.created_at),
      }),
    ),
    entityRelationships: entityRelationshipsRows.map(
      (row): EntityRelationshipRecord => ({
        id: String(row.id),
        orgId: String(row.org_id),
        matterId: String(row.matter_id),
        subjectEntityId: String(row.subject_entity_id),
        objectEntityId: String(row.object_entity_id),
        relationshipType: String(row.relationship_type),
        confidence: Number(row.confidence ?? 0),
        evidenceSpanId: row.evidence_span_id ? String(row.evidence_span_id) : null,
        reviewStatus: String(row.review_status ?? "candidate") as EntityRelationshipRecord["reviewStatus"],
        metadata: asRecord(row.metadata),
        createdAt: String(row.created_at),
      }),
    ),
    extractedEvents: extractedEventsRows.map(
      (row): ExtractedEventRecord => ({
        id: String(row.id),
        orgId: String(row.org_id),
        matterId: String(row.matter_id),
        documentId: String(row.document_id),
        sourceSpanId: row.source_span_id ? String(row.source_span_id) : null,
        chunkId: row.chunk_id ? String(row.chunk_id) : null,
        eventType: String(row.event_type),
        label: String(row.label),
        eventDate: row.event_date ? String(row.event_date) : null,
        eventTimestamp: row.event_timestamp ? String(row.event_timestamp) : null,
        confidence: Number(row.confidence ?? 0),
        metadata: asRecord(row.metadata),
        createdAt: String(row.created_at),
      }),
    ),
    matterTimelineEvents: matterTimelineEventsRows.map(
      (row): MatterTimelineEventRecord => ({
        id: String(row.id),
        orgId: String(row.org_id),
        matterId: String(row.matter_id),
        extractedEventId: row.extracted_event_id ? String(row.extracted_event_id) : null,
        title: String(row.title),
        eventDate: row.event_date ? String(row.event_date) : null,
        eventTimestamp: row.event_timestamp ? String(row.event_timestamp) : null,
        chronologyOrder: row.chronology_order === null ? null : Number(row.chronology_order),
        confidence: Number(row.confidence ?? 0),
        reviewStatus: String(row.review_status) as MatterTimelineEventRecord["reviewStatus"],
        metadata: asRecord(row.metadata),
        createdAt: String(row.created_at),
      }),
    ),
    evidenceLinks: evidenceLinksRows.map(
      (row): EvidenceLinkRecord => ({
        id: String(row.id),
        orgId: String(row.org_id),
        matterId: String(row.matter_id),
        sourceSpanId: row.source_span_id ? String(row.source_span_id) : null,
        citationId: row.citation_id ? String(row.citation_id) : null,
        extractedEntityId: row.extracted_entity_id ? String(row.extracted_entity_id) : null,
        extractedEventId: row.extracted_event_id ? String(row.extracted_event_id) : null,
        linkType: String(row.link_type) as EvidenceLinkRecord["linkType"],
        confidence: Number(row.confidence ?? 0),
        metadata: asRecord(row.metadata),
        createdAt: String(row.created_at),
      }),
    ),
    graphNodes: graphNodesRows.map(
      (row): GraphNodeRecord => ({
        id: String(row.id),
        orgId: String(row.org_id),
        matterId: String(row.matter_id),
        nodeType: String(row.node_type) as GraphNodeRecord["nodeType"],
        label: String(row.label),
        sourceEntityId: row.source_entity_id ? String(row.source_entity_id) : null,
        sourceEventId: row.source_event_id ? String(row.source_event_id) : null,
        sourceDocumentId: row.source_document_id ? String(row.source_document_id) : null,
        reviewStatus: String(row.review_status ?? "candidate") as GraphNodeRecord["reviewStatus"],
        metadata: asRecord(row.metadata),
        createdAt: String(row.created_at),
      }),
    ),
    graphEdges: graphEdgesRows.map(
      (row): GraphEdgeRecord => ({
        id: String(row.id),
        orgId: String(row.org_id),
        matterId: String(row.matter_id),
        fromNodeId: String(row.from_node_id),
        toNodeId: String(row.to_node_id),
        edgeType: String(row.edge_type),
        confidence: Number(row.confidence ?? 0),
        sourceRelationshipId: row.source_relationship_id ? String(row.source_relationship_id) : null,
        sourceTimelineEventId: row.source_timeline_event_id ? String(row.source_timeline_event_id) : null,
        reviewStatus: String(row.review_status ?? "candidate") as GraphEdgeRecord["reviewStatus"],
        metadata: asRecord(row.metadata),
        createdAt: String(row.created_at),
      }),
    ),
  };
}

export async function saveSupabasePlatformState(state: PlatformState): Promise<void> {
  const client = createSupabaseServerClient();
  if (!client) {
    return;
  }

  await upsertRows("organizations", [
    {
      id: state.organization.id,
      name: state.organization.name,
      slug: state.organization.slug,
      created_at: state.organization.createdAt,
      updated_at: state.organization.createdAt,
    },
  ]);

  const { error: deleteError } = await client.from("matters").delete().eq("org_id", state.organization.id);
  if (deleteError) {
    throw new Error(`Supabase reset failed for matters: ${deleteError.message}`);
  }

  await upsertRows(
    "matters",
    state.matters.map((matter) => ({
      id: matter.id,
      org_id: matter.orgId,
      name: matter.name,
      reference_code: matter.referenceCode,
      status: matter.status,
      created_at: matter.createdAt,
      updated_at: matter.createdAt,
    })),
  );

  await upsertRows(
    "documents",
    state.documents.map((document) => ({
      id: document.id,
      org_id: document.orgId,
      matter_id: document.matterId,
      title: document.title,
      document_type: document.documentType,
      source_type: document.sourceType,
      ingestion_status: document.ingestionStatus,
      storage_bucket: document.storageBucket,
      storage_path: document.storagePath,
      mime_type: document.mimeType,
      file_size_bytes: document.fileSizeBytes,
      created_at: document.createdAt,
      updated_at: document.updatedAt,
    })),
  );

  await upsertRows(
    "document_versions",
    state.documentVersions.map((version) => ({
      id: version.id,
      document_id: version.documentId,
      version_number: version.versionNumber,
      storage_path: version.storagePath,
      mime_type: version.mimeType,
      file_size_bytes: version.fileSizeBytes,
      created_at: version.createdAt,
    })),
  );

  await upsertRows(
    "document_upload_sessions",
    state.uploadSessions.map((session) => ({
      id: session.id,
      org_id: session.orgId,
      matter_id: session.matterId,
      document_id: session.documentId,
      original_filename: session.originalFilename,
      mime_type: session.mimeType,
      file_size_bytes: session.fileSizeBytes,
      storage_bucket: session.storageBucket,
      storage_path: session.storagePath,
      status: session.status,
      checksum_sha256: session.checksumSha256,
      metadata: session.metadata,
      created_at: session.createdAt,
      updated_at: session.updatedAt,
    })),
  );

  await upsertRows(
    "ingestion_jobs",
    state.ingestionJobs.map((job) => ({
      id: job.id,
      org_id: job.orgId,
      matter_id: job.matterId,
      document_id: job.documentId,
      pipeline: job.pipeline,
      status: job.status,
      priority: job.priority,
      attempt_count: job.attemptCount,
      error_message: job.errorMessage,
      payload: job.payload,
      created_at: job.createdAt,
      started_at: job.startedAt,
      completed_at: job.completedAt,
    })),
  );

  await upsertRows(
    "ingestion_job_steps",
    state.ingestionJobSteps.map((step) => ({
      id: step.id,
      ingestion_job_id: step.ingestionJobId,
      org_id: step.orgId,
      matter_id: step.matterId,
      document_id: step.documentId,
      step_key: step.stepKey,
      status: step.status,
      started_at: step.startedAt,
      completed_at: step.completedAt,
      details: step.details,
      error_message: step.errorMessage,
      created_at: step.createdAt,
    })),
  );

  await upsertRows(
    "document_artifacts",
    state.documentArtifacts.map((artifact) => ({
      id: artifact.id,
      org_id: artifact.orgId,
      matter_id: artifact.matterId,
      document_id: artifact.documentId,
      artifact_type: artifact.artifactType,
      status: artifact.status,
      version_number: artifact.versionNumber,
      text_content: artifact.textContent,
      metadata: artifact.metadata,
      source_job_id: artifact.sourceJobId,
      created_at: artifact.createdAt,
    })),
  );

  await upsertRows(
    "document_pages",
    state.documentPages.map((page) => ({
      id: page.id,
      org_id: page.orgId,
      matter_id: page.matterId,
      document_id: page.documentId,
      artifact_id: page.artifactId,
      page_number: page.pageNumber,
      extracted_text: page.extractedText,
      created_at: page.createdAt,
    })),
  );

  await upsertRows(
    "text_blocks",
    state.textBlocks.map((block) => ({
      id: block.id,
      org_id: block.orgId,
      matter_id: block.matterId,
      document_id: block.documentId,
      page_id: block.pageId,
      artifact_id: block.artifactId,
      block_type: block.blockType,
      block_index: block.blockIndex,
      text_content: block.textContent,
      token_count: block.tokenCount,
      char_start: block.charStart,
      char_end: block.charEnd,
      created_at: block.createdAt,
    })),
  );

  await upsertRows(
    "chunks",
    state.chunks.map((chunk) => ({
      id: chunk.id,
      org_id: chunk.orgId,
      matter_id: chunk.matterId,
      document_id: chunk.documentId,
      source_artifact_id: chunk.sourceArtifactId,
      chunk_index: chunk.chunkIndex,
      chunk_strategy: chunk.chunkStrategy,
      text_content: chunk.textContent,
      token_count: chunk.tokenCount,
      metadata: { textBlockIds: chunk.textBlockIds },
      created_at: chunk.createdAt,
    })),
  );

  await upsertRows(
    "chunk_text_blocks",
    state.chunks.flatMap((chunk) =>
      chunk.textBlockIds.map((textBlockId, index) => ({
        chunk_id: chunk.id,
        text_block_id: textBlockId,
        block_order: index,
      })),
    ),
    "chunk_id,text_block_id",
  );

  await upsertRows(
    "chunk_embeddings",
    state.chunkEmbeddings.map((embedding) => ({
      id: embedding.id,
      org_id: embedding.orgId,
      matter_id: embedding.matterId,
      chunk_id: embedding.chunkId,
      provider: embedding.provider,
      model: embedding.model,
      dimensions: embedding.dimensions,
      embedding: vectorLiteral(embedding.embedding),
      created_at: embedding.createdAt,
    })),
  );

  await upsertRows(
    "source_spans",
    state.sourceSpans.map((span) => ({
      id: span.id,
      org_id: span.orgId,
      matter_id: span.matterId,
      document_id: span.documentId,
      page_id: span.pageId,
      text_block_id: span.textBlockId,
      chunk_id: span.chunkId,
      label: span.label,
      quoted_text: span.quotedText,
      char_start: span.charStart,
      char_end: span.charEnd,
      created_at: span.createdAt,
    })),
  );

  await upsertRows(
    "citations",
    state.citations.map((citation) => ({
      id: citation.id,
      org_id: citation.orgId,
      matter_id: citation.matterId,
      document_id: citation.documentId,
      chunk_id: citation.chunkId,
      source_span_id: citation.sourceSpanId,
      citation_label: citation.citationLabel,
      citation_type: citation.citationType,
      created_at: citation.createdAt,
    })),
  );

  await upsertRows(
    "retrieval_runs",
    state.retrievalRuns.map((run) => ({
      id: run.id,
      org_id: run.orgId,
      matter_id: run.matterId,
      query_text: run.queryText,
      retrieval_mode: run.retrievalMode,
      provider: run.provider,
      model: run.model,
      top_k: run.topK,
      created_at: run.createdAt,
    })),
  );

  await upsertRows(
    "retrieval_results",
    state.retrievalResults.map((result) => ({
      retrieval_run_id: result.retrievalRunId,
      chunk_id: result.chunkId,
      rank: result.rank,
      lexical_score: result.lexicalScore,
      semantic_score: result.semanticScore,
      final_score: result.finalScore,
      selected_for_context: result.selectedForContext,
    })),
    "retrieval_run_id,chunk_id",
  );

  await upsertRows(
    "extracted_entities",
    state.extractedEntities.map((entity) => ({
      id: entity.id,
      org_id: entity.orgId,
      matter_id: entity.matterId,
      document_id: entity.documentId,
      source_span_id: entity.sourceSpanId,
      chunk_id: entity.chunkId,
      entity_type: entity.entityType,
      label: entity.label,
      normalized_label: entity.normalizedLabel,
      confidence: entity.confidence,
      metadata: entity.metadata,
      created_at: entity.createdAt,
    })),
  );

  await upsertRows(
    "canonical_entities",
    state.canonicalEntities.map((entity) => ({
      id: entity.id,
      org_id: entity.orgId,
      matter_id: entity.matterId,
      entity_type: entity.entityType,
      preferred_label: entity.preferredLabel,
      normalized_label: entity.normalizedLabel,
      confidence: entity.confidence,
      review_status: entity.reviewStatus,
      metadata: entity.metadata,
      created_at: entity.createdAt,
    })),
  );

  await upsertRows(
    "entity_aliases",
    state.entityAliases.map((alias) => ({
      id: alias.id,
      canonical_entity_id: alias.canonicalEntityId,
      extracted_entity_id: alias.extractedEntityId,
      alias: alias.alias,
      created_at: alias.createdAt,
    })),
  );

  await upsertRows(
    "entity_relationships",
    state.entityRelationships.map((relationship) => ({
      id: relationship.id,
      org_id: relationship.orgId,
      matter_id: relationship.matterId,
      subject_entity_id: relationship.subjectEntityId,
      object_entity_id: relationship.objectEntityId,
      relationship_type: relationship.relationshipType,
      confidence: relationship.confidence,
      evidence_span_id: relationship.evidenceSpanId,
      review_status: relationship.reviewStatus,
      metadata: relationship.metadata,
      created_at: relationship.createdAt,
    })),
  );

  await upsertRows(
    "extracted_events",
    state.extractedEvents.map((event) => ({
      id: event.id,
      org_id: event.orgId,
      matter_id: event.matterId,
      document_id: event.documentId,
      source_span_id: event.sourceSpanId,
      chunk_id: event.chunkId,
      event_type: event.eventType,
      label: event.label,
      event_date: event.eventDate,
      event_timestamp: event.eventTimestamp,
      confidence: event.confidence,
      metadata: event.metadata,
      created_at: event.createdAt,
    })),
  );

  await upsertRows(
    "matter_timeline_events",
    state.matterTimelineEvents.map((event) => ({
      id: event.id,
      org_id: event.orgId,
      matter_id: event.matterId,
      extracted_event_id: event.extractedEventId,
      title: event.title,
      event_date: event.eventDate,
      event_timestamp: event.eventTimestamp,
      chronology_order: event.chronologyOrder,
      confidence: event.confidence,
      review_status: event.reviewStatus,
      metadata: event.metadata,
      created_at: event.createdAt,
    })),
  );

  await upsertRows(
    "evidence_links",
    state.evidenceLinks.map((link) => ({
      id: link.id,
      org_id: link.orgId,
      matter_id: link.matterId,
      source_span_id: link.sourceSpanId,
      citation_id: link.citationId,
      extracted_entity_id: link.extractedEntityId,
      extracted_event_id: link.extractedEventId,
      link_type: link.linkType,
      confidence: link.confidence,
      metadata: link.metadata,
      created_at: link.createdAt,
    })),
  );

  await upsertRows(
    "graph_nodes",
    state.graphNodes.map((node) => ({
      id: node.id,
      org_id: node.orgId,
      matter_id: node.matterId,
      node_type: node.nodeType,
      label: node.label,
      source_entity_id: node.sourceEntityId,
      source_event_id: node.sourceEventId,
      source_document_id: node.sourceDocumentId,
      review_status: node.reviewStatus,
      metadata: node.metadata,
      created_at: node.createdAt,
    })),
  );

  await upsertRows(
    "graph_edges",
    state.graphEdges.map((edge) => ({
      id: edge.id,
      org_id: edge.orgId,
      matter_id: edge.matterId,
      from_node_id: edge.fromNodeId,
      to_node_id: edge.toNodeId,
      edge_type: edge.edgeType,
      confidence: edge.confidence,
      source_relationship_id: edge.sourceRelationshipId,
      source_timeline_event_id: edge.sourceTimelineEventId,
      review_status: edge.reviewStatus,
      metadata: edge.metadata,
      created_at: edge.createdAt,
    })),
  );
}
