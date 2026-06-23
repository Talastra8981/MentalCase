import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseConfig, isSupabaseConfigured } from "@/lib/supabase/config";

const uploadDirectory = path.join(process.cwd(), ".data", "uploads");

export type ExtractedDocumentContent = {
  artifactType: "parsed_text" | "ocr_text";
  text: string;
  pageTexts: string[];
  metadata: Record<string, string>;
};

export async function persistUploadBinary(storagePath: string, fileBuffer: Buffer, mimeType: string | null): Promise<void> {
  await mkdir(uploadDirectory, { recursive: true });
  await writeFile(path.join(uploadDirectory, storagePath.replaceAll("/", "__")), fileBuffer);

  if (!isSupabaseConfigured()) {
    return;
  }

  const client = createSupabaseServerClient();
  const config = getSupabaseConfig();
  if (!client || !config) {
    return;
  }

  let { error } = await client.storage.from(config.storageBucket).upload(storagePath, fileBuffer, {
    upsert: true,
    contentType: mimeType ?? undefined,
  });

  if (error?.message.toLowerCase().includes("bucket not found")) {
    const { error: bucketError } = await client.storage.createBucket(config.storageBucket, {
      public: false,
      fileSizeLimit: "50MB",
    });

    if (bucketError && !bucketError.message.toLowerCase().includes("already exists")) {
      throw new Error(`Supabase storage bucket setup failed: ${bucketError.message}`);
    }

    ({ error } = await client.storage.from(config.storageBucket).upload(storagePath, fileBuffer, {
      upsert: true,
      contentType: mimeType ?? undefined,
    }));
  }

  if (error) {
    throw new Error(`Supabase storage upload failed: ${error.message}`);
  }
}

export async function extractDocumentContent(
  fileBuffer: Buffer,
  fileName: string,
  mimeType: string | null,
): Promise<ExtractedDocumentContent> {
  const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
  const textLike = mimeType?.startsWith("text/") || ["txt", "md", "eml", "json", "csv"].includes(extension);

  if (textLike) {
    const text = fileBuffer.toString("utf8").trim();
    return {
      artifactType: "parsed_text",
      text,
      pageTexts: splitPages(text),
      metadata: {
        parser: "utf8-text-parser",
      },
    };
  }

  if (mimeType === "application/pdf" || extension === "pdf") {
    const pdfModule = await import("pdf-parse");
    const parser = new pdfModule.PDFParse({ data: fileBuffer });
    const parsed = await parser.getText();
    const text = parsed.text.trim();
    await parser.destroy();

    if (!text) {
      throw new Error("PDF parsed successfully but no text was extracted. Scanned PDF OCR is not wired yet.");
    }

    return {
      artifactType: "parsed_text",
      text,
      pageTexts: splitPages(text),
      metadata: {
        parser: "pdf-parse",
        pageCount: String(parsed.total ?? parsed.pages.length ?? 1),
      },
    };
  }

  if (mimeType?.startsWith("image/")) {
    const tesseractModule = await import("tesseract.js");
    const result = await tesseractModule.recognize(fileBuffer, "eng");
    const text = result.data.text.trim();

    if (!text) {
      throw new Error("OCR completed but no text was recognized from the uploaded image.");
    }

    return {
      artifactType: "ocr_text",
      text,
      pageTexts: [text],
      metadata: {
        parser: "tesseract.js",
        confidence: String(result.data.confidence ?? 0),
      },
    };
  }

  const parserTarget = mimeType ? mimeType : extension ? extension : "this file type";
  throw new Error(`No parser adapter is configured for ${parserTarget}.`);
}

function splitPages(text: string): string[] {
  const pageTexts = text
    .split(/\f+/)
    .map((entry) => entry.trim())
    .filter(Boolean);

  return pageTexts.length > 0 ? pageTexts : [text];
}
