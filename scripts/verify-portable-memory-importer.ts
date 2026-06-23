import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { exportPortableMemoryPackage } from "@/lib/portable-memory/exporter";
import { importPortableMemoryPackage } from "@/lib/portable-memory/importer";
import { getWorkspaceSnapshot } from "@/lib/platform/service";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

loadEnvFile(path.join(__dirname, "..", ".env.local"));

async function main() {
  const candidates = isSupabaseConfigured()
    ? ["DEMO-MEMORY-HOSTED", "DEMO-SEED-001", "DEMO-MEMORY-LOCAL"]
    : ["DEMO-MEMORY-LOCAL", "DEMO-SEED-001"];

  let exported: Awaited<ReturnType<typeof exportPortableMemoryPackage>> | null = null;
  for (const matterReferenceCode of candidates) {
    try {
      exported = await exportPortableMemoryPackage({
        matterReferenceCode,
        exportedBy: "verify-portable-memory-importer",
        exporterVersion: "phase2a-importer-slice-3",
        sourceTag: "memory-engine-mvp-v1",
      });
      break;
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes("was not found")) {
        throw error;
      }
    }
  }

  if (!exported) {
    throw new Error("No synthetic demo matter was available to export for importer verification.");
  }

  const tamperedPackage = {
    ...exported.packageData,
    payload: {
      ...exported.packageData.payload,
      documents: exported.packageData.payload.documents.map((document, index) => (
        index === 0
          ? {
              ...document,
              title: `${document.title} (tampered)`,
            }
          : document
      )),
    },
  };

  let tamperedImportRejected = false;
  try {
    await importPortableMemoryPackage({
      packageData: tamperedPackage,
      targetMatterReferenceCode: "DEMO-MEMORY-TAMPERED",
      targetMatterName: "Demo Memory Tampered Matter",
      resetExistingMatter: true,
      importedBy: "verify-portable-memory-importer",
      importerVersion: "phase2a-integrity-slice-4",
    });
  } catch (error) {
    tamperedImportRejected = error instanceof Error && error.message.includes("validation failed");
  }

  if (!tamperedImportRejected) {
    throw new Error("Tampered portable memory package was not rejected before import.");
  }

  const imported = await importPortableMemoryPackage({
    packageFilePath: exported.outputPath,
    targetMatterReferenceCode: "DEMO-MEMORY-IMPORTED",
    targetMatterName: "Demo Memory Imported Matter",
    resetExistingMatter: true,
    importedBy: "verify-portable-memory-importer",
    importerVersion: "phase2a-importer-slice-3",
  });

  const snapshot = await getWorkspaceSnapshot(imported.targetMatterId);
  const expected = exported.packageData.manifest.snapshotMetrics;

  if (!snapshot.selectedMatter || snapshot.selectedMatter.referenceCode !== imported.targetMatterReferenceCode) {
    throw new Error(`Imported matter ${imported.targetMatterReferenceCode} was not available in the workspace snapshot.`);
  }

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
        outputPath: exported.outputPath,
        packageId: imported.packageId,
        sourceMatterReferenceCode: exported.packageData.manifest.sourceMatterReferenceCode,
        targetMatterReferenceCode: imported.targetMatterReferenceCode,
        dataSourceMode: snapshot.dataSource.mode,
        importedCounts: imported.importedCounts,
        placeholderCounts: imported.placeholderCounts,
        tamperedImportRejected,
        integrity: exported.packageData.manifest.integrity,
        snapshotMetrics: {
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