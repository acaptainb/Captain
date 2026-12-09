# 04 — Knowledge and Data Ingestion

## 1. Goal

Captain should be able to ingest a large personal library and selected public datasets into a local, searchable, source-aware database. The system must preserve originals, retain provenance, avoid duplicate work, support incremental imports, and never assume that public visibility means unlimited scraping or redistribution rights.

## 2. Ingestion pipeline

```text
Select files/source
      |
      v
Validate type, size, path, permissions, and source rules
      |
      v
Hash + duplicate check + create import record
      |
      v
Extract content and metadata in background worker
      |
      v
Normalize to canonical document/record structure
      |
      v
Split into sections/chunks with page/chapter/source locations
      |
      v
Optional OCR / classification / tags / embeddings
      |
      v
Write database + full-text index + encrypted object storage
      |
      v
Validate counts, show import summary, make searchable
```

Every stage should be resumable where safe. The app must remain responsive.

## 3. Supported document and data inputs

| Format | Initial support | Notes |
|---|---|---|
| PDF | Yes | Text extraction first; OCR for scans as optional job; retain page numbers. |
| EPUB | Yes | Parse metadata, spine, chapters, anchors, and text. |
| TXT / Markdown | Yes | Preserve headings and offsets. |
| DOCX | Target | Extract paragraphs, headings, tables, and document metadata. |
| HTML | Target | Sanitize and preserve source URL/title/date. |
| CSV | Target | Preview schema, types, encoding, delimiter, and row count. |
| XLSX | Target | Workbook/sheet/row metadata; preserve formulas and values where possible. |
| JSON / XML | Target | Structured tree and searchable fields. |
| Code repositories | Later | File indexing, language detection, symbol index, ignore rules. |
| Images/scans | Later | OCR with language, confidence, and page/image location. |
| Audio | Later | Local transcription with speaker/time metadata if supported. |

## 4. Preserve original, derived, and indexed data separately

Each imported item should have:

- Original file or source reference.
- SHA-256 content hash when practical.
- Original filename and detected media type.
- Source title, author, publisher/site, URL, license/usage note, and import timestamp where available.
- Extracted canonical text.
- Sections/chunks with offsets and location metadata.
- Extraction warnings and parser version.
- Optional OCR output with confidence and page reference.
- Optional generated tags/summary clearly marked as AI-derived.
- Optional embeddings with model/version identifiers.

Do not overwrite the original file with Bionic Reading markup, AI summaries, or normalized text.

## 5. Large collections and databases

- Import in batches with concurrency and memory limits.
- Use streaming parsers for large files where possible.
- Avoid loading an entire 10-GB document collection into memory.
- Support cancel/resume and partial failure reporting.
- Use a durable job queue with checkpoints.
- Show estimated disk use and model/embedding cache growth.
- Allow rebuilding FTS/vector indexes from source data.
- Include backup before destructive bulk operations.
- Provide collection-level export and removal.

## 6. Search strategy

### Stage 1 — Full text

Use SQLite FTS5 for local full-text retrieval over titles, metadata, extracted text, notes, and problem statements the user is permitted to store. FTS5 supports phrase, prefix, and boolean-style queries and ranked results. Use filters for source, date, subject, collection, document type, and module.

### Stage 2 — Semantic search

Add local embeddings and a local vector index after text ingestion, provenance, and exact search are reliable. Store the embedding model name/version and text chunk ID. Embeddings are derived data and can be rebuilt.

### Stage 3 — Hybrid retrieval and reranking

Combine exact matches, metadata filters, semantic similarity, and optional local reranking. Results should show why a source matched and where the relevant passage appears.

## 7. Books, copyright, and personal libraries

Captain is a personal reader and knowledge organizer. The user may import content they own or are permitted to process. Importing a book does not grant the right to redistribute it, share the extracted text, or bypass DRM. The application should not include DRM circumvention. Do not create a service that bulk-republishes copyrighted books. Preserve the original file and keep extracted material in the user's private vault. For source material with uncertain rights, store bibliographic metadata and a link rather than copying the complete content.

The Bionic Reading feature should render a configurable typography layer over imported text. It must not modify or republish the underlying book file. Do not promise that the formatting scientifically improves reading speed or comprehension.

## 8. Competitive-programming problem ingestion

### Source adapter design

Each source adapter implements:
- `discover()` — retrieve available metadata/catalog entries.
- `fetch_metadata()` — IDs, title, tags, rating/difficulty, contest, stats, source URL.
- `fetch_statement()` — only if permitted and technically available under source rules.
- `fetch_editorial_reference()` — store URL/metadata or content only where allowed.
- `sync_delta()` — obtain new/changed records without reimporting everything.
- `respect_limits()` — rate limits, caching, backoff, and user opt-in.

### Initial candidate sources

- Codeforces: official API exposes problemset metadata and tags; it should be the first metadata adapter. Do not assume the API provides the full problem statement or editorial body. Store canonical URLs and user progress locally.
- AtCoder: investigate supported data access, policies, and archive conditions before automated harvesting.
- CSES: support source links and user-provided/authorized materials; verify terms before bulk statement storage.
- Kattis: use public metadata/links and only fetch full content where permitted.
- USACO: use source metadata and links; inspect competition-site usage terms.
- Project Euler: preserve links and user notes; verify content terms before storing full problem statements/solutions.
- ICPC archives: index contest names/problem metadata and source links; only import full statements when rights permit.
- LeetCode: do not scrape protected or restricted content. Use user-provided links, permitted metadata, or licensed/public data sources.

### Categorization

Store source tags separately from Captain tags. Add a taxonomy layer with multiple topics, prerequisite concepts, difficulty estimates, and confidence. Never replace the original platform rating with a local estimate. For a predicted category, store `origin=local_model`, model/version, and confidence.

### Editorial and hint integrity

A hint generated from an official editorial should carry the editorial source ID and passage reference. A hint generated without an authoritative solution must be labeled exploratory. Keep a no-spoiler mode and do not reveal full solutions by default.

## 9. Putnam ingestion

The MAA's official Putnam archive provides recent problem and solution links. Captain should use the official archive as the source of truth for discovery and attribution. Import files the user has obtained or is authorized to use; preserve year, A/B index, source URL, and whether an official solution is available. Do not bulk-republish archive materials or assume reuse permission.

## 10. Market-data ingestion

- Support CSV/Parquet or provider-specific historical data imports.
- Record symbol, exchange, currency, timezone, provider, retrieval date, frequency, adjustment basis, and corporate-action treatment.
- Distinguish raw price, adjusted price, total-return series, and fundamental snapshots.
- Handle missing bars, delisted securities, splits, dividends, and survivorship limitations.
- Persist a data snapshot/version with each backtest so results are reproducible.
- Respect market-data licenses, API terms, retention, and redistribution restrictions.

## 11. AI-generated metadata and quality control

AI may suggest tags, summaries, difficulty, prerequisites, or relationships. Keep generated metadata visibly labeled and editable. Use confidence thresholds and review queues. Never silently convert model guesses into official source data. Keep original extracted text and source references available for correction.

## 12. Import acceptance tests

- Duplicate file does not create a second full record unless the user chooses to keep both.
- Interrupted import resumes or rolls back cleanly.
- Search result returns a stable file/page/chapter reference.
- Rebuilding FTS does not alter original files.
- User can delete an import and its derived indexes according to a clear retention policy.
- A source adapter respects rate limits and records sync history.
- Content with uncertain reuse rights is represented by metadata and a link, not bulk-copied by default.
