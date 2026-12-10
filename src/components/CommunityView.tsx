import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Users,
  MessageCircle,
  ThumbsUp,
  ThumbsDown,
  Film,
  Send,
  Loader2,
  RefreshCw,
  Search,
  Check,
  X,
} from 'lucide-react';
import { type AiringScheduleItem } from '../services/anilist';
import { type UserProfile } from '../services/authService';
import {
  type CommunityPost,
  type CommunityReply,
  type CommunityReplyNode,
  type PostAnimeRef,
  type SeedAnime,
  avatarGradient,
  buildReplyTree,
  buildSeedPosts,
  formatCount,
  relativeTime,
} from '../services/community';
import { listPosts, createPost, addReply, toggleLike } from '../services/communityApi';

interface CommunityViewProps {
  schedule: AiringScheduleItem[];
  userProfile: UserProfile;
  onRequireAuth: () => void;
  onOpenAnime: (item: AiringScheduleItem) => void;
  openPostId: string | null;
  onOpenPost: (id: string | null) => void;
  openAuthor: string | null;
  onOpenAuthor: (name: string | null) => void;
  composeOpen: boolean;
  onCloseCompose: () => void;
  sort: 'latest' | 'top';
  onSortChange: (sort: 'latest' | 'top') => void;
}

function toAnimeRef(item: AiringScheduleItem): PostAnimeRef {
  return {
    mediaId: item.media.id,
    title: item.media.title.english || item.media.title.romaji,
    coverImage: item.media.coverImage.large,
    episode: item.episode,
  };
}

function handleFor(name: string): string {
  return '@' + name.replace(/\s+/g, '').toLowerCase();
}

/** The "Replying to" label already names the target, so hide a leading mention of that same user in the body. */
function stripTargetMention(body: string, handle: string): string {
  if (!body.toLowerCase().startsWith(handle.toLowerCase())) return body;
  const rest = body.slice(handle.length);
  if (rest && !/^[\s,;:]/.test(rest)) return body;
  return rest.replace(/^[\s,;:]+/, '');
}

function Avatar({
  name,
  src,
  size = 'md',
}: {
  name: string;
  src?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const sizing =
    size === 'sm'
      ? 'w-8 h-8 text-xs'
      : size === 'xl'
        ? 'w-16 h-16 text-xl'
        : size === 'lg'
          ? 'w-11 h-11 text-base'
          : 'w-10 h-10 text-sm';
  if (src) {
    return <img src={src} alt="" className={`rounded-full object-cover flex-shrink-0 ${sizing}`} />;
  }
  return (
    <div
      className={`rounded-full bg-gradient-to-tr ${avatarGradient(name)} flex items-center justify-center text-white font-bold flex-shrink-0 ${sizing}`}
    >
      {name.charAt(0).toUpperCase()}
    </div>
  );
}

function AnimeTagCard({
  anime,
  onOpen,
  large = false,
}: {
  anime: PostAnimeRef;
  onOpen: (ref: PostAnimeRef) => void;
  large?: boolean;
}) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        onOpen(anime);
      }}
      className={`mt-2.5 flex items-center rounded-2xl border border-white/10 bg-white/[0.02] text-left transition-colors hover:border-purple-500/40 hover:bg-purple-500/5 ${
        large ? 'w-full gap-4 p-3 pr-4' : 'w-fit max-w-full gap-3 p-2 pr-4'
      }`}
    >
      <img
        src={anime.coverImage}
        alt={anime.title}
        className={`flex-shrink-0 object-cover ${
          large ? 'h-28 w-20 rounded-xl' : 'h-20 w-14 rounded-lg'
        }`}
        loading="lazy"
      />
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          Airing this week
        </p>
        <p
          className={`mt-0.5 line-clamp-2 font-semibold text-slate-200 ${
            large ? 'text-base' : 'text-sm'
          }`}
        >
          {anime.title}
        </p>
        {anime.episode != null && (
          <p
            className={`mt-0.5 font-mono text-purple-300 ${large ? 'text-xs' : 'text-[11px]'}`}
          >
            Episode {anime.episode}
          </p>
        )}
      </div>
    </button>
  );
}

type VoteDirection = 'like' | 'dislike';

function VoteBar({
  post,
  onVote,
  onComment,
}: {
  post: CommunityPost;
  onVote: (id: string, vote: VoteDirection) => void;
  onComment: () => void;
}) {
  const pill =
    'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors';
  const dislikes = post.dislikes ?? 0;

  return (
    <div
      className="mb-1 mt-2.5 flex items-center gap-1.5"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        onClick={() => onVote(post.id, 'like')}
        title={post.likedByMe ? 'Remove like' : 'Like'}
        className={`${pill} ${
          post.likedByMe
            ? 'border-purple-500/40 bg-purple-500/15 text-purple-300'
            : 'border-white/10 bg-white/[0.03] text-slate-400 hover:border-purple-500/30 hover:text-purple-300'
        }`}
      >
        <ThumbsUp className="h-3.5 w-3.5" />
        <span className="tabular-nums">{formatCount(post.likes)}</span>
      </button>

      <button
        onClick={() => onVote(post.id, 'dislike')}
        title={post.dislikedByMe ? 'Remove dislike' : 'Dislike'}
        className={`${pill} ${
          post.dislikedByMe
            ? 'border-slate-400/40 bg-slate-400/15 text-slate-200'
            : 'border-white/10 bg-white/[0.03] text-slate-500 hover:border-white/20 hover:text-slate-300'
        }`}
      >
        <ThumbsDown className="h-3.5 w-3.5" />
        {dislikes > 0 && <span className="tabular-nums">{formatCount(dislikes)}</span>}
      </button>

      <button
        onClick={onComment}
        title="Comments"
        className={`${pill} border-white/10 bg-white/[0.03] text-slate-400 hover:border-purple-500/30 hover:text-purple-300`}
      >
        <MessageCircle className="h-3.5 w-3.5" />
        {post.replies.length > 0 && (
          <span className="tabular-nums">{formatCount(post.replies.length)}</span>
        )}
      </button>
    </div>
  );
}

function PostRow({
  post,
  onOpen,
  onVote,
  onOpenAnime,
  onOpenAuthor,
  avatarSrc,
}: {
  post: CommunityPost;
  onOpen: (id: string) => void;
  onVote: (id: string, vote: VoteDirection) => void;
  onOpenAnime: (ref: PostAnimeRef) => void;
  onOpenAuthor: (author: string) => void;
  avatarSrc?: string;
}) {
  const headline = post.title || post.body;
  const preview = post.title ? post.body : '';

  return (
    <article
      onClick={() => onOpen(post.id)}
      className="cursor-pointer border-b border-white/[0.06] px-4 pb-1 pt-3 transition-colors hover:bg-white/[0.02]"
    >
      <div className="flex items-center gap-2 text-xs">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenAuthor(post.author);
          }}
          className="flex-shrink-0 rounded-full transition-opacity hover:opacity-80"
          aria-label={`Open ${post.author}'s profile`}
        >
          <Avatar name={post.avatarSeed || post.author} src={avatarSrc} size="sm" />
        </button>
        <span className="truncate font-semibold text-slate-300">{post.author}</span>
        <span className="flex-shrink-0 text-slate-600">·</span>
        <span className="flex-shrink-0 font-mono text-slate-500">
          {relativeTime(post.createdAt)}
        </span>
      </div>

      <h3 className="mt-2 line-clamp-3 font-['Space_Grotesk'] text-[17px] font-bold leading-snug text-white">
        {headline}
      </h3>

      {preview && (
        <p className="mt-1 line-clamp-2 whitespace-pre-wrap break-words text-sm leading-snug text-slate-400">
          {preview}
        </p>
      )}

      {post.anime && <AnimeTagCard anime={post.anime} onOpen={onOpenAnime} />}

      <VoteBar post={post} onVote={onVote} onComment={() => onOpen(post.id)} />
    </article>
  );
}

interface ReplyItemProps {
  node: CommunityReplyNode;
  depth: number;
  postId: string;
  userProfile: UserProfile;
  /** id → author for every reply on the post, used to label reply targets. */
  replyAuthors: Map<string, string>;
  onRequireAuth: () => void;
  onReplyAdded: (postId: string, reply: CommunityReply) => void;
  onOpenAuthor: (author: string) => void;
  resolveAvatar: (name: string) => string | undefined;
}

function ReplyItem({
  node,
  depth,
  postId,
  userProfile,
  replyAuthors,
  onRequireAuth,
  onReplyAdded,
  onOpenAuthor,
  resolveAvatar,
}: ReplyItemProps) {
  const [composerOpen, setComposerOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(false);

  const parentAuthor = node.parentId ? replyAuthors.get(node.parentId) : undefined;
  const bodyText = parentAuthor
    ? stripTargetMention(node.body, handleFor(parentAuthor))
    : node.body;

  const toggleComposer = () => setComposerOpen((open) => !open);

  const submit = async () => {
    const body = draft.trim();
    if (!body) return;
    if (!userProfile.isLoggedIn) {
      onRequireAuth();
      return;
    }
    setSending(true);
    setError(false);
    try {
      const reply = await addReply(postId, {
        author: userProfile.username,
        body,
        parentReplyId: node.id,
      });
      onReplyAdded(postId, reply);
      setDraft('');
      setComposerOpen(false);
    } catch {
      setError(true);
    } finally {
      setSending(false);
    }
  };

  const hasChildren = node.children.length > 0;

  return (
    <div>
      <div className="flex gap-3 px-4 py-3 transition-colors hover:bg-white/[0.015]">
        <button
          type="button"
          onClick={() => onOpenAuthor(node.author)}
          className="h-fit flex-shrink-0 rounded-full transition-opacity hover:opacity-80"
          aria-label={`Open ${node.author}'s profile`}
        >
          <Avatar name={node.author} src={resolveAvatar(node.author)} size="sm" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5 text-[13px]">
            <span className="truncate font-bold text-white">{node.author}</span>
            <span className="truncate text-slate-500">{handleFor(node.author)}</span>
            <span className="flex-shrink-0 text-slate-600">·</span>
            <span className="flex-shrink-0 font-mono text-slate-500">
              {relativeTime(node.createdAt)}
            </span>
          </div>
          {parentAuthor && (
            <p className="mt-0.5 text-[11px] text-slate-500">
              Replying to{' '}
              <span className="font-semibold text-purple-300">{handleFor(parentAuthor)}</span>
            </p>
          )}
          <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-200">
            {bodyText}
          </p>

          <div className="-ml-2 mt-0.5 flex items-center">
            <button
              onClick={toggleComposer}
              className={`group flex items-center gap-1 transition-colors ${
                composerOpen ? 'text-purple-400' : 'text-slate-500 hover:text-purple-400'
              }`}
              title="Reply"
            >
              <span className="rounded-full p-2 transition-colors group-hover:bg-purple-500/10">
                <MessageCircle className="h-4 w-4" />
              </span>
              <span className="text-[11px] font-semibold">
                {hasChildren ? formatCount(node.children.length) : 'Reply'}
              </span>
            </button>
          </div>

          {composerOpen && (
            <div className="mt-1.5 flex items-center gap-2">
              <Avatar
                name={
                  userProfile.isLoggedIn
                    ? userProfile.avatarSeed || userProfile.username
                    : 'Guest'
                }
                src={userProfile.isLoggedIn ? userProfile.avatarUrl : undefined}
                size="sm"
              />
              <input
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setError(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submit();
                }}
                placeholder={`Reply to ${handleFor(node.author)}`}
                autoFocus
                className="flex-1 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 transition-colors focus:border-purple-500 focus:outline-none"
              />
              <button
                onClick={submit}
                disabled={!draft.trim() || sending}
                className="flex-shrink-0 rounded-full bg-purple-600 px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-purple-500 disabled:opacity-40"
              >
                {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Reply'}
              </button>
            </div>
          )}
          {error && <p className="mt-1 text-[11px] text-red-400">Could not send. Try again.</p>}
        </div>
      </div>

      {hasChildren && (
        <div className={depth < 1 ? 'ml-8 border-l border-white/[0.07]' : 'border-l border-white/[0.07]'}>
          {node.children.map((child) => (
            <ReplyItem
              key={child.id}
              node={child}
              depth={depth + 1}
              postId={postId}
              userProfile={userProfile}
              replyAuthors={replyAuthors}
              onRequireAuth={onRequireAuth}
              onReplyAdded={onReplyAdded}
              onOpenAuthor={onOpenAuthor}
              resolveAvatar={resolveAvatar}
            />
          ))}
        </div>
      )}
    </div>
  );
}

interface ThreadViewProps {
  post: CommunityPost;
  userProfile: UserProfile;
  onVote: (id: string, vote: VoteDirection) => void;
  onOpenAnime: (ref: PostAnimeRef) => void;
  onRequireAuth: () => void;
  onReplyAdded: (postId: string, reply: CommunityReply) => void;
  onOpenAuthor: (author: string) => void;
  resolveAvatar: (name: string) => string | undefined;
}

function ThreadView({
  post,
  userProfile,
  onVote,
  onOpenAnime,
  onRequireAuth,
  onReplyAdded,
  onOpenAuthor,
  resolveAvatar,
}: ThreadViewProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(false);
  const composerRef = useRef<HTMLInputElement>(null);

  const submit = async () => {
    const body = draft.trim();
    if (!body) return;
    if (!userProfile.isLoggedIn) {
      onRequireAuth();
      return;
    }
    setSending(true);
    setError(false);
    try {
      const reply = await addReply(post.id, { author: userProfile.username, body });
      onReplyAdded(post.id, reply);
      setDraft('');
    } catch {
      setError(true);
    } finally {
      setSending(false);
    }
  };

  const tree = buildReplyTree(post.replies);
  const replyAuthors = useMemo(() => {
    const map = new Map<string, string>();
    for (const reply of post.replies) map.set(reply.id, reply.author);
    return map;
  }, [post.replies]);

  return (
    <div className="mx-auto w-full max-w-xl pb-36">
      <article className="px-4 pt-4">
        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => onOpenAuthor(post.author)}
            className="flex-shrink-0 rounded-full transition-opacity hover:opacity-80"
            aria-label={`Open ${post.author}'s profile`}
          >
            <Avatar name={post.avatarSeed || post.author} src={resolveAvatar(post.author)} size="sm" />
          </button>
          <span className="truncate font-semibold text-slate-300">{post.author}</span>
          <span className="flex-shrink-0 text-slate-600">·</span>
          <span className="flex-shrink-0 font-mono text-slate-500">
            {relativeTime(post.createdAt)}
          </span>
        </div>

        <h1 className="mt-2 font-['Space_Grotesk'] text-xl font-bold leading-snug text-white">
          {post.title || post.body}
        </h1>

        {post.anime && <AnimeTagCard anime={post.anime} onOpen={onOpenAnime} large />}

        {post.title && (
          <p className="mt-3 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-slate-300">
            {post.body}
          </p>
        )}

        <div className="mt-3 border-b border-white/[0.06] pb-3">
          <VoteBar post={post} onVote={onVote} onComment={() => composerRef.current?.focus()} />
        </div>
      </article>

      <div className="pb-4">
        {tree.length === 0 ? (
          <div className="px-4 py-12 text-center text-xs text-slate-500">
            No comments yet. Start the conversation.
          </div>
        ) : (
          tree.map((node) => (
            <ReplyItem
              key={node.id}
              node={node}
              depth={0}
              postId={post.id}
              userProfile={userProfile}
              replyAuthors={replyAuthors}
              onRequireAuth={onRequireAuth}
              onReplyAdded={onReplyAdded}
              onOpenAuthor={onOpenAuthor}
              resolveAvatar={resolveAvatar}
            />
          ))
        )}
      </div>

      {/* Fixed reply bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 flex flex-col items-center gap-1.5 bg-gradient-to-t from-[#08090C] via-[#08090C]/95 to-transparent px-4 pb-4 pt-3">
        {error && <p className="text-[11px] text-red-400">Could not send your reply. Try again.</p>}
        <div className="flex w-full max-w-xl items-center gap-2 rounded-full border border-white/10 bg-[#111318] py-1.5 pl-2 pr-1.5 shadow-2xl shadow-black/50">
          {userProfile.isLoggedIn && (
            <Avatar
              name={userProfile.avatarSeed || userProfile.username}
              src={userProfile.avatarUrl}
              size="sm"
            />
          )}
          <input
            ref={composerRef}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setError(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit();
            }}
            placeholder="Join the conversation"
            className={`min-w-0 flex-1 bg-transparent text-sm text-slate-100 placeholder-slate-500 focus:outline-none ${
              userProfile.isLoggedIn ? '' : 'pl-2'
            }`}
          />
          <button
            onClick={submit}
            disabled={!draft.trim() || sending}
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-purple-600 text-white transition-colors hover:bg-purple-500 disabled:opacity-40"
            aria-label="Send reply"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </div>
  );
}

interface UserProfileViewProps {
  author: string;
  posts: CommunityPost[];
  onVote: (id: string, vote: VoteDirection) => void;
  onOpenPost: (id: string) => void;
  onOpenAuthor: (author: string) => void;
  onOpenAnime: (ref: PostAnimeRef) => void;
  resolveAvatar: (name: string) => string | undefined;
}

function UserProfileView({
  author,
  posts,
  onVote,
  onOpenPost,
  onOpenAuthor,
  onOpenAnime,
  resolveAvatar,
}: UserProfileViewProps) {
  const authorKey = author.toLowerCase();

  const { authorPosts, commentCount } = useMemo(() => {
    const mine = posts.filter((p) => p.author.toLowerCase() === authorKey);
    let comments = 0;
    for (const post of posts) {
      comments += post.replies.filter((r) => r.author.toLowerCase() === authorKey).length;
    }
    mine.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return { authorPosts: mine, commentCount: comments };
  }, [posts, authorKey]);

  const avatarSeed = authorPosts[0]?.avatarSeed || author;

  return (
    <div className="mx-auto w-full max-w-xl pb-32">
      {/* Banner */}
      <div className="relative h-24 bg-gradient-to-r from-purple-700/60 via-indigo-700/45 to-cyan-600/30">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(168,85,247,0.25),transparent_60%)]" />
        <div className="absolute -bottom-8 left-4 rounded-full bg-[#08090C] p-1 shadow-xl shadow-black/50">
          <Avatar name={avatarSeed} src={resolveAvatar(author)} size="xl" />
        </div>
      </div>

      <div className="px-4 pt-10">
        <h1 className="font-['Space_Grotesk'] text-2xl font-bold leading-tight text-white">
          {author}
        </h1>
        <p className="text-sm text-slate-500">{handleFor(author)}</p>

        <div className="mt-4 grid grid-cols-2 divide-x divide-white/[0.08] overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02]">
          <div className="px-4 py-3">
            <p className="font-mono text-lg font-bold text-white">{formatCount(authorPosts.length)}</p>
            <p className="text-[11px] text-slate-500">Posts</p>
          </div>
          <div className="px-4 py-3">
            <p className="font-mono text-lg font-bold text-white">{formatCount(commentCount)}</p>
            <p className="text-[11px] text-slate-500">Comments</p>
          </div>
        </div>
      </div>

      <h2 className="mt-5 border-b border-white/[0.06] px-4 pb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
        Posts
      </h2>

      {authorPosts.length === 0 ? (
        <p className="px-4 py-12 text-center text-xs text-slate-500">
          No posts from {author} yet.
        </p>
      ) : (
        authorPosts.map((post) => (
          <PostRow
            key={post.id}
            post={post}
            onOpen={onOpenPost}
            onVote={onVote}
            onOpenAnime={onOpenAnime}
            onOpenAuthor={onOpenAuthor}
            avatarSrc={resolveAvatar(post.author)}
          />
        ))
      )}
    </div>
  );
}

export default function CommunityView({
  schedule,
  userProfile,
  onRequireAuth,
  onOpenAnime,
  openPostId,
  onOpenPost,
  openAuthor,
  onOpenAuthor,
  composeOpen,
  onCloseCompose,
  sort,
  onSortChange,
}: CommunityViewProps) {
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [composerTitle, setComposerTitle] = useState('');
  const [composerText, setComposerText] = useState('');
  const [composerAnimeId, setComposerAnimeId] = useState('');
  const [posting, setPosting] = useState(false);
  const [composeError, setComposeError] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [animeQuery, setAnimeQuery] = useState('');
  const pickerRef = useRef<HTMLDivElement>(null);
  const seededRef = useRef(false);

  const userKey = userProfile.isLoggedIn ? userProfile.username.toLowerCase() : '';

  const resolveAvatar = (name: string): string | undefined =>
    userProfile.isLoggedIn &&
    userProfile.avatarUrl &&
    name.toLowerCase() === userProfile.username.toLowerCase()
      ? userProfile.avatarUrl
      : undefined;

  // Close the anime picker on outside click or Escape.
  useEffect(() => {
    if (!pickerOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [pickerOpen]);

  const loadFeed = async (): Promise<CommunityPost[]> => {
    const list = await listPosts(userKey);
    setPosts(list);
    return list;
  };

  // Load the shared feed from the worker.
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    listPosts(userKey)
      .then((list) => {
        if (alive) setPosts(list);
      })
      .catch(() => {
        if (alive) setError('Could not reach the community worker. Is it running?');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [userKey]);

  // First-run bootstrap: a brand-new feed gets a few starter posts drawn from
  // this week's schedule. Stable ids make concurrent seeding idempotent.
  useEffect(() => {
    if (loading || seededRef.current) return;
    if (posts.length > 0) return;
    if (schedule.length === 0) return;
    seededRef.current = true;

    const seeds: SeedAnime[] = schedule.slice(0, 3).map((item) => ({
      mediaId: item.media.id,
      title: item.media.title.english || item.media.title.romaji,
      coverImage: item.media.coverImage.large,
      episode: item.episode,
    }));

    (async () => {
      try {
        for (const seed of buildSeedPosts(seeds)) {
          await createPost({
            id: seed.id,
            author: seed.author,
            body: seed.body,
            anime: seed.anime,
            seedLikes: seed.seedLikes,
          });
          for (const reply of seed.replies) {
            await addReply(seed.id, {
              id: reply.id,
              author: reply.author,
              body: reply.body,
              parentReplyId: reply.parentId ?? null,
            });
          }
        }
        await loadFeed();
      } catch {
        // Seeding is best-effort; a failed bootstrap just leaves the feed empty.
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, posts.length, schedule, userKey]);

  const requireAuth = (): boolean => {
    if (!userProfile.isLoggedIn) {
      onRequireAuth();
      return false;
    }
    return true;
  };

  const handleCreatePost = async () => {
    const title = composerTitle.trim();
    if (!title) return;
    if (!requireAuth()) return;

    const linkedItem = schedule.find((s) => String(s.id) === composerAnimeId);
    setPosting(true);
    setComposeError(false);
    try {
      const created = await createPost({
        author: userProfile.username,
        title,
        body: composerText.trim(),
        anime: linkedItem ? toAnimeRef(linkedItem) : null,
      });
      setPosts((prev) => [created, ...prev]);
      setComposerTitle('');
      setComposerText('');
      setComposerAnimeId('');
      onSortChange('latest');
      onCloseCompose();    } catch {
      setComposeError(true);
    } finally {
      setPosting(false);
    }
  };

  const handleVote = async (id: string, vote: VoteDirection) => {
    if (!requireAuth()) return;

    const target = posts.find((p) => p.id === id);
    if (!target) return;

    const wasLiked = target.likedByMe;
    const wasDisliked = !!target.dislikedByMe;
    const nextLiked = vote === 'like' ? !wasLiked : false;
    const nextDisliked = vote === 'dislike' ? !wasDisliked : false;

    const likes = Math.max(0, target.likes + (nextLiked ? 1 : 0) - (wasLiked ? 1 : 0));
    const dislikes = Math.max(
      0,
      (target.dislikes ?? 0) + (nextDisliked ? 1 : 0) - (wasDisliked ? 1 : 0)
    );

    // Optimistic flip for both votes.
    setPosts((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, likes, likedByMe: nextLiked, dislikes, dislikedByMe: nextDisliked } : p
      )
    );

    // Likes sync with the worker; dislikes stay local until the backend stores them.
    if (nextLiked !== wasLiked) {
      try {
        const res = await toggleLike(id, userKey);
        setPosts((prev) =>
          prev.map((p) =>
            p.id === id ? { ...p, likes: res.likes, likedByMe: res.likedByMe } : p
          )
        );
      } catch {
        setPosts((prev) =>
          prev.map((p) =>
            p.id === id ? { ...p, likes: target.likes, likedByMe: wasLiked } : p
          )
        );
      }
    }
  };

  const handleReplyAdded = (postId: string, reply: CommunityReply) => {
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, replies: [...p.replies, reply] } : p))
    );
  };

  const handleOpenThread = (id: string) => {
    onOpenAuthor(null);
    onOpenPost(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenAnime = (ref: PostAnimeRef) => {
    const item = schedule.find((s) => s.media.id === ref.mediaId);
    if (item) onOpenAnime(item);
  };

  const sortedPosts = useMemo(() => {
    const score = (p: CommunityPost) => p.likes - (p.dislikes ?? 0) + p.replies.length;
    const copy = [...posts];
    if (sort === 'top') {
      copy.sort((a, b) => score(b) - score(a));
    } else {
      copy.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return copy;
  }, [posts, sort]);

  const taggedAnime = schedule.find((s) => String(s.id) === composerAnimeId);
  const pickerOptions = useMemo(() => {
    const q = animeQuery.trim().toLowerCase();
    if (!q) return schedule;
    return schedule.filter((item) => {
      const title = (item.media.title.english || item.media.title.romaji || '').toLowerCase();
      return title.includes(q);
    });
  }, [schedule, animeQuery]);

  const openPost = openPostId ? posts.find((p) => p.id === openPostId) : undefined;

  if (openAuthor) {
    return (
      <UserProfileView
        author={openAuthor}
        posts={posts}
        onVote={handleVote}
        onOpenPost={handleOpenThread}
        onOpenAuthor={onOpenAuthor}
        onOpenAnime={handleOpenAnime}
        resolveAvatar={resolveAvatar}
      />
    );
  }

  if (openPost) {
    return (
      <ThreadView
        post={openPost}
        userProfile={userProfile}
        onVote={handleVote}
        onOpenAnime={handleOpenAnime}
        onRequireAuth={onRequireAuth}
        onReplyAdded={handleReplyAdded}
        onOpenAuthor={onOpenAuthor}
        resolveAvatar={resolveAvatar}
      />
    );
  }

  return (
    <>
    <div className="mx-auto w-full max-w-xl pb-32">
      {/* Error banner */}
      {error && (
        <div className="flex items-center justify-between gap-3 border-b border-red-500/20 bg-red-950/20 px-4 py-2.5">
          <p className="text-xs text-red-300">{error}</p>
          <button
            onClick={() => {
              setError(null);
              setLoading(true);
              loadFeed()
                .catch(() => setError('Still unreachable.'))
                .finally(() => setLoading(false));
            }}
            className="flex flex-shrink-0 items-center gap-1.5 text-xs font-semibold text-red-200 transition-colors hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Feed */}
      {loading ? (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-slate-400">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-purple-500 border-t-transparent" />
          <p className="text-xs">Syncing the community feed...</p>
        </div>
      ) : sortedPosts.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
          <Users className="h-7 w-7 text-slate-600" />
          <p className="text-sm font-semibold text-slate-300">The feed is quiet</p>
          <p className="text-xs text-slate-500">Be the first to post something for the community.</p>
        </div>
      ) : (
        sortedPosts.map((post) => (
          <PostRow
            key={post.id}
            post={post}
            onOpen={handleOpenThread}
            onVote={handleVote}
            onOpenAnime={handleOpenAnime}
            onOpenAuthor={onOpenAuthor}
            avatarSrc={resolveAvatar(post.author)}
          />
        ))
      )}
    </div>

    {composeOpen &&
      createPortal(
        <div className="fixed inset-0 z-[70] overflow-y-auto bg-gradient-to-b from-[#23103f] via-[#170a2a] to-[#0b0514]">
        <div className="mx-auto flex min-h-full w-full max-w-xl flex-col">
          {/* Top bar */}
          <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-purple-500/20 bg-[#1c0c33]/90 px-2 py-2 backdrop-blur-xl">
            <button
              onClick={() => {
                setPickerOpen(false);
                setComposeError(false);
                onCloseCompose();
              }}
              className="rounded-full p-2 text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white"
              aria-label="Close composer"
            >
              <X className="h-5 w-5" />
            </button>
            <span className="text-sm font-bold text-slate-200">Create post</span>
            <button
              onClick={handleCreatePost}
              disabled={!composerTitle.trim() || posting}
              className="rounded-full bg-purple-600 px-4 py-1.5 text-xs font-bold text-white transition-colors hover:bg-purple-500 disabled:opacity-40"
            >
              {posting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Post'}
            </button>
          </div>

          {/* Body */}
          <div className="flex flex-1 flex-col gap-4 px-4 py-4">
            <input
              value={composerTitle}
              onChange={(e) => {
                setComposerTitle(e.target.value);
                setComposeError(false);
              }}
              placeholder="Title"
              className="w-full border-b border-white/10 bg-transparent pb-2 font-['Space_Grotesk'] text-lg font-bold text-white placeholder-slate-600 focus:border-purple-500/50 focus:outline-none"
            />

            <textarea
              rows={5}
              value={composerText}
              onChange={(e) => setComposerText(e.target.value)}
              placeholder="body text (optional)"
              className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-slate-100 placeholder-slate-600 focus:outline-none"
            />

            <div ref={pickerRef} className="relative flex min-w-0 items-center">
              <button
                type="button"
                onClick={() => {
                  setAnimeQuery('');
                  setPickerOpen((open) => !open);
                }}
                className={`flex min-w-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 transition-colors ${
                  pickerOpen
                    ? 'border-purple-500/50 bg-purple-600/10 text-purple-200'
                    : 'border-white/10 bg-white/[0.03] text-slate-200 hover:bg-white/[0.06]'
                }`}
              >
                <Film className="h-3.5 w-3.5 flex-shrink-0 text-purple-400" />
                <span className="max-w-[180px] truncate text-xs">
                  {taggedAnime
                    ? `Ep ${taggedAnime.episode} · ${
                        taggedAnime.media.title.english || taggedAnime.media.title.romaji
                      }`
                    : 'Tag an anime'}
                </span>
              </button>

              {pickerOpen && (
                <div className="absolute left-0 top-full z-30 mt-2 w-72 max-w-[calc(100vw-3rem)] overflow-hidden rounded-xl border border-purple-500/25 bg-[#241240] shadow-2xl shadow-black/60">
                  <div className="flex items-center gap-2 border-b border-white/5 px-3 py-2">
                    <Search className="h-3.5 w-3.5 flex-shrink-0 text-slate-500" />
                    <input
                      autoFocus
                      value={animeQuery}
                      onChange={(e) => setAnimeQuery(e.target.value)}
                      placeholder="Search this week's anime..."
                      className="w-full bg-transparent text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
                    />
                  </div>
                  <div className="max-h-56 overflow-y-auto py-1">
                    <button
                      type="button"
                      onClick={() => {
                        setComposerAnimeId('');
                        setPickerOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-white/5 ${
                        composerAnimeId === '' ? 'text-purple-300' : 'text-slate-300'
                      }`}
                    >
                      <span>No anime tag</span>
                      {composerAnimeId === '' && <Check className="h-3.5 w-3.5" />}
                    </button>
                    {pickerOptions.length === 0 ? (
                      <p className="px-3 py-6 text-center text-xs text-slate-500">
                        No matches this week.
                      </p>
                    ) : (
                      pickerOptions.map((item) => {
                        const value = String(item.id);
                        const selected = value === composerAnimeId;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setComposerAnimeId(value);
                              setPickerOpen(false);
                            }}
                            className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-white/5 ${
                              selected ? 'text-purple-300' : 'text-slate-300'
                            }`}
                          >
                            <span className="truncate">
                              <span className="mr-1 font-mono text-[10px] text-slate-500">
                                Ep {item.episode}
                              </span>
                              {item.media.title.english || item.media.title.romaji}
                            </span>
                            {selected && <Check className="h-3.5 w-3.5 flex-shrink-0" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {composeError && (
              <p className="text-xs text-red-300">Could not publish your post. Try again.</p>
            )}
          </div>
        </div>
      </div>,
        document.body
      )}
    </>
  );
}
