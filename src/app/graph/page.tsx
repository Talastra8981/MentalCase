import Link from "next/link";
import { GraphVisualization } from "@/components/graph-visualization";
import { getWorkspaceSnapshot } from "@/lib/platform/service";

type GraphPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function formatTimestamp(value: string): string {
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function statusClassName(status: "candidate" | "approved" | "rejected"): string {
  return `review-badge review-${status}`;
}

export default async function GraphPage({ searchParams }: GraphPageProps) {
  const params = searchParams ? await searchParams : undefined;
  const selectedMatterId = typeof params?.matter === "string" ? params.matter : undefined;
  const workspace = await getWorkspaceSnapshot(selectedMatterId);
  const backHref = workspace.selectedMatter ? `/?matter=${encodeURIComponent(workspace.selectedMatter.id)}` : "/";
  const graphNodesById = new Map(workspace.graphNodes.map((node) => [node.id, node]));
  const edgeTypeCounts = new Map<string, number>();
  const evidenceTypeCounts = new Map<string, number>();
  const nodeTypeCounts = new Map<string, number>();

  workspace.graphEdges.forEach((edge) => {
    edgeTypeCounts.set(edge.edgeType, (edgeTypeCounts.get(edge.edgeType) ?? 0) + 1);
  });

  workspace.evidenceLinks.forEach((link) => {
    evidenceTypeCounts.set(link.linkType, (evidenceTypeCounts.get(link.linkType) ?? 0) + 1);
  });

  workspace.graphNodes.forEach((node) => {
    nodeTypeCounts.set(node.nodeType, (nodeTypeCounts.get(node.nodeType) ?? 0) + 1);
  });

  return (
    <main className="shell">
      <section className="hero">
        <p className="eyebrow">Graph Review</p>
        <h1>Review the matter graph as evidence-linked structure, not raw extraction output.</h1>
        <p className="lede">
          This view projects entities, documents, events, and their edges into a reviewable graph slice so an analyst can
          validate what the platform believes before downstream drafting and copilot workflows consume it.
        </p>
        <div className="hero-metrics">
          <article>
            <span>{workspace.metrics.graphNodeCount}</span>
            <p>nodes</p>
          </article>
          <article>
            <span>{workspace.metrics.graphEdgeCount}</span>
            <p>edges</p>
          </article>
          <article>
            <span>{workspace.metrics.evidenceLinkCount}</span>
            <p>evidence links</p>
          </article>
          <article>
            <span>{workspace.metrics.relationshipCount}</span>
            <p>relationship candidates</p>
          </article>
        </div>
      </section>

      <section className="panel split-panel">
        <div>
          <div className="panel-header compact-header">
            <p className="eyebrow">Matter</p>
            <h2>{workspace.selectedMatter?.name ?? "No selected matter"}</h2>
          </div>
          <p className="lede small-copy">
            {workspace.selectedMatter
              ? `${workspace.selectedMatter.referenceCode} · ${workspace.selectedMatter.status} · created ${formatTimestamp(workspace.selectedMatter.createdAt)}`
              : "Select or create a matter in the main workspace to populate graph review."}
          </p>
          <div className="inline-actions">
            <Link className="ghost-link" href={backHref}>
              Back to workspace
            </Link>
          </div>
        </div>
        <div>
          <div className="panel-header compact-header">
            <p className="eyebrow">Rollup</p>
            <h2>Graph composition</h2>
          </div>
          <div className="chip-row">
            {[...nodeTypeCounts.entries()].map(([nodeType, count]) => (
              <span className="meta-chip" key={nodeType}>
                {nodeType} · {count}
              </span>
            ))}
          </div>
          <div className="chip-row">
            {[...edgeTypeCounts.entries()].slice(0, 6).map(([edgeType, count]) => (
              <span className="meta-chip" key={edgeType}>
                {edgeType} · {count}
              </span>
            ))}
          </div>
        </div>
      </section>

      <section className="workspace-grid two-up">
        <section className="panel span-full">
          <div className="panel-header compact-header">
            <p className="eyebrow">Visualization</p>
            <h2>Interactive matter graph</h2>
          </div>
          {workspace.graphNodes.length === 0 ? (
            <p className="empty-state">No graph data exists yet for the selected matter.</p>
          ) : (
            <GraphVisualization
              nodes={workspace.graphNodes}
              edges={workspace.graphEdges}
              evidenceLinks={workspace.evidenceLinks}
            />
          )}
        </section>

        <section className="panel">
          <div className="panel-header compact-header">
            <p className="eyebrow">Nodes</p>
            <h2>Projected graph nodes</h2>
          </div>
          <div className="table-like">
            {workspace.graphNodes.length === 0 ? (
              <p className="empty-state">No graph nodes exist for the selected matter yet.</p>
            ) : (
              workspace.graphNodes.slice(0, 20).map((node) => (
                <article className="record" key={node.id}>
                  <div>
                    <h3>{node.label}</h3>
                    <p>{node.nodeType}</p>
                  </div>
                  <div className="record-meta">
                    <span className={statusClassName(node.reviewStatus)}>{node.reviewStatus}</span>
                    <span>{node.metadata.entityType ?? node.metadata.eventDate ?? node.metadata.documentType ?? "linked"}</span>
                  </div>
                </article>
              ))
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-header compact-header">
            <p className="eyebrow">Edges</p>
            <h2>Projected graph edges</h2>
          </div>
          <div className="table-like">
            {workspace.graphEdges.length === 0 ? (
              <p className="empty-state">No graph edges exist for the selected matter yet.</p>
            ) : (
              workspace.graphEdges.slice(0, 20).map((edge) => (
                <article className="record" key={edge.id}>
                  <div>
                    <h3>{edge.edgeType}</h3>
                    <p>
                      {graphNodesById.get(edge.fromNodeId)?.label ?? "Unknown node"} → {" "}
                      {graphNodesById.get(edge.toNodeId)?.label ?? "Unknown node"}
                    </p>
                  </div>
                  <div className="record-meta">
                    <span className={statusClassName(edge.reviewStatus)}>{edge.reviewStatus}</span>
                    <span>confidence {edge.confidence.toFixed(2)}</span>
                  </div>
                </article>
              ))
            )}
          </div>
        </section>
      </section>

      <section className="workspace-grid two-up">
        <section className="panel">
          <div className="panel-header compact-header">
            <p className="eyebrow">Evidence</p>
            <h2>Evidence link rollup</h2>
          </div>
          <div className="table-like">
            {[...evidenceTypeCounts.entries()].length === 0 ? (
              <p className="empty-state">No evidence links exist for the selected matter yet.</p>
            ) : (
              [...evidenceTypeCounts.entries()].map(([linkType, count]) => (
                <article className="record summary-record" key={linkType}>
                  <div>
                    <h3>{linkType}</h3>
                    <p>{count} links projected from ingestion evidence</p>
                  </div>
                </article>
              ))
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-header compact-header">
            <p className="eyebrow">Status</p>
            <h2>Review posture</h2>
          </div>
          <div className="table-like">
            <article className="record summary-record">
              <div>
                <h3>{workspace.canonicalEntities.filter((entity) => entity.reviewStatus === "approved").length} approved entities</h3>
                <p>{workspace.canonicalEntities.filter((entity) => entity.reviewStatus === "candidate").length} entities still need review</p>
              </div>
            </article>
            <article className="record summary-record">
              <div>
                <h3>{workspace.entityRelationships.filter((relationship) => relationship.reviewStatus === "approved").length} approved relationships</h3>
                <p>{workspace.timelineEvents.filter((event) => event.reviewStatus === "candidate").length} timeline events still need review</p>
              </div>
            </article>
          </div>
        </section>
      </section>
    </main>
  );
}