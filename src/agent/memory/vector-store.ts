import { mkdir } from "fs/promises";
import { join } from "path";
import { MemoryVectorIndex } from "vectorvault";
import type { SearchHit } from "./types.js";

interface SegmentMetadata {
  segmentIndex: number;
  tags: string[];
  files: string[];
  tier: 2 | 3;
}

interface SessionIndex {
  index: MemoryVectorIndex;
  metadata: Map<number, SegmentMetadata>;
  loaded: boolean;
}

function metadataPath(vectorDir: string): string {
  return join(vectorDir, "segments.meta.json");
}

function indexPath(vectorDir: string): string {
  return join(vectorDir, "vectors.bin");
}

function indexMetaPath(vectorDir: string): string {
  return join(vectorDir, "vectors.meta.jsonl");
}

export class SessionVectorStore {
  private readonly sessions = new Map<string, SessionIndex>();

  constructor(private readonly dimensions: number) {}

  private getSessionIndex(sessionId: string): SessionIndex {
    const existing = this.sessions.get(sessionId);
    if (existing) return existing;
    const created: SessionIndex = {
      index: new MemoryVectorIndex(this.dimensions),
      metadata: new Map<number, SegmentMetadata>(),
      loaded: false,
    };
    this.sessions.set(sessionId, created);
    return created;
  }

  private async ensureLoaded(sessionId: string, vectorDir: string): Promise<SessionIndex> {
    const session = this.getSessionIndex(sessionId);
    if (session.loaded) return session;

    const indexFile = Bun.file(indexPath(vectorDir));
    const metaFile = Bun.file(indexMetaPath(vectorDir));
    if (await indexFile.exists()) {
      if (await metaFile.exists()) {
        session.index.load(indexPath(vectorDir), indexMetaPath(vectorDir));
      }
    }

    const metadataFile = Bun.file(metadataPath(vectorDir));
    if (await metadataFile.exists()) {
      const parsed = await metadataFile.json();
      if (Array.isArray(parsed)) {
        for (const row of parsed) {
          if (
            row &&
            typeof row.segmentIndex === "number" &&
            (row.tier === 2 || row.tier === 3) &&
            Array.isArray(row.tags) &&
            Array.isArray(row.files)
          ) {
            session.metadata.set(row.segmentIndex, {
              segmentIndex: row.segmentIndex,
              tier: row.tier,
              tags: row.tags.filter((v: unknown): v is string => typeof v === "string"),
              files: row.files.filter((v: unknown): v is string => typeof v === "string"),
            });
          }
        }
      }
    }

    session.loaded = true;
    return session;
  }

  private async persist(vectorDir: string, session: SessionIndex): Promise<void> {
    await mkdir(vectorDir, { recursive: true });
    session.index.save(indexPath(vectorDir), indexMetaPath(vectorDir));
    const metadata = Array.from(session.metadata.values()).sort(
      (a, b) => a.segmentIndex - b.segmentIndex,
    );
    await Bun.write(metadataPath(vectorDir), JSON.stringify(metadata, null, 2) + "\n");
  }

  async addOrUpdateSegment(
    sessionId: string,
    vectorDir: string,
    segmentIndex: number,
    vector: number[],
    metadata: Omit<SegmentMetadata, "segmentIndex">,
  ): Promise<void> {
    const session = await this.ensureLoaded(sessionId, vectorDir);
    session.index.add(segmentIndex, vector);
    session.index.build();
    session.metadata.set(segmentIndex, {
      segmentIndex,
      tags: metadata.tags,
      files: metadata.files,
      tier: metadata.tier,
    });
    await this.persist(vectorDir, session);
  }

  async search(
    sessionId: string,
    vectorDir: string,
    queryVector: number[],
    topK: number,
  ): Promise<SearchHit[]> {
    const session = await this.ensureLoaded(sessionId, vectorDir);
    if (session.index.getCount() === 0) return [];
    const searched = session.index.search(queryVector, topK);
    const hits: SearchHit[] = [];
    for (let i = 0; i < searched.ids.length; i++) {
      const segmentIndex = searched.ids[i];
      const meta = session.metadata.get(segmentIndex);
      if (!meta) continue;
      hits.push({
        segmentIndex,
        distance: searched.distances[i] ?? 1,
        tags: meta.tags,
        files: meta.files,
        tier: meta.tier,
      });
    }
    return hits;
  }
}
