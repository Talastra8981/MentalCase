import Link from "next/link";
import {
  createMatterAction,
  reviewCanonicalEntityAction,
  reviewEntityRelationshipAction,
  reviewTimelineEventAction,
  runRetrievalAction,
  uploadDocumentAction,
} from "@/app/actions";
import { getWorkspaceSnapshot } from "@/lib/platform/service";

function statusClassName(status: "candidate" | "approved" | "rejected"): string {
  return `review-badge review-${status}`;
}

type HomeProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function formatTimestamp(value: string): string {
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default async function Home({ searchParams }: HomeProps) {
  const params = searchParams ? await searchParams : undefined;
  const selectedMatterId = typeof params?.matter === "string" ? params.matter : undefined;
  const workspace = await getWorkspaceSnapshot(selectedMatterId);
  const canonicalEntityById = new Map(workspace.canonicalEntities.map((entity) => [entity.id, entity]));
  const graphHref = workspace.selectedMatter ? `/graph?matter=${encodeURIComponent(workspace.selectedMatter.id)}` : "/graph";

  return (
    <main className="shell">
      <section className="hero">
        <p className="eyebrow">Legal Intelligence Platform</p>
        <h1>Operate the evidence substrate before scaling the intelligence layer.</h1>
        <p className="lede">
          This workspace can now create matters, register documents, run a text-first ingestion
          pipeline, derive chunks and citations, and execute matter-scoped retrieval. OCR, binary
          parsing, and deeper legal intelligence layers still sit ahead in the roadmap.
        </p>
        <div className="hero-metrics">
          <article>
            <span>{workspace.metrics.matterCount}</span>
            <p>matters</p>
          </article>
          <article>
            <span>{workspace.metrics.documentCount}</span>
            <p>documents</p>
          </article>
          <article>
            <span>{workspace.metrics.chunkCount}</span>
            <p>chunks</p>
          </article>
          <article>
            <span>{workspace.metrics.citationCount}</span>
            <p>citations</p>
          </article>
          <article>
            <span>{workspace.metrics.entityCount}</span>
            <p>entities</p>
          </article>
          <article>
            <span>{workspace.metrics.timelineEventCount}</span>
            <p>timeline events</p>
          </article>
          <article>
            <span>{workspace.metrics.graphNodeCount}</span>
            <p>graph nodes</p>
          </article>
          <article>
            <span>{workspace.metrics.evidenceLinkCount}</span>
            <p>evidence links</p>
          </article>
        </div>
      </section>

      <section className="panel split-panel">
        <div>
          <div className="panel-header compact-header">
            <p className="eyebrow">Runtime</p>
            <h2>Current data source</h2>
          </div>
          <p className="status-pill">
            {workspace.dataSource.mode === "supabase-ready" ? "Supabase configured" : "Local fallback active"}
          </p>
          <p className="lede small-copy">Storage bucket target: {workspace.dataSource.storageBucket}</p>
          <ul className="checklist">
            {workspace.dataSource.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>
        <div>
          <div className="panel-header compact-header">
            <p className="eyebrow">Selected Matter</p>
            <h2>{workspace.selectedMatter?.name ?? "Create your first matter"}</h2>
          </div>
          <p className="lede small-copy">
            {workspace.selectedMatter
              ? `${workspace.selectedMatter.referenceCode} · ${workspace.selectedMatter.status} · created ${formatTimestamp(workspace.selectedMatter.createdAt)}`
              : "No matter exists yet, so document ingestion and retrieval are still idle."}
          </p>
          <div className="inline-actions">
            <Link className="ghost-link" href={graphHref}>
              Open graph review
            </Link>
          </div>
        </div>
      </section>

      <section className="workspace-grid">
        <section className="panel">
          <div className="panel-header compact-header">
            <p className="eyebrow">Phase 1A</p>
            <h2>Create matter</h2>
          </div>
          <form action={createMatterAction} className="stack-form">
            <label>
              <span>Matter name</span>
              <input name="name" placeholder="Acme v. Redwood" required />
            </label>
            <label>
              <span>Reference code</span>
              <input name="referenceCode" placeholder="ACME-001" required />
            </label>
            <button type="submit">Create matter</button>
          </form>
        </section>

        <section className="panel">
          <div className="panel-header compact-header">
            <p className="eyebrow">Phase 1A</p>
            <h2>Upload document</h2>
          </div>
          <form action={uploadDocumentAction} className="stack-form">
            <label>
              <span>Matter</span>
              <select name="matterId" defaultValue={workspace.selectedMatter?.id ?? ""} required>
                <option value="" disabled>
                  Select matter
                </option>
                {workspace.matters.map((matter) => (
                  <option key={matter.id} value={matter.id}>
                    {matter.referenceCode} · {matter.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Document title</span>
              <input name="title" placeholder="Witness Statement" required />
            </label>
            <label>
              <span>Document type</span>
              <input name="documentType" placeholder="deposition" required />
            </label>
            <label>
              <span>File</span>
              <input name="file" type="file" required />
            </label>
            <p className="field-note">
              Text files, PDFs, and images now ingest. PDFs attempt direct text extraction first and
              fall back to OCR when needed.
            </p>
            <button type="submit" disabled={workspace.matters.length === 0}>
              Ingest document
            </button>
          </form>
        </section>

        <section className="panel">
          <div className="panel-header compact-header">
            <p className="eyebrow">Phase 1B</p>
            <h2>Query retrieval</h2>
          </div>
          <form action={runRetrievalAction} className="stack-form">
            <input type="hidden" name="matterId" value={workspace.selectedMatter?.id ?? ""} />
            <label>
              <span>Search prompt</span>
              <textarea
                name="queryText"
                rows={4}
                placeholder="What does the witness say about the contract termination timeline?"
                required
              />
            </label>
            <button type="submit" disabled={!workspace.selectedMatter || workspace.metrics.chunkCount === 0}>
              Run hybrid retrieval
            </button>
          </form>
        </section>
      </section>

      <section className="panel">
        <div className="panel-header">
          <p className="eyebrow">Matter Index</p>
          <h2>Active matters</h2>
        </div>
        <div className="matter-list">
          {workspace.matters.length === 0 ? (
            <p className="empty-state">No matters exist yet.</p>
          ) : (
            workspace.matters.map((matter) => (
              <a className="matter-card" href={`/?matter=${matter.id}`} key={matter.id}>
                <p className="layer-name">{matter.referenceCode}</p>
                <h3>{matter.name}</h3>
                <p>{matter.status}</p>
              </a>
            ))
          )}
        </div>
      </section>

      <section className="workspace-grid two-up">
        <section className="panel">
          <div className="panel-header compact-header">
            <p className="eyebrow">Documents</p>
            <h2>Ingestion queue</h2>
          </div>
          <div className="table-like">
            {workspace.documents.length === 0 ? (
              <p className="empty-state">No documents for the selected matter yet.</p>
            ) : (
              workspace.documents.map((document) => {
                const session = workspace.uploadSessions.find((candidate) => candidate.documentId === document.id);
                const job = workspace.ingestionJobs.find((candidate) => candidate.documentId === document.id);

                return (
                  <article className="record" key={document.id}>
                    <div>
                      <h3>{document.title}</h3>
                      <p>
                        {document.documentType} · {document.ingestionStatus} · {document.fileSizeBytes} bytes
                      </p>
                    </div>
                    <div className="record-meta">
                      <span>{session?.originalFilename ?? "no file"}</span>
                      <span>{job?.status ?? "no job"}</span>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-header compact-header">
            <p className="eyebrow">Worker Lineage</p>
            <h2>Latest ingestion steps</h2>
          </div>
          <div className="table-like">
            {workspace.ingestionJobSteps.length === 0 ? (
              <p className="empty-state">No ingestion job steps recorded yet.</p>
            ) : (
              workspace.ingestionJobSteps.slice(0, 10).map((step) => (
                <article className="record" key={step.id}>
                  <div>
                    <h3>{step.stepKey}</h3>
                    <p>{step.status}</p>
                  </div>
                  <div className="record-meta">
                    <span>{step.startedAt ? formatTimestamp(step.startedAt) : "not started"}</span>
                    <span>{step.errorMessage ?? "ok"}</span>
                  </div>
                </article>
              ))
            )}
          </div>
        </section>
      </section>

      <section className="panel">
        <div className="panel-header compact-header">
          <p className="eyebrow">Retrieval</p>
          <h2>Latest run</h2>
        </div>
        {workspace.latestRetrievalRun ? (
          <div className="retrieval-run">
            <p className="lede small-copy">
              {workspace.latestRetrievalRun.retrievalMode} retrieval for “{workspace.latestRetrievalRun.queryText}”
              run at {formatTimestamp(workspace.latestRetrievalRun.createdAt)}.
            </p>
            <div className="table-like">
              {workspace.latestRetrievalRun.results.map((result) => (
                <article className="record retrieval-record" key={`${workspace.latestRetrievalRun?.id}-${result.rank}`}>
                  <div>
                    <h3>
                      #{result.rank} · {result.documentTitle}
                    </h3>
                    <p>{result.excerpt}</p>
                  </div>
                  <div className="record-meta align-left">
                    <span>score {result.finalScore.toFixed(4)}</span>
                    <span>{result.citations.join(" · ")}</span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        ) : (
          <p className="empty-state">Run retrieval after at least one text document has been ingested.</p>
        )}
      </section>

      <section className="workspace-grid two-up">
        <section className="panel">
          <div className="panel-header compact-header">
            <p className="eyebrow">Entities</p>
            <h2>Canonical matter entities</h2>
          </div>
          <div className="table-like">
            {workspace.canonicalEntities.length === 0 ? (
              <p className="empty-state">No entities extracted yet.</p>
            ) : (
              workspace.canonicalEntities.slice(0, 12).map((entity) => (
                <article className="record" key={entity.id}>
                  <div>
                    <h3>{entity.preferredLabel}</h3>
                    <p>{entity.entityType}</p>
                  </div>
                  <div className="record-meta">
                    <span className={statusClassName(entity.reviewStatus)}>{entity.reviewStatus}</span>
                    <span>confidence {entity.confidence.toFixed(2)}</span>
                    <span>{entity.normalizedLabel}</span>
                  </div>
                  <form action={reviewCanonicalEntityAction} className="review-form">
                    <input type="hidden" name="matterId" value={workspace.selectedMatter?.id ?? ""} />
                    <input type="hidden" name="entityId" value={entity.id} />
                    <button type="submit" name="reviewStatus" value="approved">
                      Approve
                    </button>
                    <button type="submit" name="reviewStatus" value="rejected">
                      Reject
                    </button>
                  </form>
                </article>
              ))
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-header compact-header">
            <p className="eyebrow">Timeline</p>
            <h2>Chronology candidates</h2>
          </div>
          <div className="table-like">
            {workspace.timelineEvents.length === 0 ? (
              <p className="empty-state">No timeline events extracted yet.</p>
            ) : (
              workspace.timelineEvents.slice(0, 12).map((event) => (
                <article className="record" key={event.id}>
                  <div>
                    <h3>{event.title}</h3>
                    <p>{event.metadata.eventType ?? event.reviewStatus}</p>
                  </div>
                  <div className="record-meta">
                    <span className={statusClassName(event.reviewStatus)}>{event.reviewStatus}</span>
                    <span>{event.eventDate ?? "undated"}</span>
                    <span>order {event.chronologyOrder ?? "n/a"}</span>
                  </div>
                  <form action={reviewTimelineEventAction} className="review-form">
                    <input type="hidden" name="matterId" value={workspace.selectedMatter?.id ?? ""} />
                    <input type="hidden" name="timelineEventId" value={event.id} />
                    <button type="submit" name="reviewStatus" value="approved">
                      Approve
                    </button>
                    <button type="submit" name="reviewStatus" value="rejected">
                      Reject
                    </button>
                  </form>
                </article>
              ))
            )}
          </div>
        </section>
      </section>

      <section className="workspace-grid two-up">
        <section className="panel">
          <div className="panel-header compact-header">
            <p className="eyebrow">Relationships</p>
            <h2>Entity relationship candidates</h2>
          </div>
          <div className="table-like">
            {workspace.entityRelationships.length === 0 ? (
              <p className="empty-state">No entity relationships extracted yet.</p>
            ) : (
              workspace.entityRelationships.slice(0, 12).map((relationship) => (
                <article className="record" key={relationship.id}>
                  <div>
                    <h3>{relationship.relationshipType}</h3>
                    <p>
                      {canonicalEntityById.get(relationship.subjectEntityId)?.preferredLabel ?? "Unknown entity"} → {" "}
                      {canonicalEntityById.get(relationship.objectEntityId)?.preferredLabel ?? "Unknown entity"}
                    </p>
                  </div>
                  <div className="record-meta">
                    <span className={statusClassName(relationship.reviewStatus)}>{relationship.reviewStatus}</span>
                    <span>confidence {relationship.confidence.toFixed(2)}</span>
                  </div>
                  <form action={reviewEntityRelationshipAction} className="review-form">
                    <input type="hidden" name="matterId" value={workspace.selectedMatter?.id ?? ""} />
                    <input type="hidden" name="relationshipId" value={relationship.id} />
                    <button type="submit" name="reviewStatus" value="approved">
                      Approve
                    </button>
                    <button type="submit" name="reviewStatus" value="rejected">
                      Reject
                    </button>
                  </form>
                </article>
              ))
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-header compact-header">
            <p className="eyebrow">Graph</p>
            <h2>Projection summary</h2>
          </div>
          <div className="table-like">
            <article className="record summary-record">
              <div>
                <h3>{workspace.metrics.graphNodeCount} nodes</h3>
                <p>{workspace.metrics.graphEdgeCount} edges projected for the selected matter</p>
              </div>
            </article>
            <article className="record summary-record">
              <div>
                <h3>{workspace.metrics.evidenceLinkCount} evidence links</h3>
                <p>{workspace.metrics.relationshipCount} relationship candidates linked into graph review</p>
              </div>
            </article>
            <article className="record summary-record">
              <div>
                <h3>Analyst view</h3>
                <p>Open the dedicated graph review surface for node, edge, and evidence rollups.</p>
              </div>
              <div className="inline-actions">
                <Link className="ghost-link" href={graphHref}>
                  Review graph workspace
                </Link>
              </div>
            </article>
            {workspace.graphNodes.slice(0, 4).map((node) => (
              <article className="record" key={node.id}>
                <div>
                  <h3>{node.label}</h3>
                  <p>{node.nodeType}</p>
                </div>
                <div className="record-meta">
                  <span className={statusClassName(node.reviewStatus)}>{node.reviewStatus}</span>
                </div>
              </article>
            ))}
          </div>
        </section>
      </section>
    </main>
  );
}
