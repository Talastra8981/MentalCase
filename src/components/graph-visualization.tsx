"use client";

import { useMemo, useState } from "react";
import type { EvidenceLinkRecord, GraphEdgeRecord, GraphNodeRecord } from "@/lib/platform/types";

type GraphVisualizationProps = {
  nodes: GraphNodeRecord[];
  edges: GraphEdgeRecord[];
  evidenceLinks: EvidenceLinkRecord[];
};

type PositionedNode = GraphNodeRecord & {
  x: number;
  y: number;
};

const nodeTypeOrder: GraphNodeRecord["nodeType"][] = ["matter", "document", "entity", "event"];
const nodeTypeColor: Record<GraphNodeRecord["nodeType"], string> = {
  matter: "#9d3c23",
  document: "#316b83",
  entity: "#447a46",
  event: "#8b5a18",
};

export function GraphVisualization({ nodes, edges, evidenceLinks }: GraphVisualizationProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  const { positionedNodes, nodeMap, relatedNodeIds, relatedEdgeIds, selectedEvidenceCount } = useMemo(() => {
    const width = 960;
    const height = 620;
    const centerX = width / 2;
    const centerY = height / 2;
    const baseRadius = 86;
    const radiusStep = 88;

    const nodesByType = new Map<GraphNodeRecord["nodeType"], GraphNodeRecord[]>();
    nodeTypeOrder.forEach((nodeType) => nodesByType.set(nodeType, []));
    nodes.forEach((node) => {
      const bucket = nodesByType.get(node.nodeType) ?? [];
      bucket.push(node);
      nodesByType.set(node.nodeType, bucket);
    });

    const positionedNodes: PositionedNode[] = [];
    nodeTypeOrder.forEach((nodeType, typeIndex) => {
      const bucket = nodesByType.get(nodeType) ?? [];
      const radius = baseRadius + radiusStep * typeIndex;
      bucket.forEach((node, index) => {
        const angle = bucket.length === 1 ? -Math.PI / 2 : (-Math.PI / 2) + (index / bucket.length) * Math.PI * 2;
        positionedNodes.push({
          ...node,
          x: centerX + Math.cos(angle) * radius,
          y: centerY + Math.sin(angle) * radius,
        });
      });
    });

    const nodeMap = new Map(positionedNodes.map((node) => [node.id, node]));
    const relatedNodeIds = new Set<string>();
    const relatedEdgeIds = new Set<string>();

    if (selectedNodeId) {
      relatedNodeIds.add(selectedNodeId);
      edges.forEach((edge) => {
        if (edge.fromNodeId === selectedNodeId || edge.toNodeId === selectedNodeId) {
          relatedNodeIds.add(edge.fromNodeId);
          relatedNodeIds.add(edge.toNodeId);
          relatedEdgeIds.add(edge.id);
        }
      });
    }

    if (selectedEdgeId) {
      const edge = edges.find((candidate) => candidate.id === selectedEdgeId);
      if (edge) {
        relatedNodeIds.add(edge.fromNodeId);
        relatedNodeIds.add(edge.toNodeId);
        relatedEdgeIds.add(edge.id);
      }
    }

    const selectedEvidenceCount = selectedEdgeId
      ? evidenceLinks.filter((link) => link.linkType === "relationship_evidence" || link.linkType === "timeline_evidence").length
      : selectedNodeId
        ? evidenceLinks.filter((link) => link.linkType === "entity_evidence" || link.linkType === "event_evidence").length
        : 0;

    return { positionedNodes, nodeMap, relatedNodeIds, relatedEdgeIds, selectedEvidenceCount };
  }, [edges, evidenceLinks, nodes, selectedEdgeId, selectedNodeId]);

  const selectedNode = selectedNodeId ? nodeMap.get(selectedNodeId) ?? null : null;
  const selectedEdge = selectedEdgeId ? edges.find((edge) => edge.id === selectedEdgeId) ?? null : null;

  return (
    <div className="graph-visualization-shell">
      <div className="graph-canvas-frame">
        <svg className="graph-canvas" viewBox="0 0 960 620" role="img" aria-label="Matter graph visualization">
          <defs>
            <marker id="graph-arrow" markerWidth="10" markerHeight="10" refX="7" refY="3" orient="auto">
              <path d="M0,0 L0,6 L8,3 z" fill="rgba(31, 26, 23, 0.45)" />
            </marker>
          </defs>
          {edges.map((edge) => {
            const from = nodeMap.get(edge.fromNodeId);
            const to = nodeMap.get(edge.toNodeId);
            if (!from || !to) {
              return null;
            }

            const isHighlighted = selectedNodeId || selectedEdgeId ? relatedEdgeIds.has(edge.id) : true;
            const isSelected = selectedEdgeId === edge.id;

            return (
              <g key={edge.id} onClick={() => { setSelectedEdgeId(edge.id); setSelectedNodeId(null); }}>
                <line
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke={isSelected ? "#9d3c23" : "rgba(31, 26, 23, 0.35)"}
                  strokeWidth={isSelected ? 3.6 : isHighlighted ? 2.4 : 1.2}
                  strokeOpacity={isHighlighted ? 1 : 0.2}
                  markerEnd="url(#graph-arrow)"
                />
              </g>
            );
          })}
          {positionedNodes.map((node) => {
            const isHighlighted = selectedNodeId || selectedEdgeId ? relatedNodeIds.has(node.id) : true;
            const isSelected = selectedNodeId === node.id;
            return (
              <g key={node.id} transform={`translate(${node.x}, ${node.y})`} onClick={() => { setSelectedNodeId(node.id); setSelectedEdgeId(null); }}>
                <circle
                  r={node.nodeType === "matter" ? 24 : 18}
                  fill={nodeTypeColor[node.nodeType]}
                  fillOpacity={isHighlighted ? 0.92 : 0.24}
                  stroke={isSelected ? "#1f1a17" : "rgba(31, 26, 23, 0.18)"}
                  strokeWidth={isSelected ? 3 : 1.5}
                />
                <text className="graph-node-label" dy={node.nodeType === "matter" ? 42 : 34} textAnchor="middle">
                  {truncateLabel(node.label)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="graph-inspector-grid">
        <article className="record summary-record">
          <div>
            <h3>{selectedNode ? selectedNode.label : selectedEdge ? selectedEdge.edgeType : "Interactive graph"}</h3>
            <p>
              {selectedNode
                ? `${selectedNode.nodeType} · ${selectedNode.reviewStatus}`
                : selectedEdge
                  ? `${selectedEdge.edgeType} · ${selectedEdge.reviewStatus} · confidence ${selectedEdge.confidence.toFixed(2)}`
                  : "Select a node or edge to highlight its local neighborhood and inspect the projected relationship structure."}
            </p>
          </div>
        </article>
        <article className="record summary-record">
          <div>
            <h3>{selectedEvidenceCount} related evidence links</h3>
            <p>{selectedNode || selectedEdge ? "The selection is highlighting the graph neighborhood in the canvas." : "No node or edge is selected yet."}</p>
          </div>
        </article>
      </div>
    </div>
  );
}

function truncateLabel(value: string): string {
  return value.length > 24 ? `${value.slice(0, 21)}...` : value;
}