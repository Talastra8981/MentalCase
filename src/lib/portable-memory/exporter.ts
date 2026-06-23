import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { readPlatformState } from "@/lib/platform/store";
import {
  portableMemoryPackageFormatVersion,
  portableMemorySchemaVersion,
  validatePortableMemoryPackage,
  type PortableMemoryPackage,
  type PortableMemoryPackageClass,
} from "@/lib/portable-memory/schema";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { PlatformMode, PlatformState } from "@/lib/platform/types";

const exportDirectory = path.join(process.cwd(), ".data", "exports");

export type ExportPortableMemoryPackageInput = {
  matterReferenceCode: string;
  exportedBy?: string;
  exporterVersion?: string;
  packageClass?: PortableMemoryPackageClass;
  sourceTag?: string | null;
  sourceCommitSha?: string | null;
};

export type ExportPortableMemoryPackageResult = {
  outputPath: string;
  packageData: PortableMemoryPackage;
};

export async function exportPortableMemoryPackage(
  input: ExportPortableMemoryPackageInput,
): Promise<ExportPortableMemoryPackageResult> {
  const state = await readPlatformState();
  const matter = state.matters.find((candidate) => candidate.referenceCode === input.matterReferenceCode);

  if (!matter) {
    throw new Error(`Matter with reference code ${input.matterReferenceCode} was not found.`);
  }

  if (!isSyntheticDemoMatter(matter.referenceCode, matter.name)) {
    throw new Error(`Matter ${matter.referenceCode} is not marked as synthetic/demo and will not be exported in this slice.`);
  }

  const documents = state.documents.filter((document) => document.matterId === matter.id);
  const chunks = state.chunks.filter((chunk) => chunk.matterId === matter.id);
  const citations = state.citations.filter((citation) => citation.matterId === matter.id);
  const canonicalEntities = state.canonicalEntities.filter((entity) => entity.matterId === matter.id);
  const entityRelationships = state.entityRelationships.filter((relationship) => relationship.matterId === matter.id);
  const timelineEvents = state.matterTimelineEvents.filter((event) => event.matterId === matter.id);
  const graphNodes = state.graphNodes.filter((node) => node.matterId === matter.id);
  const graphEdges = state.graphEdges.filter((edge) => edge.matterId === matter.id);
  const evidenceLinks = state.evidenceLinks.filter((link) => link.matterId === matter.id);

  const exportTimestamp = new Date().toISOString();
  const sourceRuntimeMode: PlatformMode = isSupabaseConfigured() ? "supabase-ready" : "local-fallback";

  const packageDataBase: Omit<PortableMemoryPackage, "manifest"> & {
    manifestBase: Omit<PortableMemoryPackage["manifest"], "packageId">;
  } = {
    manifestBase: {
      packageFormatVersion: portableMemoryPackageFormatVersion,
      memorySchemaVersion: portableMemorySchemaVersion,
      packageClass: input.packageClass ?? "full-memory-package",
      exportTimestamp,
      exportedBy: input.exportedBy ?? "portable-memory-exporter",
      sourceRuntimeMode,
      sourceMatterId: matter.id,
      sourceMatterReferenceCode: matter.referenceCode,
      sourceMatterName: matter.name,
      sourceOrganizationId: matter.orgId,
      dataClassification: "synthetic-demo",
      attachmentPolicy: "references-only",
      snapshotMetrics: {
        documentCount: documents.length,
        chunkCount: chunks.length,
        citationCount: citations.length,
        entityCount: canonicalEntities.length,
        relationshipCount: entityRelationships.length,
        timelineEventCount: timelineEvents.length,
        graphNodeCount: graphNodes.length,
        graphEdgeCount: graphEdges.length,
        evidenceLinkCount: evidenceLinks.length,
      },
    },
    provenance: {
      exportedAt: exportTimestamp,
      exporterVersion: input.exporterVersion ?? "phase2a-exporter-slice-2",
      sourceTag: input.sourceTag ?? null,
      sourceCommitSha: input.sourceCommitSha ?? null,
      reviewStateIncluded: canonicalEntities.some((entity) => entity.reviewStatus !== "candidate")
        || entityRelationships.some((relationship) => relationship.reviewStatus !== "candidate")
        || timelineEvents.some((event) => event.reviewStatus !== "candidate"),
      syntheticDataOnly: true,
      notes: [
        "Synthetic demo matter export only.",
        "Portable memory exporter slice 2 does not include importer behavior.",
      ],
    },
    payload: {
      matter,
      documents,
      chunks,
      citations,
      canonicalEntities,
      entityRelationships,
      timelineEvents,
      graphNodes,
      graphEdges,
      evidenceLinks,
    },
  };

  const packageId = createPackageId(packageDataBase);
  const packageData: PortableMemoryPackage = {
    manifest: {
      packageId,
      ...packageDataBase.manifestBase,
    },
    provenance: packageDataBase.provenance,
    payload: packageDataBase.payload,
  };

  const validation = validatePortableMemoryPackage(packageData);
  if (!validation.valid) {
    throw new Error(`Portable memory package validation failed: ${validation.errors.join(" ")}`);
  }

  await mkdir(exportDirectory, { recursive: true });
  const fileName = `${sanitizeForFileName(matter.referenceCode)}-${sourceRuntimeMode}-${exportTimestamp.replace(/[:.]/g, "-")}.portable-memory.json`;
  const outputPath = path.join(exportDirectory, fileName);
  await writeFile(outputPath, JSON.stringify(packageData, null, 2), "utf8");

  return {
    outputPath,
    packageData,
  };
}

function createPackageId(value: {
  manifestBase: Record<string, unknown>;
  provenance: Record<string, unknown>;
  payload: Record<string, unknown>;
}): string {
  const digest = createHash("sha256")
    .update(JSON.stringify(value))
    .digest("hex")
    .slice(0, 16);

  return `pkg_${digest}`;
}

function sanitizeForFileName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9.-]+/g, "-");
}

function isSyntheticDemoMatter(referenceCode: string, name: string): boolean {
  const normalizedReferenceCode = referenceCode.toUpperCase();
  const normalizedName = name.toLowerCase();
  return normalizedReferenceCode.startsWith("DEMO-") || normalizedName.includes("demo");
}