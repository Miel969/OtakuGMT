/**
 * Cloudflare Worker: OtakuGMT backend
 *
 *  - Radio metadata (default route): extracts in-stream ICY "StreamTitle" with 15s edge cache.
 *  - Community (/community/*): D1-backed feed for posts, replies and likes so the
 *    social feed syncs across every device.
 */

interface Env {
  DB: D1Database;
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  run(): Promise<unknown>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
  exec(query: string): Promise<unknown>;
}

interface CommunityContext {
  DB: D1Database;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

// ---------------------------------------------------------------------------
// Radio metadata
// ---------------------------------------------------------------------------

// Map of station identifiers to their underlying direct Icecast/Shoutcast stream mounts
const STATION_STREAM_MAP: Record<string, string> = {
  'jpop-powerplay': 'https://kathy.torontocast.com/powerplay',
  'asia-dream-japan': 'https://quincy.torontocast.com/JapanHits',
  'fm-setagaya': 'https://fmsetagaya834.out.airtime.pro/fmsetagaya834_a',
  'listen-moe': 'https://listen.moe/fallback',
};

// Values relay servers report when a station has no live source — never real songs.
// "834music" is FM Setagaya's automation placeholder.
const OFF_AIR_PLACEHOLDERS = new Set([
  'offline',
  'airtime',
  'airtime!',
  'auto dj',
  'autodj',
  '834music',
  'unknown',
  'n/a',
]);

function isPlaceholderValue(text: string | null | undefined): boolean {
  if (!text) return true;
  const normalized = text.trim().toLowerCase();
  return normalized.length < 2 || OFF_AIR_PLACEHOLDERS.has(normalized);
}

async function handleRadio(request: Request, url: URL, ctx: ExecutionContext): Promise<Response> {
  // Handle CORS preflight
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      },
    });
  }

  const stationId = url.searchParams.get('station') || 'jpop-powerplay';
  const streamUrl = STATION_STREAM_MAP[stationId];

  if (!streamUrl) {
    return new Response(JSON.stringify({ error: 'Unknown station id' }), {
      status: 400,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
    });
  }

  // Check Cloudflare Edge Cache API first (15-second TTL per station)
  const cacheKey = new Request(url.toString());
  const cache = caches.default;
  let response = await cache.match(cacheKey);

  if (response) {
    return response;
  }

  try {
    // Connect to the stream asking for in-band ICY metadata
    const streamRes = await fetch(streamUrl, {
      headers: {
        'Icy-MetaData': '1',
        'User-Agent': 'OtakuGMT-Worker/1.0',
      },
    });

    const metaintHeader = streamRes.headers.get('icy-metaint');
    const icyName = streamRes.headers.get('icy-name') || stationId;
    const icyGenre = streamRes.headers.get('icy-genre') || '';

    let songTitle = '';

    if (metaintHeader && streamRes.body) {
      const metaint = parseInt(metaintHeader, 10);
      const reader = streamRes.body.getReader();
      let bytesAccumulated = 0;
      let metadataLength = 0;
      let rawBuffer = new Uint8Array(0);

      // Read just enough chunks to pass the first audio block and read the metadata string
      while (true) {
        const { done, value } = await reader.read();
        if (done || !value) break;

        const newBuffer = new Uint8Array(rawBuffer.length + value.length);
        newBuffer.set(rawBuffer);
        newBuffer.set(value, rawBuffer.length);
        rawBuffer = newBuffer;
        bytesAccumulated = rawBuffer.length;

        // Check if we reached the metadata position
        if (bytesAccumulated > metaint) {
          metadataLength = rawBuffer[metaint] * 16;
          if (metadataLength > 0 && bytesAccumulated >= metaint + 1 + metadataLength) {
            const metaSlice = rawBuffer.slice(metaint + 1, metaint + 1 + metadataLength);
            const metaText = new TextDecoder('utf-8').decode(metaSlice);
            const match = metaText.match(/StreamTitle='(.*?)';/);
            if (match && match[1]) {
              songTitle = match[1].trim();
            }
            break;
          } else if (metadataLength === 0) {
            break;
          }
        }

        // Safety guard: cancel reading after ~64KB so we never hold stream open
        if (bytesAccumulated > 65536) {
          break;
        }
      }

      // Cancel connection immediately after extracting the title
      await reader.cancel();
    }

    // Format response: split "Artist - Title" if present
    let artist = icyName;
    let title = songTitle || icyName;

    if (songTitle.includes(' - ')) {
      const parts = songTitle.split(' - ');
      artist = parts[0].trim();
      title = parts.slice(1).join(' - ').trim();
    }

    // Off-air relays report placeholder titles (or none at all) — normalize those.
    // Check the split title too: Setagaya sends "Airtime - offline" while off-air.
    const isOffAir = isPlaceholderValue(songTitle) || isPlaceholderValue(title);
    const payload = isOffAir
      ? {
          stationId,
          artist: stationId,
          title: 'Live Broadcast',
          fullTitle: 'Live Broadcast',
          genre: icyGenre,
          isOffAir: true,
          updatedAt: new Date().toISOString(),
        }
      : {
          stationId,
          artist,
          title,
          fullTitle: songTitle || `${artist} - ${title}`,
          genre: icyGenre,
          updatedAt: new Date().toISOString(),
        };

    response = new Response(JSON.stringify(payload), {
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        // Cache on Cloudflare Edge for 15 seconds, client for 10 seconds
        'Cache-Control': 'public, max-age=10, s-maxage=15',
      },
    });

    // Put response into Cloudflare Edge Cache
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        stationId,
        artist: stationId,
        title: 'Live Broadcast',
        error: err.message || 'Stream metadata unreachable',
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'public, max-age=5',
        },
      }
    );
  }
}

// ---------------------------------------------------------------------------
// Community feed (D1)
// ---------------------------------------------------------------------------

// D1's exec() is unreliable with multi-statement strings, so run each DDL
// statement on its own via prepared statements.
const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS posts (
    id TEXT PRIMARY KEY,
    author TEXT NOT NULL,
    body TEXT NOT NULL,
    anime_media_id INTEGER,
    anime_title TEXT,
    anime_cover TEXT,
    anime_episode INTEGER,
    seed_likes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS replies (
    id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL,
    author TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS likes (
    post_id TEXT NOT NULL,
    user_key TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (post_id, user_key)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_posts_created ON posts(created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_replies_post ON replies(post_id)`,
];

// Run the schema once per isolate (cheap no-op afterwards).
let schemaReady: Promise<void> | null = null;
function ensureSchema(db: D1Database): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      for (const statement of SCHEMA_STATEMENTS) {
        await db.prepare(statement).run();
      }
      // Migration: replies gained a parent_id column for threaded comments.
      const columns = await db.prepare('PRAGMA table_info(replies)').all<{ name: string }>();
      const hasParentId = (columns.results || []).some((column) => column.name === 'parent_id');
      if (!hasParentId) {
        await db.prepare('ALTER TABLE replies ADD COLUMN parent_id TEXT').run();
      }
    })().catch((err) => {
      schemaReady = null; // allow a retry on the next request
      throw err;
    });
  }
  return schemaReady;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

function cleanText(value: unknown, maxLen: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
}

async function readJson(request: Request): Promise<Record<string, any>> {
  try {
    const data = await request.json();
    return data && typeof data === 'object' ? (data as Record<string, any>) : {};
  } catch {
    return {};
  }
}

function normalizeAnime(input: any): {
  mediaId: number | null;
  title: string | null;
  cover: string | null;
  episode: number | null;
} {
  if (!input || typeof input !== 'object') {
    return { mediaId: null, title: null, cover: null, episode: null };
  }
  return {
    mediaId: Number.isFinite(input.mediaId) ? Number(input.mediaId) : null,
    title: cleanText(input.title, 200) || null,
    cover: cleanText(input.coverImage, 500) || null,
    episode: Number.isFinite(input.episode) ? Number(input.episode) : null,
  };
}

async function handleCommunity(request: Request, url: URL, env: CommunityContext): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { headers: CORS_HEADERS });
  }

  const db = env.DB;
  if (!db) {
    return json({ error: 'Missing D1 binding "DB"' }, 500);
  }

  try {
    await ensureSchema(db);

    // Support both /community/... and /api/community/... (dev proxy rewrites, but be lenient).
    const rest = url.pathname
      .replace(/^\/api/, '')
      .replace(/^\/community/, '');

    // GET /posts?user=<key>
    if (request.method === 'GET' && (rest === '/posts' || rest === '/posts/')) {
      const userKey = cleanText(url.searchParams.get('user'), 80).toLowerCase();

      const rows = await db
        .prepare(
          `SELECT p.id, p.author, p.body, p.anime_media_id, p.anime_title, p.anime_cover,
                  p.anime_episode, p.seed_likes, p.created_at,
                  (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_rows,
                  EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_key = ?) AS liked_by_me
           FROM posts p
           ORDER BY p.created_at DESC
           LIMIT 100`
        )
        .bind(userKey)
        .all<any>();

      const list = rows.results || [];

      const repliesByPost = new Map<string, any[]>();
      const ids = list.map((r) => r.id);
      if (ids.length > 0) {
        const placeholders = ids.map(() => '?').join(',');
        const replyRes = await db
          .prepare(
            `SELECT id, post_id, author, body, created_at, parent_id
             FROM replies WHERE post_id IN (${placeholders})
             ORDER BY created_at ASC`
          )
          .bind(...ids)
          .all<any>();
        for (const r of replyRes.results || []) {
          if (!repliesByPost.has(r.post_id)) repliesByPost.set(r.post_id, []);
          repliesByPost.get(r.post_id)!.push({
            id: r.id,
            author: r.author,
            body: r.body,
            createdAt: r.created_at,
            parentId: r.parent_id ?? null,
          });
        }
      }

      const posts = list.map((r) => ({
        id: r.id,
        author: r.author,
        body: r.body,
        createdAt: r.created_at,
        anime:
          r.anime_media_id != null
            ? {
                mediaId: r.anime_media_id,
                title: r.anime_title,
                coverImage: r.anime_cover,
                episode: r.anime_episode ?? undefined,
              }
            : null,
        likes: (r.seed_likes || 0) + (r.like_rows || 0),
        likedByMe: Boolean(r.liked_by_me),
        replies: repliesByPost.get(r.id) || [],
      }));

      return json({ posts });
    }

    // POST /posts
    if (request.method === 'POST' && (rest === '/posts' || rest === '/posts/')) {
      const payload = await readJson(request);
      const body = cleanText(payload.body, 1000);
      const author = cleanText(payload.author, 60) || 'Otaku';
      if (!body) return json({ error: 'Post body is required' }, 400);

      const id = cleanText(payload.id, 80) || crypto.randomUUID();
      const anime = normalizeAnime(payload.anime);
      const seedLikes = Number.isFinite(payload.seedLikes)
        ? Math.max(0, Math.floor(Number(payload.seedLikes)))
        : 0;
      const createdAt = new Date().toISOString();

      await db
        .prepare(
          `INSERT OR IGNORE INTO posts
             (id, author, body, anime_media_id, anime_title, anime_cover, anime_episode, seed_likes, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(id, author, body, anime.mediaId, anime.title, anime.cover, anime.episode, seedLikes, createdAt)
        .run();

      return json(
        {
          post: {
            id,
            author,
            body,
            createdAt,
            anime:
              anime.mediaId != null
                ? {
                    mediaId: anime.mediaId,
                    title: anime.title,
                    coverImage: anime.cover,
                    episode: anime.episode ?? undefined,
                  }
                : null,
            likes: seedLikes,
            likedByMe: false,
            replies: [],
          },
        },
        201
      );
    }

    // POST /posts/:id/replies
    const replyMatch = rest.match(/^\/posts\/([^/]+)\/replies\/?$/);
    if (request.method === 'POST' && replyMatch) {
      const postId = decodeURIComponent(replyMatch[1]);
      const exists = await db.prepare('SELECT 1 AS ok FROM posts WHERE id = ?').bind(postId).first();
      if (!exists) return json({ error: 'Post not found' }, 404);

      const payload = await readJson(request);
      const body = cleanText(payload.body, 1000);
      if (!body) return json({ error: 'Reply body is required' }, 400);
      const author = cleanText(payload.author, 60) || 'Otaku';
      const id = cleanText(payload.id, 80) || crypto.randomUUID();
      const createdAt = new Date().toISOString();

      const parentReplyId = cleanText(payload.parentReplyId, 80) || null;
      if (parentReplyId) {
        const parent = await db
          .prepare('SELECT post_id FROM replies WHERE id = ?')
          .bind(parentReplyId)
          .first<{ post_id: string }>();
        if (!parent || parent.post_id !== postId) {
          return json({ error: 'Parent reply not found on this post' }, 400);
        }
      }

      await db
        .prepare(
          'INSERT OR IGNORE INTO replies (id, post_id, parent_id, author, body, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .bind(id, postId, parentReplyId, author, body, createdAt)
        .run();

      return json({ reply: { id, author, body, createdAt, parentId: parentReplyId } }, 201);
    }

    // POST /posts/:id/like  (toggle)
    const likeMatch = rest.match(/^\/posts\/([^/]+)\/like\/?$/);
    if (request.method === 'POST' && likeMatch) {
      const postId = decodeURIComponent(likeMatch[1]);
      const payload = await readJson(request);
      const userKey = cleanText(payload.userKey, 80).toLowerCase();
      if (!userKey) return json({ error: 'userKey is required' }, 400);

      const post = await db
        .prepare('SELECT seed_likes FROM posts WHERE id = ?')
        .bind(postId)
        .first<{ seed_likes: number }>();
      if (!post) return json({ error: 'Post not found' }, 404);

      const existing = await db
        .prepare('SELECT 1 AS ok FROM likes WHERE post_id = ? AND user_key = ?')
        .bind(postId, userKey)
        .first();

      if (existing) {
        await db
          .prepare('DELETE FROM likes WHERE post_id = ? AND user_key = ?')
          .bind(postId, userKey)
          .run();
      } else {
        await db
          .prepare('INSERT OR IGNORE INTO likes (post_id, user_key, created_at) VALUES (?, ?, ?)')
          .bind(postId, userKey, new Date().toISOString())
          .run();
      }

      const count = await db
        .prepare('SELECT COUNT(*) AS c FROM likes WHERE post_id = ?')
        .bind(postId)
        .first<{ c: number }>();

      return json({
        likes: (post.seed_likes || 0) + (count?.c || 0),
        likedByMe: !existing,
      });
    }

    return json({ error: 'Not found' }, 404);
  } catch (err: any) {
    return json({ error: err?.message || 'Community API error' }, 500);
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api/, '');

    if (path === '/community' || path.startsWith('/community/')) {
      return handleCommunity(request, url, env as unknown as CommunityContext);
    }

    return handleRadio(request, url, ctx);
  },
};
