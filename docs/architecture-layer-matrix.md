# Architecture Layer Matrix

## Current Mapping

| Platform Layer | Target Capability | Current Repo Coverage | Current Status | Main Gaps |
| --- | --- | --- | --- | --- |
| Layer 1 | Document storage and ingestion | organizations, matters, documents, document_versions, ingestion_jobs, document_artifacts, document_pages | Partially modeled | no running upload flow, no OCR/parser workers, no attachment linkage, no retry orchestration UI |
| Layer 2 | Retrieval, citations, cross-document reasoning | text_blocks, chunks, chunk_embeddings, source_spans, citations, retrieval_runs, retrieval_results | Modeled after this step | no execution pipeline for chunking/embedding, no hybrid ranking service, no answer assembly |
| Layer 3 | Timeline extraction and chronology | none yet | Not started | extracted events, normalized dates, canonical timelines, review state |
| Layer 4 | Entity extraction and relationships | none yet | Not started | extracted entities, canonical entities, aliases, resolution, relationship edges |
| Layer 5 | Knowledge graph and litigation intelligence | none yet | Not started | graph nodes, graph edges, evidence links, materialized matter intelligence views |
| Layer 6 | Copilot workflows | conversations, conversation_messages, memory_entries | Very early substrate only | no orchestration, no drafting workflows, no evidence-grounded task flows |

## Build Order Rationale

1. Layer 1 must become operational before higher-order intelligence is trusted.
2. Layer 2 must exist before timelines and entities so every later inference can point to evidence.
3. Layers 3 and 4 should produce normalized legal facts before Layer 5 builds graph projections on top.
4. Layer 6 should consume all previous layers rather than compensating for missing substrate.

## Immediate Priority Stack

### 1. Operationalize Layer 1

- add upload session handling
- add parser and OCR execution contracts
- add artifact lineage rules
- add attachment and email threading support

### 2. Operationalize Layer 2

- add chunk generation pipeline
- add embedding generation pipeline
- add hybrid retrieval service
- add citation rendering rules tied to source spans

### 3. Add Structured Matter Intelligence

- add event extraction and chronology tables
- add entity extraction and resolution tables
- add human review and confidence tracking

## Guardrails

- Do not treat conversations as the system of record.
- Do not skip source-span fidelity just to get search working quickly.
- Do not build timeline or drafting features on uncited retrieval.
- Do not introduce a separate graph database before relational graph projections are insufficient.