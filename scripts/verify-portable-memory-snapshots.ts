import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { exportPortableMemoryPackage } from "@/lib/portable-memory/exporter";
import { getWorkspaceSnapshot } from "@/lib/platform/service";
import {
  createPortableMemorySnapshot,
  listPortableMemorySnapshots,
  restorePortableMemorySnapshot,
} from "@/lib/portable-memory/snapshots";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

loadEnvFile(path.join(__dirname, "..", ".env.local"));

async function main() {
  const candidates = isSupabaseConfigured()
    ? ["DEMO-MEMORY-HOSTED", "DEMO-SEED-001", "DEMO-MEMORY-LOCAL"]
    : ["DEMO-MEMORY-LOCAL", "DEMO-SEED-001"];

  const matterReferenceCode = await resolveSnapshotMatter(candidates);

  const firstSnapshot = await createPortableMemorySnapshot({
    matterReferenceCode,
    createdBy: "verify-portable-memory-snapshots",
    exporterVersion: "phase2a-snapshots-slice-5",
    sourceTag: "memory-engine-mvp-v1",
    notes: ["Snapshot verification fixture 1."],
  });

  const secondSnapshot = await createPortableMemorySnapshot({
    matterReferenceCode,
    createdBy: "verify-portable-memory-snapshots",
    exporterVersion: "phase2a-snapshots-slice-5",
    sourceTag: "memory-engine-mvp-v1",
    notes: ["Snapshot verification fixture 2."],
  });

  const snapshots = await listPortableMemorySnapshots(matterReferenceCode);
  if (snapshots.length < 2) {
    throw new Error("Expected at least two snapshots for snapshot verification.");
  }

  if (snapshots[0].snapshotVersion !== secondSnapshot.snapshotRecord.snapshotVersion) {
    throw new Error("Latest snapshot version did not match the second created snapshot.");
  }

  const exportedFromSnapshot = await exportPortableMemoryPackage({
    matterReferenceCode,
    snapshotId: firstSnapshot.snapshotRecord.snapshotId,
  });

  if (exportedFromSnapshot.packageData.manifest.packageId !== firstSnapshot.snapshotRecord.packageData.manifest.packageId) {
    throw new Error("Export from specific snapshot did not preserve snapshot package contents.");
  }

  const restored = await restorePortableMemorySnapshot({
    snapshotId: firstSnapshot.snapshotRecord.snapshotId,
    targetMatterReferenceCode: "DEMO-MEMORY-SNAPSHOT-RESTORE",
    targetMatterName: "Demo Memory Snapshot Restore Matter",
    resetExistingMatter: true,
    importedBy: "verify-portable-memory-snapshots",
    importerVersion: "phase2a-snapshots-slice-5",
  });

  const snapshot = await getWorkspaceSnapshot(restored.targetMatterId);
  const expected = firstSnapshot.snapshotRecord.packageData.manifest.snapshotMetrics;

  assertEqual(snapshot.documents.length, expected.documentCount, "document count");
  assertEqual(snapshot.metrics.chunkCount, expected.chunkCount, "chunk count");
  assertEqual(snapshot.metrics.citationCount, expected.citationCount, "citation count");
  assertEqual(snapshot.metrics.entityCount, expected.entityCount, "entity count");
  assertEqual(snapshot.metrics.relationshipCount, expected.relationshipCount, "relationship count");
  assertEqual(snapshot.metrics.timelineEventCount, expected.timelineEventCount, "timeline event count");
  assertEqual(snapshot.metrics.graphNodeCount, expected.graphNodeCount, "graph node count");
  assertEqual(snapshot.metrics.graphEdgeCount, expected.graphEdgeCount, "graph edge count");
  assertEqual(snapshot.metrics.evidenceLinkCount, expected.evidenceLinkCount, "evidence link count");

  console.log(
    JSON.stringify(
      {
        matterReferenceCode,
        snapshotCount: snapshots.length,
        snapshotVersions: snapshots.slice(0, 2).map((record) => ({
          snapshotId: record.snapshotId,
          snapshotVersion: record.snapshotVersion,
          snapshotTimestamp: record.snapshotTimestamp,
          snapshotProvenance: record.snapshotProvenance,
        })),
        exportedSnapshotPackageId: exportedFromSnapshot.packageData.manifest.packageId,
        restoredTargetMatterReferenceCode: restored.targetMatterReferenceCode,
        restoredSnapshotId: restored.snapshotRecord.snapshotId,
        restoredSnapshotTimestamp: restored.snapshotRecord.snapshotTimestamp,
        restoredMetrics: {
          documentCount: snapshot.documents.length,
          chunkCount: snapshot.metrics.chunkCount,
          citationCount: snapshot.metrics.citationCount,
          entityCount: snapshot.metrics.entityCount,
          relationshipCount: snapshot.metrics.relationshipCount,
          timelineEventCount: snapshot.metrics.timelineEventCount,
          graphNodeCount: snapshot.metrics.graphNodeCount,
          graphEdgeCount: snapshot.metrics.graphEdgeCount,
          evidenceLinkCount: snapshot.metrics.evidenceLinkCount,
        },
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  process.exitCode = 1;
});

async function resolveSnapshotMatter(candidates: string[]): Promise<string> {
  for (const candidate of candidates) {
    try {
      await exportPortableMemoryPackage({ matterReferenceCode: candidate });
      return candidate;
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes("was not found")) {
        throw error;
      }
    }
  }

  throw new Error("No synthetic demo matter was available for snapshot verification.");
}

function assertEqual(actual: number, expected: number, label: string): void {
  if (actual !== expected) {
    throw new Error(`Expected ${label} ${expected}, received ${actual}.`);
  }
}

function loadEnvFile(filePath: string) {
  const content = readFileSync(filePath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    if (!line || line.trim().startsWith("#")) {
      continue;
    }

    const separatorIndex = line.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }

    const key = line.slice(0, separatorIndex).trim();
    const value = line.slice(separatorIndex + 1);
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}