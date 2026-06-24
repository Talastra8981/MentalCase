import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { exportPortableMemoryPackage } from "@/lib/portable-memory/exporter";
import { createPortableMemoryIntegrityMetadata } from "@/lib/portable-memory/schema";
import {
  importPortableMemoryPackage,
  PortableMemoryImportConflictError,
} from "@/lib/portable-memory/importer";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

loadEnvFile(path.join(__dirname, "..", ".env.local"));

async function main() {
  const candidates = isSupabaseConfigured()
    ? ["DEMO-MEMORY-HOSTED", "DEMO-SEED-001", "DEMO-MEMORY-LOCAL"]
    : ["DEMO-MEMORY-LOCAL", "DEMO-SEED-001"];

  let exported = await findConflictFixtureExport(candidates);
  if (!exported) {
    seedSyntheticConflictFixture();
    exported = await findConflictFixtureExport(candidates);
  }

  if (!exported) {
    throw new Error("No synthetic demo matter was available to export for conflict verification.");
  }

  forceLocalFallbackMode();

  await importPortableMemoryPackage({
    packageData: exported.packageData,
    targetMatterReferenceCode: "DEMO-MEMORY-CONFLICT-TARGET",
    targetMatterName: "Demo Memory Conflict Target Matter",
    resetExistingMatter: true,
    importedBy: "verify-portable-memory-conflicts",
    importerVersion: "phase2a-conflicts-slice-6",
  });

  const relationshipIndexWithEvidence = exported.packageData.payload.entityRelationships.findIndex(
    (relationship) => Boolean(relationship.evidenceSpanId),
  );

  const conflictingPackageBase = {
    ...exported.packageData,
    payload: {
      ...exported.packageData.payload,
      canonicalEntities: exported.packageData.payload.canonicalEntities.map((entity, index) => (
        index === 0
          ? {
              ...entity,
              preferredLabel: `${entity.preferredLabel} Conflict`,
            }
          : entity
      )),
      entityRelationships: exported.packageData.payload.entityRelationships.map((relationship, index) => (
        index === relationshipIndexWithEvidence
          ? {
              ...relationship,
              evidenceSpanId: null,
            }
          : relationship
      )),
      timelineEvents: exported.packageData.payload.timelineEvents.map((event, index) => (
        index === 0
          ? {
              ...event,
              eventDate: event.eventDate === "2025-03-03" ? "2025-03-04" : "2025-03-03",
            }
          : event
      )),
    },
  };

  const conflictingIntegrity = createPortableMemoryIntegrityMetadata({
    manifest: {
      packageFormatVersion: conflictingPackageBase.manifest.packageFormatVersion,
      memorySchemaVersion: conflictingPackageBase.manifest.memorySchemaVersion,
      packageClass: conflictingPackageBase.manifest.packageClass,
      exportTimestamp: conflictingPackageBase.manifest.exportTimestamp,
      exportedBy: conflictingPackageBase.manifest.exportedBy,
      sourceRuntimeMode: conflictingPackageBase.manifest.sourceRuntimeMode,
      sourceMatterId: conflictingPackageBase.manifest.sourceMatterId,
      sourceMatterReferenceCode: conflictingPackageBase.manifest.sourceMatterReferenceCode,
      sourceMatterName: conflictingPackageBase.manifest.sourceMatterName,
      sourceOrganizationId: conflictingPackageBase.manifest.sourceOrganizationId,
      dataClassification: conflictingPackageBase.manifest.dataClassification,
      attachmentPolicy: conflictingPackageBase.manifest.attachmentPolicy,
      snapshotMetrics: conflictingPackageBase.manifest.snapshotMetrics,
    },
    provenance: conflictingPackageBase.provenance,
    payload: conflictingPackageBase.payload,
  });
  const conflictingPackage = {
    ...conflictingPackageBase,
    manifest: {
      ...conflictingPackageBase.manifest,
      packageId: conflictingIntegrity.packageId,
      integrity: conflictingIntegrity.integrity,
    },
  };

  let conflictError: PortableMemoryImportConflictError | null = null;
  try {
    await importPortableMemoryPackage({
      packageData: conflictingPackage,
      targetMatterReferenceCode: "DEMO-MEMORY-CONFLICT-TARGET",
      targetMatterName: "Demo Memory Conflict Target Matter",
      importedBy: "verify-portable-memory-conflicts",
      importerVersion: "phase2a-conflicts-slice-6",
    });
  } catch (error) {
    if (error instanceof PortableMemoryImportConflictError) {
      conflictError = error;
    } else {
      throw error;
    }
  }

  if (!conflictError) {
    throw new Error("Expected importer conflict detection to reject import into a non-empty synthetic matter.");
  }

  const conflictKinds = new Set(conflictError.report.conflicts.map((conflict) => conflict.kind));
  if (!conflictKinds.has("conflicting-entity-label")) {
    throw new Error("Expected entity label conflict to be detected.");
  }
  if (!conflictKinds.has("conflicting-relationship-evidence")) {
    throw new Error("Expected relationship evidence conflict to be detected.");
  }
  if (!conflictKinds.has("conflicting-timeline-date")) {
    throw new Error("Expected timeline date conflict to be detected.");
  }

  if (conflictError.report.duplicates.length === 0) {
    throw new Error("Expected exact duplicates to be reported alongside conflicts.");
  }

  const missingProvenance = conflictError.report.conflicts.find(
    (conflict) => !conflict.provenance.packageId || !conflict.provenance.importedRecordId || !conflict.provenance.existingRecordId,
  );
  if (missingProvenance) {
    throw new Error(`Conflict provenance was incomplete for ${missingProvenance.kind}.`);
  }

  console.log(
    JSON.stringify(
      {
        packageId: exported.packageData.manifest.packageId,
        targetMatterReferenceCode: "DEMO-MEMORY-CONFLICT-TARGET",
        duplicatesDetected: conflictError.report.duplicates.length,
        conflictsDetected: conflictError.report.conflicts.length,
        duplicateKinds: [...new Set(conflictError.report.duplicates.map((duplicate) => duplicate.kind))],
        conflictKinds: [...conflictKinds],
        conflictSample: conflictError.report.conflicts,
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

function forceLocalFallbackMode() {
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
}

function supportsConflictFixture(packageData: Awaited<ReturnType<typeof exportPortableMemoryPackage>>["packageData"]): boolean {
  const hasEntity = packageData.payload.canonicalEntities.length > 0;
  const hasRelationshipEvidence = packageData.payload.entityRelationships.some((relationship) => Boolean(relationship.evidenceSpanId));
  const hasTimelineEvent = packageData.payload.timelineEvents.length > 0;
  return hasEntity && hasRelationshipEvidence && hasTimelineEvent;
}

async function findConflictFixtureExport(
  candidates: string[],
): Promise<Awaited<ReturnType<typeof exportPortableMemoryPackage>> | null> {
  for (const matterReferenceCode of candidates) {
    try {
      const candidateExport = await exportPortableMemoryPackage({
        matterReferenceCode,
        exportedBy: "verify-portable-memory-conflicts",
        exporterVersion: "phase2a-conflicts-slice-6",
        sourceTag: "memory-engine-mvp-v1",
      });
      if (supportsConflictFixture(candidateExport.packageData)) {
        return candidateExport;
      }
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes("was not found")) {
        throw error;
      }
    }
  }

  return null;
}

function seedSyntheticConflictFixture() {
  const execution = spawnSync("npm", ["run", "verify:demo-memory"], {
    cwd: path.join(__dirname, ".."),
    env: process.env,
    encoding: "utf8",
  });

  if (execution.status !== 0) {
    const output = [execution.stdout, execution.stderr].filter(Boolean).join("\n").trim();
    throw new Error(`Conflict verification could not seed synthetic demo data. ${output}`.trim());
  }
}