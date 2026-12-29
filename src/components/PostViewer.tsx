import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Heart,
  Loader2,
  MessageCircle,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  ApiClient,
  type PaginationMeta,
  type Post,
  type PostComment,
} from '../api/client';
import { formatDateTime } from '../lib/format';
import UserAvatar from './UserAvatar';
import SafetyMenu, { ReportOnlyButton } from './SafetyMenu';

interface PostViewerProps {
  postId: string;
  initialPost?: Post | null;
  onClose: () => void;
  onPostUpdated?: (post: Post) => void;
  onPostDeleted?: (postId: string) => void;
}

export default function PostViewer({
  postId,
  initialPost = null,
  onClose,
  onPostUpdated,
  onPostDeleted,
}: PostViewerProps) {
  const [post, setPost] = useState<Post | null>(initialPost);
  const [loading, setLoading] = useState(!initialPost);
  const [error, setError] = useState<string | null>(null);

  const [comments, setComments] = useState<PostComment[]>([]);
  const [commentPagination, setCommentPagination] = useState<PaginationMeta | null>(null);
  const [loadingComments, setLoadingComments] = useState(true);
  const [loadingMoreComments, setLoadingMoreComments] = useState(false);
  const [commentsError, setCommentsError] = useState<string | null>(null);

  const [mediaIndex, setMediaIndex] = useState(0);
  const [liking, setLiking] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDeletePost, setConfirmDeletePost] = useState(false);
  const [deletingPost, setDeletingPost] = useState(false);

  const commentsEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const onPostUpdatedRef = useRef(onPostUpdated);
  const onPostDeletedRef = useRef(onPostDeleted);
  onPostUpdatedRef.current = onPostUpdated;
  onPostDeletedRef.current = onPostDeleted;

  const refreshPost = useCallback(async () => {
    setError(null);
    try {
      const result = await ApiClient.getPost(postId);
      setPost(result.post);
      onPostUpdatedRef.current?.(result.post);
    } catch (err: any) {
      setError(err?.message || 'This post could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [postId]);

  const loadCommentsPage = useCallback(
    async (page: number, append: boolean) => {
      if (append) setLoadingMoreComments(true);
      else setLoadingComments(true);
      setCommentsError(null);
      try {
        const result = await ApiClient.getPostComments(postId, page, 30);
        setComments((previous) => {
          if (!append) return result.comments;
          const known = new Set(previous.map((comment) => comment.id));
          return [...previous, ...result.comments.filter((comment) => !known.has(comment.id))];
        });
        setCommentPagination(result.pagination);
      } catch (err: any) {
        setCommentsError(err?.message || 'Could not load comments.');
      } finally {
        setLoadingComments(false);
        setLoadingMoreComments(false);
      }
    },
    [postId]
  );

  useEffect(() => {
    setPost(initialPost);
    setLoading(!initialPost);
    setError(null);
    setMediaIndex(0);
    setActionError(null);
    setConfirmDeletePost(false);
    setDeletingPost(false);
    setCommentText('');
    setComments([]);
    setCommentPagination(null);
    void refreshPost();
    void loadCommentsPage(1, false);
    // initialPost is only a first-paint seed; postId changes trigger reloads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postId, refreshPost, loadCommentsPage]);

  const mediaCount = post?.media.length || 0;
  const showPrevious = useCallback(() => {
    setMediaIndex((index) => (mediaCount > 0 ? (index - 1 + mediaCount) % mediaCount : 0));
  }, [mediaCount]);
  const showNext = useCallback(() => {
    setMediaIndex((index) => (mediaCount > 0 ? (index + 1) % mediaCount : 0));
  }, [mediaCount]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (event.key === 'Escape' && !deletingPost) {
        onClose();
        return;
      }
      if (typing) return;
      if (event.key === 'ArrowLeft') showPrevious();
      if (event.key === 'ArrowRight') showNext();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deletingPost, onClose, showNext, showPrevious]);

  function updatePost(next: Post) {
    setPost(next);
    onPostUpdatedRef.current?.(next);
  }

  async function handleToggleLike() {
    if (!post || liking) return;
    setActionError(null);
    const previous = post;
    const optimistic: Post = {
      ...post,
      liked_by_me: !post.liked_by_me,
      likes_count: Math.max(0, post.likes_count + (post.liked_by_me ? -1 : 1)),
    };
    updatePost(optimistic);
    setLiking(true);
    try {
      const result = previous.liked_by_me
        ? await ApiClient.unlikePost(previous.id)
        : await ApiClient.likePost(previous.id);
      updatePost({ ...previous, liked_by_me: result.liked, likes_count: result.likes_count });
    } catch (err: any) {
      updatePost(previous);
      setActionError(err?.message || 'Could not update like.');
    } finally {
      setLiking(false);
    }
  }

  async function handleSubmitComment(event: React.FormEvent) {
    event.preventDefault();
    if (!post || submittingComment) return;
    const text = commentText.trim();
    if (!text) return;
    setActionError(null);
    setSubmittingComment(true);
    try {
      const result = await ApiClient.createComment(post.id, text);
      setComments((previous) => [...previous, result.comment]);
      updatePost({ ...post, comments_count: result.comments_count });
      setCommentText('');
      window.setTimeout(() => commentsEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    } catch (err: any) {
      setActionError(err?.message || 'Could not post your comment.');
    } finally {
      setSubmittingComment(false);
    }
  }

  async function handleDeleteComment(commentId: string) {
    if (!post || deletingCommentId) return;
    setActionError(null);
    setDeletingCommentId(commentId);
    try {
      const result = await ApiClient.deleteComment(post.id, commentId);
      setComments((previous) => previous.filter((comment) => comment.id !== commentId));
      updatePost({ ...post, comments_count: result.comments_count });
    } catch (err: any) {
      setActionError(err?.message || 'Could not delete this comment.');
    } finally {
      setDeletingCommentId(null);
    }
  }

  async function handleDeletePost() {
    if (!post || deletingPost) return;
    setActionError(null);
    setDeletingPost(true);
    try {
      await ApiClient.deletePost(post.id);
      onPostDeletedRef.current?.(post.id);
      onClose();
    } catch (err: any) {
      setActionError(err?.message || 'Could not delete this post.');
      setDeletingPost(false);
    }
  }

  const media = post?.media[mediaIndex] || post?.media[0] || null;

  return (
    <div
      className="force-dark fixed inset-0 z-[75] flex items-center justify-center bg-black/85 p-0 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Post viewer"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !deletingPost) onClose();
      }}
    >
      <div className="relative flex h-[100dvh] w-full max-w-5xl flex-col overflow-hidden border-white/10 bg-surface-dark shadow-2xl sm:h-[88vh] sm:max-h-[760px] sm:rounded-3xl sm:border md:grid md:grid-cols-[minmax(0,1.35fr)_minmax(330px,0.9fr)]">
        <button
          type="button"
          onClick={onClose}
          disabled={deletingPost}
          className="absolute right-3 top-3 z-20 rounded-full border border-white/15 bg-black/55 p-2 text-white/75 backdrop-blur transition hover:bg-black/80 hover:text-white disabled:opacity-40"
          aria-label="Close post"
        >
          <X size={18} />
        </button>

        {/* Media */}
        <div className="relative flex min-h-0 flex-[1.1] items-center justify-center overflow-hidden bg-black/70 md:flex-none">
          {loading && !post ? (
            <div className="flex h-full w-full items-center justify-center">
              <Loader2 size={26} className="animate-spin text-primary" />
            </div>
          ) : error && !post ? (
            <div className="flex flex-col items-center gap-3 px-6 text-center">
              <AlertTriangle size={24} className="text-red-300" />
              <p className="text-sm text-white/65">{error}</p>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  void refreshPost();
                }}
                className="rounded-full border border-white/15 px-4 py-2 text-xs font-medium text-white/80 hover:border-white/30"
              >
                Try again
              </button>
            </div>
          ) : media ? (
            media.url ? (
              media.media_type === 'video' ? (
                <video
                  key={media.id}
                  src={media.url}
                  controls
                  playsInline
                  preload="metadata"
                  className="h-full max-h-[52vh] w-full object-contain md:max-h-none"
                />
              ) : (
                <img
                  key={media.id}
                  src={media.url}
                  alt={post?.caption || media.file_name || 'Post image'}
                  className="h-full max-h-[52vh] w-full object-contain md:max-h-none"
                />
              )
            ) : (
              <div className="flex flex-col items-center gap-2 px-6 text-center text-white/45">
                <AlertTriangle size={22} />
                <p className="text-xs">
                  This media is unavailable right now. Signed media links require Supabase Storage.
                </p>
              </div>
            )
          ) : (
            <div className="text-sm text-white/40">No media in this post.</div>
          )}

          {mediaCount > 1 && (
            <>
              <button
                type="button"
                onClick={showPrevious}
                className="absolute left-3 top-1/2 z-10 -translate-y-1/2 rounded-full border border-white/15 bg-black/55 p-2 text-white/85 backdrop-blur transition hover:bg-black/80"
                aria-label="Previous media"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                onClick={showNext}
                className="absolute right-3 top-1/2 z-10 -translate-y-1/2 rounded-full border border-white/15 bg-black/55 p-2 text-white/85 backdrop-blur transition hover:bg-black/80"
                aria-label="Next media"
              >
                <ChevronRight size={18} />
              </button>
              <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1.5 backdrop-blur">
                {post?.media.map((item, index) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setMediaIndex(index)}
                    className={`h-1.5 rounded-full transition-all ${
                      index === mediaIndex ? 'w-4 bg-white' : 'w-1.5 bg-white/35 hover:bg-white/60'
                    }`}
                    aria-label={`Show media ${index + 1} of ${mediaCount}`}
                  />
                ))}
              </div>
            </>
          )}
        </div>

        {/* Info, comments, actions */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-none">
          {post ? (
            <>
              <div className="flex shrink-0 items-center gap-3 border-b border-white/10 px-4 py-3 pr-14">
                <Link
                  to={`/profile/${post.author.id}`}
                  onClick={onClose}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-xl transition hover:opacity-85"
                >
                  <UserAvatar
                    name={post.author.display_name}
                    avatarUrl={post.author.avatar_url}
                    seed={post.author.id}
                    size="sm"
                  />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold">
                        {post.author.display_name}
                      </span>
                      {post.author.verified && (
                        <BadgeCheck size={14} className="shrink-0 text-sky-400" />
                      )}
                    </span>
                    <span className="block truncate text-xs text-white/40">
                      @{post.author.username || 'member'}
                    </span>
                  </span>
                </Link>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto">
                {post.caption && (
                  <div className="border-b border-white/5 px-4 py-3.5">
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-white/80">
                      {post.caption}
                    </p>
                  </div>
                )}
                <p className="px-4 pt-3 text-[11px] uppercase tracking-wider text-white/35">
                  {formatDateTime(post.created_at)}
                </p>

                <div className="px-4 py-3">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-white/40">
                    Comments
                  </p>
                  {loadingComments ? (
                    <div className="space-y-3 py-2">
                      {Array.from({ length: 3 }).map((_, index) => (
                        <div key={index} className="flex gap-2.5">
                          <div className="h-7 w-7 shrink-0 animate-pulse rounded-full bg-white/[0.07]" />
                          <div className="flex-1 space-y-1.5">
                            <div className="h-3 w-1/3 animate-pulse rounded bg-white/[0.07]" />
                            <div className="h-3 w-4/5 animate-pulse rounded bg-white/[0.05]" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : commentsError ? (
                    <div className="rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2.5 text-xs text-red-200">
                      <p>{commentsError}</p>
                      <button
                        type="button"
                        onClick={() => void loadCommentsPage(1, false)}
                        className="mt-1.5 underline"
                      >
                        Retry
                      </button>
                    </div>
                  ) : comments.length === 0 ? (
                    <p className="py-3 text-xs text-white/40">
                      No comments yet. Start the conversation.
                    </p>
                  ) : (
                    <ul className="space-y-3">
                      {comments.map((comment) => (
                        <li key={comment.id} className="flex items-start gap-2.5">
                          <Link
                            to={`/profile/${comment.author.id}`}
                            onClick={onClose}
                            className="mt-0.5 shrink-0 rounded-full transition hover:opacity-80"
                          >
                            <UserAvatar
                              name={comment.author.display_name}
                              avatarUrl={comment.author.avatar_url}
                              seed={comment.author.id}
                              size="xs"
                            />
                          </Link>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <p className="min-w-0 break-words text-sm leading-relaxed">
                                <Link
                                  to={`/profile/${comment.author.id}`}
                                  onClick={onClose}
                                  className="mr-1.5 font-semibold text-white/90 hover:underline"
                                >
                                  {comment.author.display_name}
                                </Link>
                                {comment.author.verified && (
                                  <BadgeCheck
                                    size={12}
                                    className="mr-1 inline-block align-[-1px] text-sky-400"
                                  />
                                )}
                                <span className="text-white/70">{comment.text}</span>
                              </p>
                              <span className="flex shrink-0 items-center gap-0.5">
                                {comment.can_delete ? (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteComment(comment.id)}
                                    disabled={deletingCommentId === comment.id}
                                    className="shrink-0 rounded-lg p-1 text-white/30 transition hover:bg-white/10 hover:text-red-300 disabled:opacity-40"
                                    aria-label="Delete comment"
                                    title="Delete comment"
                                  >
                                    {deletingCommentId === comment.id ? (
                                      <Loader2 size={13} className="animate-spin" />
                                    ) : (
                                      <Trash2 size={13} />
                                    )}
                                  </button>
                                ) : (
                                  <ReportOnlyButton
                                    target={{
                                      userId: comment.author.id,
                                      targetType: 'comment',
                                      targetId: comment.id,
                                      displayName: comment.author.display_name,
                                    }}
                                    title="Report comment"
                                  />
                                )}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[10px] text-white/35">
                              {formatDateTime(comment.created_at)}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  {commentPagination?.hasMore && !loadingComments && (
                    <button
                      type="button"
                      disabled={loadingMoreComments}
                      onClick={() =>
                        void loadCommentsPage(commentPagination.page + 1, true)
                      }
                      className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-white/50 transition hover:text-white disabled:opacity-40"
                    >
                      {loadingMoreComments && <Loader2 size={12} className="animate-spin" />}
                      {loadingMoreComments ? 'Loading...' : 'Load more comments'}
                    </button>
                  )}
                  <div ref={commentsEndRef} />
                </div>
              </div>

              {actionError && (
                <div
                  role="alert"
                  className="mx-4 mb-2 shrink-0 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-200"
                >
                  {actionError}
                </div>
              )}

              {confirmDeletePost && (
                <div className="mx-4 mb-2 shrink-0 rounded-xl border border-red-500/30 bg-red-500/10 p-3">
                  <p className="flex items-center gap-2 text-xs font-semibold text-red-100">
                    <AlertTriangle size={14} /> Delete this post permanently?
                  </p>
                  <p className="mt-1 text-[11px] text-red-200/70">
                    Its photos/videos, likes and comments will be removed.
                  </p>
                  <div className="mt-2.5 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePost(false)}
                      disabled={deletingPost}
                      className="flex-1 rounded-lg border border-white/15 py-1.5 text-xs font-medium text-white/75 hover:border-white/30 disabled:opacity-40"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeletePost()}
                      disabled={deletingPost}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-red-500/80 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                    >
                      {deletingPost && <Loader2 size={12} className="animate-spin" />}
                      {deletingPost ? 'Deleting...' : 'Delete post'}
                    </button>
                  </div>
                </div>
              )}

              <div className="shrink-0 border-t border-white/10 px-4 pb-3 pt-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleToggleLike()}
                    disabled={liking}
                    aria-pressed={post.liked_by_me}
                    aria-label={post.liked_by_me ? 'Unlike post' : 'Like post'}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-2 py-1.5 text-sm font-semibold transition disabled:opacity-60 ${
                      post.liked_by_me
                        ? 'text-accent'
                        : 'text-white/65 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <Heart
                      size={20}
                      className={post.liked_by_me ? 'fill-accent text-accent' : ''}
                    />
                    <span>{post.likes_count}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => inputRef.current?.focus()}
                    className="inline-flex items-center gap-1.5 rounded-xl px-2 py-1.5 text-sm text-white/60 transition hover:bg-white/5 hover:text-white"
                    aria-label="Focus comment field"
                  >
                    <MessageCircle size={19} />
                    <span>{post.comments_count}</span>
                  </button>
                  <span className="flex-1" />
                  {!post.is_owner && (
                    <SafetyMenu
                      target={{
                        userId: post.author.id,
                        targetType: 'post',
                        targetId: post.id,
                        displayName: post.author.display_name,
                      }}
                      buttonClassName="rounded-xl p-1.5 text-white/45 transition hover:bg-white/10 hover:text-white"
                      onBlocked={onClose}
                    />
                  )}
                  {post.is_owner && !confirmDeletePost && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePost(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-white/40 transition hover:bg-red-500/10 hover:text-red-300"
                      aria-label="Delete post"
                      title="Delete post"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>

                <form onSubmit={handleSubmitComment} className="mt-2 flex items-center gap-2">
                  <input
                    ref={inputRef}
                    type="text"
                    value={commentText}
                    onChange={(event) => setCommentText(event.target.value)}
                    maxLength={500}
                    placeholder="Add a comment..."
                    aria-label="Add a comment"
                    className="glass-input min-w-0 flex-1 !rounded-full !py-2.5 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={submittingComment || !commentText.trim()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-gradient-to-r from-primary to-accent px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-primary/20 transition hover:opacity-95 disabled:opacity-40"
                    aria-label="Post comment"
                  >
                    {submittingComment ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <Send size={14} />
                    )}
                    <span className="hidden sm:inline">Post</span>
                  </button>
                </form>
              </div>
            </>
          ) : (
            <div className="flex h-full items-center justify-center p-6 text-sm text-white/45">
              {loading ? 'Loading post...' : error || 'Post unavailable.'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
