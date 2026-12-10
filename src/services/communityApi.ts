import { type CommunityPost, type CommunityReply, type PostAnimeRef } from './community';

/**
 * Production worker origin. The `/community` routes live on the same Cloudflare
 * Worker that serves radio metadata. In dev we use the relative `/api/community`
 * path, which Vite proxies to a local `wrangler dev` instance (local D1).
 */
const PROD_WORKER_ORIGIN = 'https://otakugmt-radio-metadata.mefiance999.workers.dev';

function endpoint(path: string): string {
  return import.meta.env.PROD ? `${PROD_WORKER_ORIGIN}/community${path}` : `/api/community${path}`;
}

export interface DraftPost {
  id?: string;
  author: string;
  title?: string;
  body: string;
  anime?: PostAnimeRef | null;
  seedLikes?: number;
}

export interface DraftReply {
  id?: string;
  author: string;
  body: string;
  /** Parent comment id when replying to another comment; omit for a top-level comment. */
  parentReplyId?: string | null;
}

interface RawReply {
  id: string;
  author: string;
  body: string;
  createdAt: string;
  parentId?: string | null;
}

interface RawPost {
  id: string;
  author: string;
  title?: string;
  body: string;
  createdAt: string;
  anime: PostAnimeRef | null;
  likes: number;
  likedByMe: boolean;
  dislikes?: number;
  dislikedByMe?: boolean;
  replies: RawReply[];
}

function mapPost(raw: RawPost): CommunityPost {
  return {
    id: raw.id,
    author: raw.author,
    avatarSeed: raw.author,
    title: raw.title,
    body: raw.body,
    createdAt: raw.createdAt,
    anime: raw.anime,
    likes: raw.likes,
    likedByMe: raw.likedByMe,
    dislikes: raw.dislikes ?? 0,
    dislikedByMe: raw.dislikedByMe ?? false,
    replies: (raw.replies || []).map((reply) => ({ ...reply, parentId: reply.parentId ?? null })),
  };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(endpoint(path), {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    let detail = '';
    try {
      const data = await res.json();
      detail = (data as { error?: string }).error || '';
    } catch {
      // ignore non-JSON error bodies
    }
    throw new Error(detail || `Community API error ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function listPosts(userKey: string): Promise<CommunityPost[]> {
  const data = await request<{ posts: RawPost[] }>(`/posts?user=${encodeURIComponent(userKey)}`);
  return (data.posts || []).map(mapPost);
}

export async function createPost(draft: DraftPost): Promise<CommunityPost> {
  const data = await request<{ post: RawPost }>('/posts', {
    method: 'POST',
    body: JSON.stringify(draft),
  });
  return mapPost(data.post);
}

export async function addReply(postId: string, draft: DraftReply): Promise<CommunityReply> {
  const data = await request<{ reply: RawReply }>(
    `/posts/${encodeURIComponent(postId)}/replies`,
    { method: 'POST', body: JSON.stringify(draft) }
  );
  return data.reply;
}

export async function toggleLike(
  postId: string,
  userKey: string
): Promise<{ likes: number; likedByMe: boolean }> {
  return request<{ likes: number; likedByMe: boolean }>(
    `/posts/${encodeURIComponent(postId)}/like`,
    { method: 'POST', body: JSON.stringify({ userKey }) }
  );
}
