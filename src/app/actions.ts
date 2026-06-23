"use server";

import { revalidatePath } from "next/cache";
import {
  createMatter,
  redirectToMatter,
  reviewCanonicalEntity,
  reviewEntityRelationship,
  reviewTimelineEvent,
  runRetrieval,
  uploadDocument,
} from "@/lib/platform/service";

export async function createMatterAction(formData: FormData): Promise<void> {
  const matter = await createMatter({
    name: String(formData.get("name") ?? ""),
    referenceCode: String(formData.get("referenceCode") ?? ""),
  });

  revalidatePath("/");
  redirectToMatter(matter.id);
}

export async function uploadDocumentAction(formData: FormData): Promise<void> {
  const file = formData.get("file");

  if (!(file instanceof File)) {
    throw new Error("A file upload is required.");
  }

  const document = await uploadDocument({
    matterId: String(formData.get("matterId") ?? ""),
    title: String(formData.get("title") ?? ""),
    documentType: String(formData.get("documentType") ?? ""),
    file,
  });

  revalidatePath("/");
  redirectToMatter(document.matterId);
}

export async function runRetrievalAction(formData: FormData): Promise<void> {
  const matterId = String(formData.get("matterId") ?? "");

  await runRetrieval({
    matterId,
    queryText: String(formData.get("queryText") ?? ""),
  });

  revalidatePath("/");
  redirectToMatter(matterId);
}

export async function reviewCanonicalEntityAction(formData: FormData): Promise<void> {
  const matterId = String(formData.get("matterId") ?? "");
  await reviewCanonicalEntity(
    matterId,
    String(formData.get("entityId") ?? ""),
    String(formData.get("reviewStatus") ?? "candidate") as "candidate" | "approved" | "rejected",
  );

  revalidatePath("/");
  redirectToMatter(matterId);
}

export async function reviewEntityRelationshipAction(formData: FormData): Promise<void> {
  const matterId = String(formData.get("matterId") ?? "");
  await reviewEntityRelationship(
    matterId,
    String(formData.get("relationshipId") ?? ""),
    String(formData.get("reviewStatus") ?? "candidate") as "candidate" | "approved" | "rejected",
  );

  revalidatePath("/");
  redirectToMatter(matterId);
}

export async function reviewTimelineEventAction(formData: FormData): Promise<void> {
  const matterId = String(formData.get("matterId") ?? "");
  await reviewTimelineEvent(
    matterId,
    String(formData.get("timelineEventId") ?? ""),
    String(formData.get("reviewStatus") ?? "candidate") as "candidate" | "approved" | "rejected",
  );

  revalidatePath("/");
  redirectToMatter(matterId);
}
