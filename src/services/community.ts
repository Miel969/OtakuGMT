export interface PostAnimeRef {
  mediaId: number;
  title: string;
  coverImage: string;
  episode?: number;
}

export interface CommunityReply {
  id: string;
  author: string;
  body: string;
  createdAt: string;
  /** Reply this comment answers; null/undefined means a top-level comment. */
  parentId?: string | null;
}

export interface CommunityReplyNode extends CommunityReply {
  children: CommunityReplyNode[];
}

/** Nest the flat reply list from the API into a comment tree. */
export function buildReplyTree(replies: CommunityReply[]): CommunityReplyNode[] {
  const nodes = new Map<string, CommunityReplyNode>();
  for (const reply of replies) nodes.set(reply.id, { ...reply, children: [] });

  const roots: CommunityReplyNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.parentId ? nodes.get(node.parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }

  const byTime = (a: CommunityReply, b: CommunityReply) =>
    new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  const sortDeep = (list: CommunityReplyNode[]) => {
    list.sort(byTime);
    list.forEach((node) => sortDeep(node.children));
  };
  sortDeep(roots);
  return roots;
}

export function formatCount(value: number): string {
  const trim = (s: string) => (s.endsWith('.0') ? s.slice(0, -2) : s);
  if (value >= 1_000_000) return trim((value / 1_000_000).toFixed(1)) + 'M';
  if (value >= 1_000) return trim((value / 1_000).toFixed(1)) + 'K';
  return String(value);
}

export interface CommunityPost {
  id: string;
  author: string;
  avatarSeed: string;
  /** Post headline. Older worker rows may lack it; the UI falls back to body. */
  title?: string;
  body: string;
  createdAt: string;
  anime?: PostAnimeRef | null;
  likes: number;
  likedByMe: boolean;
  dislikes?: number;
  dislikedByMe?: boolean;
  replies: CommunityReply[];
  /** Baseline likes to seed a fresh feed with; stored server-side as seed_likes. */
  seedLikes?: number;
}

export interface SeedAnime {
  mediaId: number;
  title: string;
  coverImage: string;
  episode?: number;
}

export function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const mins = Math.floor(Math.max(0, Date.now() - then) / 60_000);
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** X-style absolute timestamp for the post detail view, e.g. "10:34 AM · 05 Dec 26". */
export function absoluteTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const time = date
    .toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: true })
    .toUpperCase();
  const day = date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  });
  return `${time} · ${day}`;
}

const AVATAR_PALETTES = [
  'from-purple-600 to-indigo-600',
  'from-cyan-500 to-blue-600',
  'from-pink-500 to-rose-600',
  'from-emerald-500 to-teal-600',
  'from-amber-500 to-orange-600',
  'from-fuchsia-500 to-purple-600',
];

export function avatarGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_PALETTES[hash % AVATAR_PALETTES.length];
}

function minutesAgo(mins: number): string {
  return new Date(Date.now() - mins * 60_000).toISOString();
}

/**
 * Starter posts for a brand-new, empty feed. IDs are stable so multiple clients
 * bootstrapping at once dedupe server-side via INSERT OR IGNORE.
 */
export function buildSeedPosts(anime: SeedAnime[]): CommunityPost[] {
  return [
    {
      id: 'seed-selorm-1',
      author: 'SelormOtaku',
      avatarSeed: 'SelormOtaku',
      title: 'Midnight drop roll call',
      body: 'Accra crew, who else is staying up for the midnight drop? GMT gang, we eat tonight.',
      createdAt: minutesAgo(12),
      anime: anime[0] || null,
      likes: 34,
      seedLikes: 34,
      likedByMe: false,
      dislikes: 2,
      dislikedByMe: false,
      replies: [
        {
          id: 'seed-selorm-1-r1',
          author: 'AmaSenpai',
          body: 'Sleep is temporary, anime is eternal. I am locked in.',
          createdAt: minutesAgo(7),
          parentId: null,
        },
      ],
    },
    {
      id: 'seed-kwame-2',
      author: 'KwameKun',
      avatarSeed: 'KwameKun',
      title: "Last week's cliffhanger was criminal",
      body: 'The writing team owes us answers. I refuse to accept that ending as a season finale.',
      createdAt: minutesAgo(48),
      anime: anime[1] || null,
      likes: 21,
      seedLikes: 21,
      likedByMe: false,
      dislikes: 0,
      dislikedByMe: false,
      replies: [],
    },
    {
      id: 'seed-naa-3',
      author: 'NaaWatcher',
      avatarSeed: 'NaaWatcher',
      title: "Hot take: the OST carries this season",
      body: 'The best part of this season is the soundtrack, not the fight choreography. The composer is carrying whole episodes.',
      createdAt: minutesAgo(133),
      anime: null,
      likes: 47,
      seedLikes: 47,
      likedByMe: false,
      dislikes: 5,
      dislikedByMe: false,
      replies: [
        {
          id: 'seed-naa-3-r1',
          author: 'GojoAccra',
          body: 'Hard disagree but I respect it. Those OP transitions are unreal though.',
          createdAt: minutesAgo(96),
          parentId: null,
        },
        {
          id: 'seed-naa-3-r2',
          author: 'SelormOtaku',
          body: 'The OST is on repeat on the radio tab, no lie.',
          createdAt: minutesAgo(80),
          parentId: 'seed-naa-3-r1',
        },
      ],
    },
    {
      id: 'seed-ama-4',
      author: 'AmaSenpai',
      avatarSeed: 'AmaSenpai',
      title: 'Kumasi watch party this weekend?',
      body: 'Anyone up for a small watch party this weekend? Trying to turn this feed into real-life nakama.',
      createdAt: minutesAgo(310),
      anime: anime[2] || null,
      likes: 29,
      seedLikes: 29,
      likedByMe: false,
      dislikes: 1,
      dislikedByMe: false,
      replies: [],
    },
  ];
}
