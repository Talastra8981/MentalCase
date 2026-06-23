import type {
  CanonicalEntityRecord,
  ChunkEmbeddingRecord,
  ChunkRecord,
  CitationRecord,
  DocumentPageRecord,
  DocumentRecord,
  EntityAliasRecord,
  EntityRelationshipRecord,
  ExtractedEntityRecord,
  ExtractedEventRecord,
  MatterRecord,
  MatterTimelineEventRecord,
  PlatformState,
  SourceSpanRecord,
  TextBlockRecord,
} from "@/lib/platform/types";

const embeddingDimensions = 1536;
const monthTokens = new Set(["jan", "january", "feb", "february", "mar", "march", "apr", "april", "may", "jun", "june", "jul", "july", "aug", "august", "sep", "sept", "september", "oct", "october", "nov", "november", "dec", "december"]);
const disallowedLeadingNameTokens = new Set(["a", "an", "and", "any", "by", "for", "from", "in", "of", "on", "or", "regarding", "that", "the", "their", "this", "to", "under", "with"]);
const organizationSuffixTokens = new Set(["llc", "inc", "inc.", "corp", "corp.", "corporation", "company", "co", "co.", "ltd", "ltd.", "llp"]);
const courtSuffixTokens = new Set(["court"]);
const eventDateRegex = /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},\s+\d{4}\b/i;
const eventPatterns = [
  { type: "agreement_signed", regex: /\b(signed|executed|entered into)\b/i },
  { type: "termination", regex: /\b(terminated|termination|cancelled)\b/i },
  { type: "filing", regex: /\b(filed|filing|complaint)\b/i },
  { type: "order", regex: /\b(ordered|order issued|court ordered)\b/i },
  { type: "email", regex: /\b(emailed|sent|message)\b/i },
];

export function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

export function calculateLexicalScore(queryTokens: string[], candidateTokens: string[]): number {
  if (queryTokens.length === 0 || candidateTokens.length === 0) {
    return 0;
  }

  const candidateSet = new Set(candidateTokens);
  let matches = 0;
  queryTokens.forEach((token) => {
    if (candidateSet.has(token)) {
      matches += 1;
    }
  });

  return matches / queryTokens.length;
}

export function createEmbedding(text: string): number[] {
  const vector = new Array<number>(embeddingDimensions).fill(0);
  const tokens = tokenize(text);

  if (tokens.length === 0) {
    vector[0] = 1;
    return vector;
  }

  tokens.forEach((token, index) => {
    const first = stableHash(`${token}:${index}`) % embeddingDimensions;
    const second = stableHash(`${index}:${token}`) % embeddingDimensions;
    vector[first] += 1;
    vector[second] += 0.5;
  });

  const magnitude = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return magnitude === 0 ? vector : vector.map((value) => Number((value / magnitude).toFixed(6)));
}

export function cosineSimilarity(left: number[], right: number[]): number {
  const length = Math.min(left.length, right.length);
  let numerator = 0;
  let leftMagnitude = 0;
  let rightMagnitude = 0;

  for (let index = 0; index < length; index += 1) {
    numerator += left[index] * right[index];
    leftMagnitude += left[index] * left[index];
    rightMagnitude += right[index] * right[index];
  }

  if (leftMagnitude === 0 || rightMagnitude === 0) {
    return 0;
  }

  return numerator / Math.sqrt(leftMagnitude * rightMagnitude);
}

export function createTextBlocks(
  createId: (prefix: string) => string,
  document: DocumentRecord,
  artifactId: string,
  pages: DocumentPageRecord[],
): TextBlockRecord[] {
  const blocks: TextBlockRecord[] = [];

  pages.forEach((page) => {
    let cursor = 0;
    const paragraphs = page.extractedText.split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter(Boolean);

    paragraphs.forEach((paragraph, index) => {
      const start = page.extractedText.indexOf(paragraph, cursor);
      const end = start + paragraph.length;
      cursor = end;

      blocks.push({
        id: createId("block"),
        orgId: document.orgId,
        matterId: document.matterId,
        documentId: document.id,
        pageId: page.id,
        artifactId,
        blockType: "paragraph",
        blockIndex: index,
        textContent: paragraph,
        tokenCount: tokenize(paragraph).length,
        charStart: Math.max(start, 0),
        charEnd: Math.max(end, 0),
        createdAt: new Date().toISOString(),
      });
    });
  });

  return blocks;
}

export function createChunks(
  createId: (prefix: string) => string,
  document: DocumentRecord,
  artifactId: string,
  blocks: TextBlockRecord[],
): ChunkRecord[] {
  const chunks: ChunkRecord[] = [];
  let buffer: TextBlockRecord[] = [];
  let size = 0;
  let chunkIndex = 0;

  const flush = () => {
    if (buffer.length === 0) {
      return;
    }

    const textContent = buffer.map((block) => block.textContent).join("\n\n");
    chunks.push({
      id: createId("chunk"),
      orgId: document.orgId,
      matterId: document.matterId,
      documentId: document.id,
      sourceArtifactId: artifactId,
      chunkIndex,
      chunkStrategy: "paragraph-window-v1",
      textContent,
      tokenCount: tokenize(textContent).length,
      textBlockIds: buffer.map((block) => block.id),
      createdAt: new Date().toISOString(),
    });

    chunkIndex += 1;
    buffer = [];
    size = 0;
  };

  blocks.forEach((block) => {
    const nextSize = size + block.textContent.length;
    if (buffer.length > 0 && nextSize > 900) {
      flush();
    }

    buffer.push(block);
    size += block.textContent.length;
  });

  flush();
  return chunks;
}

export function createChunkEmbeddings(
  createId: (prefix: string) => string,
  document: DocumentRecord,
  chunks: ChunkRecord[],
): ChunkEmbeddingRecord[] {
  return chunks.map((chunk) => ({
    id: createId("embedding"),
    orgId: document.orgId,
    matterId: document.matterId,
    chunkId: chunk.id,
    provider: "local-demo",
    model: "deterministic-vector-v1",
    dimensions: embeddingDimensions,
    embedding: createEmbedding(chunk.textContent),
    createdAt: new Date().toISOString(),
  }));
}

export function createSourceSpansAndCitations(
  createId: (prefix: string) => string,
  document: DocumentRecord,
  matterReferenceCode: string,
  pages: DocumentPageRecord[],
  blocks: TextBlockRecord[],
  chunks: ChunkRecord[],
): { sourceSpans: SourceSpanRecord[]; citations: CitationRecord[] } {
  const sourceSpans: SourceSpanRecord[] = [];
  const citations: CitationRecord[] = [];

  chunks.forEach((chunk) => {
    chunk.textBlockIds.forEach((blockId, index) => {
      const block = blocks.find((candidate) => candidate.id === blockId);
      if (!block) {
        return;
      }

      const label = `${matterReferenceCode} · p.${resolvePageNumber(pages, block.pageId)} · ¶${index + 1}`;
      const span: SourceSpanRecord = {
        id: createId("span"),
        orgId: document.orgId,
        matterId: document.matterId,
        documentId: document.id,
        pageId: block.pageId,
        textBlockId: block.id,
        chunkId: chunk.id,
        label,
        quotedText: block.textContent,
        charStart: block.charStart,
        charEnd: block.charEnd,
        createdAt: new Date().toISOString(),
      };

      sourceSpans.push(span);
      citations.push({
        id: createId("citation"),
        orgId: document.orgId,
        matterId: document.matterId,
        documentId: document.id,
        chunkId: chunk.id,
        sourceSpanId: span.id,
        citationLabel: `${document.title} (${label})`,
        citationType: "paragraph",
        createdAt: new Date().toISOString(),
      });
    });
  });

  return { sourceSpans, citations };
}

export function extractMatterIntelligence(
  createId: (prefix: string) => string,
  matter: MatterRecord,
  document: DocumentRecord,
  sourceSpans: SourceSpanRecord[],
): {
  extractedEntities: ExtractedEntityRecord[];
  canonicalEntities: CanonicalEntityRecord[];
  entityAliases: EntityAliasRecord[];
  entityRelationships: EntityRelationshipRecord[];
  extractedEvents: ExtractedEventRecord[];
  matterTimelineEvents: MatterTimelineEventRecord[];
} {
  const extractedEntities: ExtractedEntityRecord[] = [];
  const canonicalEntitiesMap = new Map<string, CanonicalEntityRecord>();
  const entityAliases: EntityAliasRecord[] = [];
  const entityRelationships: EntityRelationshipRecord[] = [];
  const extractedEvents: ExtractedEventRecord[] = [];
  const matterTimelineEvents: MatterTimelineEventRecord[] = [];

  sourceSpans.forEach((span) => {
    const candidates = collectEntityCandidates(span.quotedText);
    const canonicalIdsInSpan = new Set<string>();

    candidates.forEach((candidate) => {
      const extractedEntity: ExtractedEntityRecord = {
        id: createId("entity"),
        orgId: document.orgId,
        matterId: document.matterId,
        documentId: document.id,
        sourceSpanId: span.id,
        chunkId: span.chunkId,
        entityType: candidate.entityType,
        label: candidate.label,
        normalizedLabel: candidate.normalizedLabel,
        confidence: candidate.confidence,
        metadata: {
          extraction: candidate.strategy,
        },
        createdAt: new Date().toISOString(),
      };

      extractedEntities.push(extractedEntity);
      const canonicalKey = `${candidate.entityType}:${candidate.normalizedLabel}`;
      let canonical = canonicalEntitiesMap.get(canonicalKey);

      if (!canonical) {
        canonical = {
          id: createId("canonical"),
          orgId: document.orgId,
          matterId: document.matterId,
          entityType: candidate.entityType,
          preferredLabel: candidate.label,
          normalizedLabel: candidate.normalizedLabel,
          confidence: candidate.confidence,
          reviewStatus: "candidate",
          metadata: {},
          createdAt: new Date().toISOString(),
        };
        canonicalEntitiesMap.set(canonicalKey, canonical);
      }

      canonicalIdsInSpan.add(canonical.id);
      entityAliases.push({
        id: createId("alias"),
        canonicalEntityId: canonical.id,
        extractedEntityId: extractedEntity.id,
        alias: candidate.label,
        createdAt: new Date().toISOString(),
      });
    });

    const canonicalIds = [...canonicalIdsInSpan];
    for (let index = 0; index < canonicalIds.length - 1; index += 1) {
      entityRelationships.push({
        id: createId("relationship"),
        orgId: document.orgId,
        matterId: document.matterId,
        subjectEntityId: canonicalIds[index],
        objectEntityId: canonicalIds[index + 1],
        relationshipType: "co-mentioned-in-source",
        confidence: 0.55,
        evidenceSpanId: span.id,
        reviewStatus: "candidate",
        metadata: {
          sourceLabel: span.label,
        },
        createdAt: new Date().toISOString(),
      });
    }

    const timelineCandidate = collectEventCandidate(span.quotedText);
    if (timelineCandidate) {
      const extractedEvent: ExtractedEventRecord = {
        id: createId("event"),
        orgId: document.orgId,
        matterId: document.matterId,
        documentId: document.id,
        sourceSpanId: span.id,
        chunkId: span.chunkId,
        eventType: timelineCandidate.eventType,
        label: timelineCandidate.label,
        eventDate: timelineCandidate.eventDate,
        eventTimestamp: null,
        confidence: timelineCandidate.confidence,
        metadata: {
          sourceLabel: span.label,
        },
        createdAt: new Date().toISOString(),
      };

      extractedEvents.push(extractedEvent);
    }
  });

  const canonicalEntities = [...canonicalEntitiesMap.values()].sort((left, right) => left.preferredLabel.localeCompare(right.preferredLabel));

  extractedEvents
    .sort(compareEvents)
    .forEach((event, index) => {
      matterTimelineEvents.push({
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
        },
        createdAt: new Date().toISOString(),
      });
    });

  return {
    extractedEntities,
    canonicalEntities,
    entityAliases,
    entityRelationships,
    extractedEvents,
    matterTimelineEvents,
  };
}

function collectEntityCandidates(text: string): Array<{ label: string; normalizedLabel: string; entityType: ExtractedEntityRecord["entityType"]; confidence: number; strategy: string }> {
  const candidates: Array<{ label: string; normalizedLabel: string; entityType: ExtractedEntityRecord["entityType"]; confidence: number; strategy: string }> = [];

  const emailMatches = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [];
  emailMatches.forEach((email) => {
    candidates.push({
      label: email,
      normalizedLabel: email.toLowerCase(),
      entityType: "email",
      confidence: 0.95,
      strategy: "email-regex",
    });
  });

  const moneyMatches = text.match(/\$\s?[0-9,]+(?:\.[0-9]{2})?/g) ?? [];
  moneyMatches.forEach((amount) => {
    candidates.push({
      label: amount,
      normalizedLabel: amount.replace(/\s+/g, ""),
      entityType: "monetary_amount",
      confidence: 0.85,
      strategy: "money-regex",
    });
  });

  const courtMatches = text.match(/([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+)*\s+Court)/g) ?? [];
  courtMatches.forEach((court) => {
    candidates.push({
      label: court,
      normalizedLabel: normalizeLabel(court),
      entityType: "court",
      confidence: 0.8,
      strategy: "court-pattern",
    });
  });

  const orgMatches = text.match(/([A-Z][A-Za-z&]+(?:\s+[A-Z][A-Za-z&]+)*(?:\s+(?:LLC|Inc\.?|Corp\.?|Corporation|Company|Ltd\.?|LLP)))/g) ?? [];
  const organizationNormalizedLabels = new Set<string>();
  orgMatches.forEach((organization) => {
    const normalizedLabel = normalizeLabel(organization);
    organizationNormalizedLabels.add(normalizedLabel);
    candidates.push({
      label: organization,
      normalizedLabel,
      entityType: "organization",
      confidence: 0.76,
      strategy: "org-pattern",
    });
  });

  const personMatches = text.match(/\b([A-Z][a-z]+\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/g) ?? [];
  personMatches.forEach((person) => {
    const normalizedLabel = normalizeLabel(person);
    if (isLikelyPersonLabel(person, normalizedLabel, organizationNormalizedLabels)) {
      candidates.push({
        label: person,
        normalizedLabel,
        entityType: "person",
        confidence: 0.62,
        strategy: "person-pattern",
      });
    }
  });

  const agreementMatches = text.match(/([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+)*\s+Agreement)/g) ?? [];
  agreementMatches.forEach((agreement) => {
    candidates.push({
      label: agreement,
      normalizedLabel: normalizeLabel(agreement),
      entityType: "agreement",
      confidence: 0.74,
      strategy: "agreement-pattern",
    });
  });

  const dateMatches = text.match(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},\s+\d{4}\b/g) ?? [];
  dateMatches.forEach((date) => {
    candidates.push({
      label: date,
      normalizedLabel: normalizeLabel(date),
      entityType: "date",
      confidence: 0.9,
      strategy: "date-pattern",
    });
  });

  return dedupeCandidates(candidates);
}

function collectEventCandidate(text: string): { eventType: string; label: string; eventDate: string | null; confidence: number } | null {
  const matchedPattern = eventPatterns.find((pattern) => pattern.regex.test(text));
  const dateMatch = text.match(eventDateRegex);
  if (!matchedPattern && !dateMatch) {
    return null;
  }

  if (matchedPattern?.type === "filing" && /\bfiling strategy\b/i.test(text)) {
    return null;
  }

  return {
    eventType: matchedPattern?.type ?? "undated_reference",
    label: buildEventLabel(text, matchedPattern?.type ?? "undated_reference", dateMatch?.[0] ?? null),
    eventDate: dateMatch ? toIsoDate(dateMatch[0]) : null,
    confidence: matchedPattern && dateMatch ? 0.8 : 0.55,
  };
}

function dedupeCandidates<T extends { normalizedLabel: string; entityType: string }>(candidates: T[]): T[] {
  const map = new Map<string, T>();
  candidates.forEach((candidate) => {
    const key = `${candidate.entityType}:${candidate.normalizedLabel}`;
    if (!map.has(key)) {
      map.set(key, candidate);
    }
  });
  return [...map.values()];
}

function normalizeLabel(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function isLikelyPersonLabel(
  label: string,
  normalizedLabel: string,
  organizationNormalizedLabels: Set<string>,
): boolean {
  if (organizationNormalizedLabels.has(normalizedLabel)) {
    return false;
  }

  if (label.includes("Court") || label.includes("Agreement")) {
    return false;
  }

  const tokens = label.split(/\s+/).filter(Boolean);
  if (tokens.length < 2) {
    return false;
  }

  const lowerTokens = tokens.map((token) => token.toLowerCase());
  if (disallowedLeadingNameTokens.has(lowerTokens[0])) {
    return false;
  }

  if (lowerTokens.some((token) => monthTokens.has(token))) {
    return false;
  }

  const finalToken = lowerTokens[lowerTokens.length - 1];
  if (organizationSuffixTokens.has(finalToken) || courtSuffixTokens.has(finalToken)) {
    return false;
  }

  return true;
}

function buildEventLabel(text: string, eventType: string, dateText: string | null): string {
  const compact = text.replace(/\s+/g, " ").trim();
  const sentence = compact.split(/(?<=[.!?])\s+/)[0] ?? compact;

  const hearingMatch = sentence.match(/\b(hearing|trial|conference)\b.*?(?:scheduled|set)?/i);
  if (hearingMatch && dateText) {
    return `Court event scheduled for ${dateText}`;
  }

  const terminationEmailMatch = sentence.match(/([A-Z][A-Za-z&]+(?:\s+[A-Z][A-Za-z&]+)*(?:\s+(?:LLC|Inc\.?|Corp\.?|Corporation|Company|Ltd\.?|LLP))?).*?emailed.*?([A-Z][A-Za-z&]+(?:\s+[A-Z][A-Za-z&]+)*(?:\s+(?:LLC|Inc\.?|Corp\.?|Corporation|Company|Ltd\.?|LLP))?).*?(?:contract\s+termination|termination\s+notice)/i);
  if (eventType === "email" && terminationEmailMatch) {
    return `${terminationEmailMatch[1]} emailed ${terminationEmailMatch[2]} about contract termination${dateText ? ` on ${dateText}` : ""}`;
  }

  const emailMatch = sentence.match(/([A-Z][A-Za-z&]+(?:\s+[A-Z][A-Za-z&]+)*(?:\s+(?:LLC|Inc\.?|Corp\.?|Corporation|Company|Ltd\.?|LLP))?).*?emailed.*?([A-Z][A-Za-z&]+(?:\s+[A-Z][A-Za-z&]+)*(?:\s+(?:LLC|Inc\.?|Corp\.?|Corporation|Company|Ltd\.?|LLP))?)/i);
  if (eventType === "email" && emailMatch) {
    return `${emailMatch[1]} emailed ${emailMatch[2]}${dateText ? ` on ${dateText}` : ""}`;
  }

  const approvalMatch = sentence.match(/([A-Z][a-z]+\s+[A-Z][a-z]+).*?approved.*?(\$\s?[0-9,]+(?:\.[0-9]{2})?)/i);
  if (approvalMatch) {
    return `${approvalMatch[1]} approved ${approvalMatch[2]}${dateText ? ` on ${dateText}` : ""}`;
  }

  if (dateText && sentence.length > 140) {
    return `${sentence.slice(0, 100).trim()}... (${dateText})`;
  }

  return sentence.length > 140 ? `${sentence.slice(0, 137).trim()}...` : sentence;
}

function toIsoDate(value: string): string | null {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed.toISOString().slice(0, 10);
}

function compareEvents(left: ExtractedEventRecord, right: ExtractedEventRecord): number {
  if (left.eventDate && right.eventDate) {
    return left.eventDate.localeCompare(right.eventDate);
  }

  if (left.eventDate) {
    return -1;
  }

  if (right.eventDate) {
    return 1;
  }

  return left.createdAt.localeCompare(right.createdAt);
}

function stableHash(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash;
}

function resolvePageNumber(pages: DocumentPageRecord[], pageId: string | null): number {
  if (!pageId) {
    return 1;
  }

  return pages.find((page) => page.id === pageId)?.pageNumber ?? 1;
}