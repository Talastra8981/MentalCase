import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { exportPortableMemoryPackage } from "@/lib/portable-memory/exporter";
import { validatePortableMemoryPackage, type PortableMemoryPackage } from "@/lib/portable-memory/schema";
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
        exportedBy: "verify-portable-memory-exporter",
        exporterVersion: "phase2a-exporter-slice-2",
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
    throw new Error("No synthetic demo matter was available to export.");
  }

  const written = JSON.parse(await readFile(exported.outputPath, "utf8")) as PortableMemoryPackage;
  const validation = validatePortableMemoryPackage(written);
  if (!validation.valid) {
    throw new Error(`Written portable memory package failed validation: ${validation.errors.join(" ")}`);
  }

  const tamperedPackage = {
    ...written,
    payload: {
      ...written.payload,
      documents: written.payload.documents.map((document, index) => (
        index === 0
          ? {
              ...document,
              title: `${document.title} (tampered)`,
            }
          : document
      )),
    },
  };
  const tamperedValidation = validatePortableMemoryPackage(tamperedPackage);
  if (tamperedValidation.valid) {
    throw new Error("Tampered exported portable memory package unexpectedly passed validation.");
  }

  console.log(
    JSON.stringify(
      {
        outputPath: exported.outputPath,
        packageId: exported.packageData.manifest.packageId,
        matterReferenceCode: exported.packageData.manifest.sourceMatterReferenceCode,
        dataSourceMode: exported.packageData.manifest.sourceRuntimeMode,
        integrity: exported.packageData.manifest.integrity,
        snapshotMetrics: exported.packageData.manifest.snapshotMetrics,
        validation,
        tamperedValidation,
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