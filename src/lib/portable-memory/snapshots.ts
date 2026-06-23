import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildPortableMemoryPackage } from "@/lib/portable-memory/exporter";
import { importPortableMemoryPackage, type ImportPortableMemoryPackageInput, type ImportPortableMemoryPackageResult } from "@/lib/portable-memory/importer";
import { validatePortableMemoryPackage, type PortableMemoryPackage } from "@/lib/portable-memory/schema";
import { createId } from "@/lib/platform/store";
import type { PlatformMode } from "@/lib/platform/types";

const snapshotDirectory = path.join(process.cwd(), ".data", "snapshots");

export type PortableMemorySnapshotRecord = {
  snapshotId: string;
  snapshotVersion: number;
  snapshotTimestamp: string;
  matterId: string;
  matterReferenceCode: string;
  matterName: string;
  sourceRuntimeMode: PlatformMode;
  snapshotProvenance: {
    createdBy: string;
    exporterVersion: string;
    sourceTag: string | null;
    sourceCommitSha: string | null;
    notes: string[];
  };
  packageData: PortableMemoryPackage;
};

export type CreatePortableMemorySnapshotInput = {
  matterReferenceCode: string;
  createdBy?: string;
  exporterVersion?: string;
  sourceTag?: string | null;
  sourceCommitSha?: string | null;
  notes?: string[];
};

export type CreatePortableMemorySnapshotResult = {
  snapshotPath: string;
  snapshotRecord: PortableMemorySnapshotRecord;
};

export async function createPortableMemorySnapshot(
  input: CreatePortableMemorySnapshotInput,
): Promise<CreatePortableMemorySnapshotResult> {
  const packageData = await buildPortableMemoryPackage({
    matterReferenceCode: input.matterReferenceCode,
    exportedBy: input.createdBy ?? "portable-memory-snapshot",
    exporterVersion: input.exporterVersion ?? "phase2a-snapshots-slice-5",
    sourceTag: input.sourceTag ?? null,
    sourceCommitSha: input.sourceCommitSha ?? null,
  });

  assertSyntheticDemoPackage(packageData);

  const existingSnapshots = await listPortableMemorySnapshots(input.matterReferenceCode);
  const snapshotVersion = (existingSnapshots[0]?.snapshotVersion ?? 0) + 1;
  const snapshotTimestamp = new Date().toISOString();
  const snapshotId = createId("portable-memory-snapshot");

  const snapshotRecord: PortableMemorySnapshotRecord = {
    snapshotId,
    snapshotVersion,
    snapshotTimestamp,
    matterId: packageData.manifest.sourceMatterId,
    matterReferenceCode: packageData.manifest.sourceMatterReferenceCode,
    matterName: packageData.manifest.sourceMatterName,
    sourceRuntimeMode: packageData.manifest.sourceRuntimeMode,
    snapshotProvenance: {
      createdBy: input.createdBy ?? "portable-memory-snapshot",
      exporterVersion: input.exporterVersion ?? "phase2a-snapshots-slice-5",
      sourceTag: input.sourceTag ?? null,
      sourceCommitSha: input.sourceCommitSha ?? null,
      notes: input.notes ?? ["Synthetic demo snapshot only."],
    },
    packageData,
  };

  const snapshotPath = buildSnapshotPath(snapshotRecord.matterReferenceCode, snapshotVersion, snapshotId);
  await mkdir(path.dirname(snapshotPath), { recursive: true });
  await writeFile(snapshotPath, JSON.stringify(snapshotRecord, null, 2), "utf8");

  return {
    snapshotPath,
    snapshotRecord,
  };
}

export async function listPortableMemorySnapshots(matterReferenceCode: string): Promise<PortableMemorySnapshotRecord[]> {
  const matterDirectory = path.join(snapshotDirectory, sanitizeForFileName(matterReferenceCode));

  try {
    const entries = await readdir(matterDirectory);
    const snapshots = await Promise.all(
      entries
        .filter((entry) => entry.endsWith(".portable-memory-snapshot.json"))
        .map(async (entry) => {
          const content = await readFile(path.join(matterDirectory, entry), "utf8");
          return JSON.parse(content) as PortableMemorySnapshotRecord;
        }),
    );

    return snapshots.sort((left, right) => right.snapshotVersion - left.snapshotVersion);
  } catch {
    return [];
  }
}

export async function loadPortableMemorySnapshot(snapshotId: string): Promise<PortableMemorySnapshotRecord> {
  await mkdir(snapshotDirectory, { recursive: true });
  const matterDirectories = await readdir(snapshotDirectory, { withFileTypes: true });

  for (const entry of matterDirectories) {
    if (!entry.isDirectory()) {
      continue;
    }

    const currentDirectory = path.join(snapshotDirectory, entry.name);
    const files = await readdir(currentDirectory);
    for (const fileName of files) {
      if (!fileName.includes(snapshotId) || !fileName.endsWith(".portable-memory-snapshot.json")) {
        continue;
      }

      const content = await readFile(path.join(currentDirectory, fileName), "utf8");
      const snapshot = JSON.parse(content) as PortableMemorySnapshotRecord;
      const validation = validatePortableMemoryPackage(snapshot.packageData);
      if (!validation.valid) {
        throw new Error(`Portable memory snapshot ${snapshotId} failed package validation: ${validation.errors.join(" ")}`);
      }
      return snapshot;
    }
  }

  throw new Error(`Portable memory snapshot ${snapshotId} was not found.`);
}

export async function restorePortableMemorySnapshot(
  input: {
    snapshotId: string;
  } & Omit<ImportPortableMemoryPackageInput, "packageData" | "packageFilePath">,
): Promise<ImportPortableMemoryPackageResult & { snapshotRecord: PortableMemorySnapshotRecord }> {
  const snapshotRecord = await loadPortableMemorySnapshot(input.snapshotId);
  const result = await importPortableMemoryPackage({
    ...input,
    packageData: snapshotRecord.packageData,
  });

  return {
    ...result,
    snapshotRecord,
  };
}

function buildSnapshotPath(matterReferenceCode: string, snapshotVersion: number, snapshotId: string): string {
  const fileName = `v${String(snapshotVersion).padStart(4, "0")}-${snapshotId}.portable-memory-snapshot.json`;
  return path.join(snapshotDirectory, sanitizeForFileName(matterReferenceCode), fileName);
}

function sanitizeForFileName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9.-]+/g, "-");
}

function assertSyntheticDemoPackage(packageData: PortableMemoryPackage): void {
  const normalizedReferenceCode = packageData.manifest.sourceMatterReferenceCode.toUpperCase();
  const normalizedName = packageData.manifest.sourceMatterName.toLowerCase();
  const synthetic = packageData.manifest.dataClassification === "synthetic-demo"
    && packageData.provenance.syntheticDataOnly
    && (normalizedReferenceCode.startsWith("DEMO-") || normalizedName.includes("demo") || normalizedName.includes("synthetic"));

  if (!synthetic) {
    throw new Error("Portable memory snapshots slice 5 only allows synthetic/demo packages.");
  }
}