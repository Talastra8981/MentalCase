import { extractMatterIntelligence } from "@/lib/platform/intelligence";
import type {
  CanonicalEntityRecord,
  EntityAliasRecord,
  EntityRelationshipRecord,
  ExtractedEntityRecord,
  ExtractedEventRecord,
  MatterRecord,
  MatterTimelineEventRecord,
  SourceSpanRecord,
  DocumentRecord,
} from "@/lib/platform/types";

type ExtractedEntityShape = {
  label: string;
  entityType: ExtractedEntityRecord["entityType"];
  confidence?: number;
  evidenceLabel?: string;
};

type RelationshipShape = {
  subjectLabel: string;
  objectLabel: string;
  relationshipType: string;
  confidence?: number;
  evidenceLabel?: string;
};

type EventShape = {
  label: string;
  eventType: string;
  eventDate?: string | null;
  confidence?: number;
  evidenceLabel?: string;
};

type ModelExtractionPayload = {
  entities?: ExtractedEntityShape[];
  relationships?: RelationshipShape[];
  events?: EventShape[];
};

export async function extractMatterIntelligenceWithFallback(
  createId: (prefix: string) => string,
  matter: MatterRecord,
  document: DocumentRecord,
  sourceSpans: SourceSpanRecord[],
): Promise<{
  extractedEntities: ExtractedEntityRecord[];
  canonicalEntities: CanonicalEntityRecord[];
  entityAliases: EntityAliasRecord[];
  entityRelationships: EntityRelationshipRecord[];
  extractedEvents: ExtractedEventRecord[];
  matterTimelineEvents: MatterTimelineEventRecord[];
}> {
  const modelPayload = await requestModelExtraction(sourceSpans);

  if (!modelPayload) {
    return extractMatterIntelligence(createId, matter, document, sourceSpans);
  }

  return mapModelPayload(createId, matter, document, sourceSpans, modelPayload);
}

async function requestModelExtraction(sourceSpans: SourceSpanRecord[]): Promise<ModelExtractionPayload | null> {
  if (sourceSpans.length === 0) {
    return null;
  }

  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  const openAiModel = process.env.OPENAI_MODEL?.trim();
  if (openAiKey && openAiModel) {
    return requestOpenAiCompatibleExtraction(sourceSpans, openAiKey, openAiModel, process.env.OPENAI_BASE_URL?.trim());
  }

  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();
  const anthropicModel = process.env.ANTHROPIC_MODEL?.trim();
  if (anthropicKey && anthropicModel) {
    return requestAnthropicExtraction(sourceSpans, anthropicKey, anthropicModel, process.env.ANTHROPIC_BASE_URL?.trim());
  }

  return null;
}

async function requestOpenAiCompatibleExtraction(
  sourceSpans: SourceSpanRecord[],
  apiKey: string,
  model: string,
  baseUrl?: string,
): Promise<ModelExtractionPayload | null> {
  const endpoint = `${(baseUrl || "https://api.openai.com/v1").replace(/\/$/, "")}/chat/completions`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: buildExtractionMessages(sourceSpans),
    }),
  });

  if (!response.ok) {
    return null;
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = payload.choices?.[0]?.message?.content;
  return parseModelPayload(content);
}

async function requestAnthropicExtraction(
  sourceSpans: SourceSpanRecord[],
  apiKey: string,
  model: string,
  baseUrl?: string,
): Promise<ModelExtractionPayload | null> {
  const endpoint = `${(baseUrl || "https://api.anthropic.com").replace(/\/$/, "")}/v1/messages`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 4000,
      temperature: 0,
      system: buildSystemPrompt(),
      messages: [
        {
          role: "user",
          content: buildUserPrompt(sourceSpans),
        },
      ],
    }),
  });

  if (!response.ok) {
    return null;
  }

  const payload = (await response.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const content = payload.content?.find((entry) => entry.type === "text")?.text;
  return parseModelPayload(content);
}

function buildExtractionMessages(sourceSpans: SourceSpanRecord[]) {
  return [
    { role: "system", content: buildSystemPrompt() },
    { role: "user", content: buildUserPrompt(sourceSpans) },
  ];
}

function buildSystemPrompt(): string {
  return [
    "You extract legal intelligence from cited evidence spans.",
    "Return JSON only with keys: entities, relationships, events.",
    "Entities require: label, entityType, confidence, evidenceLabel.",
    "Relationships require: subjectLabel, objectLabel, relationshipType, confidence, evidenceLabel.",
    "Events require: label, eventType, eventDate, confidence, evidenceLabel.",
    "Use only evidence labels that exactly match the provided source labels.",
    "Do not invent facts beyond the evidence text.",
  ].join(" ");
}

function buildUserPrompt(sourceSpans: SourceSpanRecord[]): string {
  const serialized = sourceSpans.map((span) => `${span.label}: ${span.quotedText}`).join("\n\n");
  return `Extract legal entities, relationships, and chronology events from these evidence spans:\n\n${serialized}`;
}

function parseModelPayload(content: string | undefined): ModelExtractionPayload | null {
  if (!content) {
    return null;
  }

  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    return null;
  }

  try {
    return JSON.parse(content.slice(start, end + 1)) as ModelExtractionPayload;
  } catch {
    return null;
  }
}

function mapModelPayload(
  createId: (prefix: string) => string,
  matter: MatterRecord,
  document: DocumentRecord,
  sourceSpans: SourceSpanRecord[],
  payload: ModelExtractionPayload,
) {
  const spanByLabel = new Map(sourceSpans.map((span) => [span.label, span]));
  const canonicalByKey = new Map<string, CanonicalEntityRecord>();
  const extractedEntities: ExtractedEntityRecord[] = [];
  const entityAliases: EntityAliasRecord[] = [];
  const entityRelationships: EntityRelationshipRecord[] = [];
  const extractedEvents: ExtractedEventRecord[] = [];

  (payload.entities ?? []).forEach((entity) => {
    const span = entity.evidenceLabel ? spanByLabel.get(entity.evidenceLabel) : null;
    const normalizedLabel = normalizeLabel(entity.label);
    const extracted: ExtractedEntityRecord = {
      id: createId("entity"),
      orgId: document.orgId,
      matterId: document.matterId,
      documentId: document.id,
      sourceSpanId: span?.id ?? null,
      chunkId: span?.chunkId ?? null,
      entityType: entity.entityType,
      label: entity.label,
      normalizedLabel,
      confidence: entity.confidence ?? 0.75,
      metadata: {
        extractor: "model",
      },
      createdAt: new Date().toISOString(),
    };
    extractedEntities.push(extracted);

    const key = `${entity.entityType}:${normalizedLabel}`;
    let canonical = canonicalByKey.get(key);
    if (!canonical) {
      canonical = {
        id: createId("canonical"),
        orgId: document.orgId,
        matterId: document.matterId,
        entityType: entity.entityType,
        preferredLabel: entity.label,
        normalizedLabel,
        confidence: entity.confidence ?? 0.75,
        reviewStatus: "candidate",
        metadata: {
          extractor: "model",
        },
        createdAt: new Date().toISOString(),
      };
      canonicalByKey.set(key, canonical);
    }

    entityAliases.push({
      id: createId("alias"),
      canonicalEntityId: canonical.id,
      extractedEntityId: extracted.id,
      alias: entity.label,
      createdAt: new Date().toISOString(),
    });
  });

  (payload.relationships ?? []).forEach((relationship) => {
    const subjectKey = [...canonicalByKey.keys()].find((key) => key.endsWith(`:${normalizeLabel(relationship.subjectLabel)}`));
    const objectKey = [...canonicalByKey.keys()].find((key) => key.endsWith(`:${normalizeLabel(relationship.objectLabel)}`));
    if (!subjectKey || !objectKey) {
      return;
    }
    const span = relationship.evidenceLabel ? spanByLabel.get(relationship.evidenceLabel) : null;
    entityRelationships.push({
      id: createId("relationship"),
      orgId: document.orgId,
      matterId: document.matterId,
      subjectEntityId: canonicalByKey.get(subjectKey)?.id ?? "",
      objectEntityId: canonicalByKey.get(objectKey)?.id ?? "",
      relationshipType: relationship.relationshipType,
      confidence: relationship.confidence ?? 0.7,
      evidenceSpanId: span?.id ?? null,
      reviewStatus: "candidate",
      metadata: {
        extractor: "model",
      },
      createdAt: new Date().toISOString(),
    });
  });

  (payload.events ?? []).forEach((event) => {
    const span = event.evidenceLabel ? spanByLabel.get(event.evidenceLabel) : null;
    extractedEvents.push({
      id: createId("event"),
      orgId: document.orgId,
      matterId: document.matterId,
      documentId: document.id,
      sourceSpanId: span?.id ?? null,
      chunkId: span?.chunkId ?? null,
      eventType: event.eventType,
      label: event.label,
      eventDate: event.eventDate ?? null,
      eventTimestamp: event.eventDate ? `${event.eventDate}T00:00:00.000Z` : null,
      confidence: event.confidence ?? 0.72,
      metadata: {
        extractor: "model",
      },
      createdAt: new Date().toISOString(),
    });
  });

  const canonicalEntities = [...canonicalByKey.values()].sort((left, right) => left.preferredLabel.localeCompare(right.preferredLabel));
  const matterTimelineEvents: MatterTimelineEventRecord[] = extractedEvents
    .sort((left, right) => (left.eventDate ?? left.createdAt).localeCompare(right.eventDate ?? right.createdAt))
    .map((event, index) => ({
      id: createId("timeline"),
      orgId: matter.orgId,
      matterId: matter.id,
      extractedEventId: event.id,
      title: event.label,
      eventDate: event.eventDate,
      eventTimestamp: event.eventTimestamp,
      chronologyOrder: index + 1,
      confidence: event.confidence,
      reviewStatus: "candidate",
      metadata: {
        eventType: event.eventType,
        extractor: "model",
      },
      createdAt: new Date().toISOString(),
    }));

  return {
    extractedEntities,
    canonicalEntities,
    entityAliases,
    entityRelationships,
    extractedEvents,
    matterTimelineEvents,
  };
}

function normalizeLabel(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}