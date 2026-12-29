import { Types } from 'mongoose';
import { AppError } from '../errors.js';
import { CommentModel } from '../models/Comment.js';
import { MediaModel } from '../models/Media.js';
import { PostLikeModel } from '../models/PostLike.js';
import { PostModel } from '../models/Post.js';
import { UserModel } from '../models/User.js';
import { isSupabaseConfigured } from '../config/supabase.js';
import { isObjectIdString } from '../utils/ids.js';
import { buildPagination, type PaginationInput } from '../utils/pagination.js';
import { createSignedDownloadUrl, deleteObjectFromStorage } from './storage.service.js';
import { ensureUsername, resolveAvatarUrl } from './profile.service.js';
import { assertActiveAdultAccount, getEligibleTargetUser } from './accountGuard.service.js';
import { assertNotBlocked, getBlockedUserIds } from './block.service.js';
import { assertNoProhibitedContent } from '../utils/contentFilter.js';

const MAX_POST_MEDIA = 10;
const MAX_CAPTION_LENGTH = 2200;
const MAX_COMMENT_LENGTH = 500;

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return value;
  return new Date(0).toISOString();
}

async function signPostMediaUrl(media: any): Promise<string | null> {
  if (!media || media.status !== 'ready' || !isSupabaseConfigured) return null;
  try {
    const signed = await createSignedDownloadUrl(media.objectKey, { disposition: 'inline' });
    return signed.url;
  } catch {
    return null;
  }
}

interface SerializedAuthor {
  id: string;
  username: string | null;
  display_name: string;
  avatar_url: string | null;
  verified: boolean;
}

interface AuthorLookup {
  author: SerializedAuthor;
}

async function buildAuthorLookups(users: any[]): Promise<Map<string, AuthorLookup>> {
  await Promise.all(users.map((user) => ensureUsername(user)));
  const entries = await Promise.all(
    users.map(async (user) => {
      const id = String(user._id);
      return [
        id,
        {
          author: {
            id,
            username: user.username || null,
            display_name: user.name || '',
            avatar_url: await resolveAvatarUrl(user),
            verified: Boolean(user.verified),
          },
        },
      ] as const;
    })
  );
  return new Map(entries);
}

async function serializePosts(posts: any[], viewerId: string) {
  if (posts.length === 0) return [];
  const postIds = posts.map((post) => post._id);
  const mediaIds = Array.from(
    new Set(
      posts.flatMap((post) => (post.mediaIds || []).map((id: any) => String(id)))
    )
  );
  const authorIds = Array.from(new Set(posts.map((post) => String(post.userId))));

  const [mediaDocs, authorDocs, likeRows, commentRows, likedRows] = await Promise.all([
    mediaIds.length
      ? MediaModel.find({ _id: { $in: mediaIds.map((id) => new Types.ObjectId(id)) } }).lean()
      : Promise.resolve([] as any[]),
    authorIds.length
      ? UserModel.find({ _id: { $in: authorIds.map((id) => new Types.ObjectId(id)) } }).lean()
      : Promise.resolve([] as any[]),
    PostLikeModel.aggregate([
      { $match: { postId: { $in: postIds } } },
      { $group: { _id: '$postId', count: { $sum: 1 } } },
    ]),
    CommentModel.aggregate([
      { $match: { postId: { $in: postIds } } },
      { $group: { _id: '$postId', count: { $sum: 1 } } },
    ]),
    PostLikeModel.find({ postId: { $in: postIds }, userId: viewerId })
      .select('postId')
      .lean(),
  ]);

  const mediaById = new Map<string, any>(mediaDocs.map((media: any) => [String(media._id), media]));
  const mediaUrls = new Map<string, string | null>();
  await Promise.all(
    mediaDocs.map(async (media: any) => {
      mediaUrls.set(String(media._id), await signPostMediaUrl(media));
    })
  );
  const authorLookups = await buildAuthorLookups(authorDocs);
  const likeCounts = new Map<string, number>(
    likeRows.map((row: any) => [String(row._id), Number(row.count || 0)])
  );
  const commentCounts = new Map<string, number>(
    commentRows.map((row: any) => [String(row._id), Number(row.count || 0)])
  );
  const likedPostIds = new Set(likedRows.map((row: any) => String(row.postId)));

  return posts.map((post) => {
    const id = String(post._id);
    const authorId = String(post.userId);
    const author = authorLookups.get(authorId)?.author || {
      id: authorId,
      username: null,
      display_name: 'Unknown member',
      avatar_url: null,
      verified: false,
    };
    const media = (post.mediaIds || [])
      .map((mediaId: any) => mediaById.get(String(mediaId)))
      .filter(Boolean)
      .map((item: any) => ({
        id: String(item._id),
        media_type: item.mediaType,
        mime_type: item.mimeType,
        file_name: item.originalFileName,
        duration_ms: item.durationMs ?? null,
        url: mediaUrls.get(String(item._id)) ?? null,
      }));

    return {
      id,
      author,
      caption: post.caption || '',
      media,
      created_at: toIso(post.createdAt),
      likes_count: likeCounts.get(id) || 0,
      comments_count: commentCounts.get(id) || 0,
      liked_by_me: likedPostIds.has(id),
      is_owner: authorId === viewerId,
    };
  });
}

function normalizeMediaIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    throw new AppError(400, 'INVALID_MEDIA_IDS', 'mediaIds must be an array of uploaded media ids.');
  }
  if (raw.length < 1 || raw.length > MAX_POST_MEDIA) {
    throw new AppError(400, 'INVALID_MEDIA_COUNT', `Posts must contain between 1 and ${MAX_POST_MEDIA} media items.`);
  }
  const ids = raw.map((value) => String(value || '').trim());
  if (ids.some((id) => !isObjectIdString(id))) {
    throw new AppError(400, 'INVALID_MEDIA_ID', 'One or more media ids are invalid.');
  }
  const unique = Array.from(new Set(ids));
  if (unique.length !== ids.length) {
    throw new AppError(400, 'DUPLICATE_MEDIA', 'Each media item can only be attached once to a post.');
  }
  return unique;
}

export async function createPost(
  userId: string,
  input: { caption?: string | null; mediaIds?: unknown }
) {
  const caption = input.caption == null ? '' : String(input.caption).trim();
  if (caption.length > MAX_CAPTION_LENGTH) {
    throw new AppError(400, 'CAPTION_TOO_LONG', `Captions must be ${MAX_CAPTION_LENGTH} characters or fewer.`);
  }
  await assertActiveAdultAccount(userId, { requireOnboarded: true });
  assertNoProhibitedContent([caption], 'This caption');
  const mediaIds = normalizeMediaIds(input.mediaIds);

  const mediaDocs = await MediaModel.find({
    _id: { $in: mediaIds.map((id) => new Types.ObjectId(id)) },
  }).lean();
  if (mediaDocs.length !== mediaIds.length) {
    throw new AppError(404, 'MEDIA_NOT_FOUND', 'One or more uploaded media items could not be found.');
  }
  const mediaById = new Map(mediaDocs.map((media: any) => [String(media._id), media]));

  for (const mediaId of mediaIds) {
    const media = mediaById.get(mediaId);
    if (!media) {
      throw new AppError(404, 'MEDIA_NOT_FOUND', 'One or more uploaded media items could not be found.');
    }
    if (media.status !== 'ready') {
      throw new AppError(400, 'MEDIA_NOT_READY', 'Every media item must finish uploading before it is posted.');
    }
    if (String(media.ownerId) !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only post media that you uploaded.');
    }
    if (media.scope !== 'post') {
      throw new AppError(400, 'INVALID_MEDIA_SCOPE', 'Post media must be uploaded with the "post" scope.');
    }
    if (media.mediaType !== 'image' && media.mediaType !== 'video') {
      throw new AppError(400, 'INVALID_MEDIA_TYPE', 'Posts can only contain images or videos.');
    }
  }

  const alreadyUsed = await PostModel.exists({
    mediaIds: { $in: mediaIds.map((id) => new Types.ObjectId(id)) },
  });
  if (alreadyUsed) {
    throw new AppError(409, 'MEDIA_ALREADY_USED', 'One or more media items are already attached to another post.');
  }

  const post = await PostModel.create({
    userId,
    caption,
    mediaIds: mediaIds.map((id) => new Types.ObjectId(id)),
  });
  const [serialized] = await serializePosts([post.toObject()], userId);
  return serialized;
}

async function requirePost(postId: string): Promise<any> {
  if (!isObjectIdString(postId)) {
    throw new AppError(400, 'INVALID_POST_ID', 'Invalid post id.');
  }
  const post = await PostModel.findById(postId).lean();
  if (!post) throw new AppError(404, 'POST_NOT_FOUND', 'Post not found.');
  return post;
}

/** Posts are only visible when the author is an eligible adult and no block exists. */
async function assertPostAuthorVisible(post: any, viewerId: string): Promise<void> {
  const authorId = String(post.userId);
  if (authorId === viewerId) return;
  await getEligibleTargetUser(authorId);
  await assertNotBlocked(viewerId, authorId);
}

export async function listUserPosts(userId: string, viewerId: string, pagination: PaginationInput) {
  if (!isObjectIdString(userId)) {
    throw new AppError(400, 'INVALID_USER_ID', 'Invalid user id.');
  }
  await assertActiveAdultAccount(viewerId, { requireOnboarded: true });
  if (userId !== viewerId) {
    await getEligibleTargetUser(userId);
    await assertNotBlocked(viewerId, userId);
  }
  const user = await UserModel.findById(userId).select('_id').lean();
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');

  const total = await PostModel.countDocuments({ userId: new Types.ObjectId(userId) });
  const posts = await PostModel.find({ userId: new Types.ObjectId(userId) })
    .sort({ createdAt: -1, _id: -1 })
    .skip((pagination.page - 1) * pagination.limit)
    .limit(pagination.limit)
    .lean();
  return {
    posts: await serializePosts(posts, viewerId),
    pagination: buildPagination(total, pagination),
  };
}

export async function getPost(postId: string, viewerId: string) {
  await assertActiveAdultAccount(viewerId, { requireOnboarded: true });
  const post = await requirePost(postId);
  await assertPostAuthorVisible(post, viewerId);
  const [serialized] = await serializePosts([post], viewerId);
  return serialized;
}

export async function deletePost(postId: string, viewerId: string) {
  await assertActiveAdultAccount(viewerId);
  const post = await requirePost(postId);
  if (String(post.userId) !== viewerId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only delete your own posts.');
  }
  const mediaIds: any[] = post.mediaIds || [];

  await PostModel.deleteOne({ _id: post._id });
  await Promise.all([
    PostLikeModel.deleteMany({ postId: post._id }),
    CommentModel.deleteMany({ postId: post._id }),
  ]);

  if (mediaIds.length > 0) {
    const mediaDocs = await MediaModel.find({ _id: { $in: mediaIds } }).select('_id objectKey status').lean();
    await Promise.all(
      mediaDocs.map(async (media: any) => {
        try {
          await deleteObjectFromStorage(media.objectKey);
        } catch (err: any) {
          console.error('[POST] Failed to remove post media object:', err?.message || err);
        }
      })
    );
    await MediaModel.updateMany(
      { _id: { $in: mediaIds }, status: { $ne: 'deleted' } },
      { $set: { status: 'deleted', completedAt: new Date() } }
    );
  }

  return { success: true, postId: String(post._id) };
}

export async function likePost(postId: string, viewerId: string) {
  await assertActiveAdultAccount(viewerId, { requireOnboarded: true });
  const post = await requirePost(postId);
  await assertPostAuthorVisible(post, viewerId);
  try {
    await PostLikeModel.updateOne(
      { postId: post._id, userId: viewerId },
      { $setOnInsert: { postId: post._id, userId: viewerId } },
      { upsert: true }
    );
  } catch (err: any) {
    if (err?.code !== 11000) throw err;
  }
  const likesCount = await PostLikeModel.countDocuments({ postId: post._id });
  return { liked: true, likes_count: likesCount };
}

export async function unlikePost(postId: string, viewerId: string) {
  await assertActiveAdultAccount(viewerId);
  const post = await requirePost(postId);
  await PostLikeModel.deleteOne({ postId: post._id, userId: viewerId });
  const likesCount = await PostLikeModel.countDocuments({ postId: post._id });
  return { liked: false, likes_count: likesCount };
}

function serializeComment(comment: any, author: SerializedAuthor, canDelete: boolean) {
  return {
    id: String(comment._id),
    post_id: String(comment.postId),
    text: comment.text,
    created_at: toIso(comment.createdAt),
    can_delete: canDelete,
    author,
  };
}

export async function listComments(
  postId: string,
  viewerId: string,
  pagination: PaginationInput
) {
  await assertActiveAdultAccount(viewerId, { requireOnboarded: true });
  const post = await requirePost(postId);
  await assertPostAuthorVisible(post, viewerId);
  const blockedIds = Array.from(await getBlockedUserIds(viewerId));
  const commentFilter: Record<string, any> = { postId: post._id };
  if (blockedIds.length) commentFilter.userId = { $nin: blockedIds };
  const total = await CommentModel.countDocuments(commentFilter);
  const comments = await CommentModel.find(commentFilter)
    .sort({ createdAt: 1, _id: 1 })
    .skip((pagination.page - 1) * pagination.limit)
    .limit(pagination.limit)
    .lean();
  const userIds = Array.from(new Set(comments.map((comment: any) => String(comment.userId))));
  const users = userIds.length
    ? await UserModel.find({ _id: { $in: userIds.map((id) => new Types.ObjectId(id)) } }).lean()
    : [];
  const authorLookups = await buildAuthorLookups(users);

  return {
    comments: comments.map((comment: any) => {
      const author = authorLookups.get(String(comment.userId))?.author || {
        id: String(comment.userId),
        username: null,
        display_name: 'Unknown member',
        avatar_url: null,
        verified: false,
      };
      const canDelete =
        String(comment.userId) === viewerId || String(post.userId) === viewerId;
      return serializeComment(comment, author, canDelete);
    }),
    pagination: buildPagination(total, pagination),
  };
}

export async function createComment(postId: string, viewerId: string, rawText: unknown) {
  await assertActiveAdultAccount(viewerId, { requireOnboarded: true });
  const post = await requirePost(postId);
  await assertPostAuthorVisible(post, viewerId);
  const text = String(rawText ?? '').trim();
  if (!text) {
    throw new AppError(400, 'EMPTY_COMMENT', 'Comment text cannot be empty.');
  }
  if (text.length > MAX_COMMENT_LENGTH) {
    throw new AppError(400, 'COMMENT_TOO_LONG', `Comments must be ${MAX_COMMENT_LENGTH} characters or fewer.`);
  }
  assertNoProhibitedContent([text], 'This comment');
  const comment = await CommentModel.create({ postId: post._id, userId: viewerId, text });
  const user = await UserModel.findById(viewerId).lean();
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  const authorLookups = await buildAuthorLookups([user]);
  const author = authorLookups.get(viewerId)!.author;
  const commentsCount = await CommentModel.countDocuments({ postId: post._id });
  return {
    comment: serializeComment(comment.toObject(), author, true),
    comments_count: commentsCount,
  };
}

export async function deleteComment(postId: string, commentId: string, viewerId: string) {
  await assertActiveAdultAccount(viewerId);
  if (!isObjectIdString(commentId)) {
    throw new AppError(400, 'INVALID_COMMENT_ID', 'Invalid comment id.');
  }
  const post = await requirePost(postId);
  const comment = await CommentModel.findById(commentId).lean();
  if (!comment || String(comment.postId) !== String(post._id)) {
    throw new AppError(404, 'COMMENT_NOT_FOUND', 'Comment not found.');
  }
  if (String(comment.userId) !== viewerId && String(post.userId) !== viewerId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only delete your own comments or comments on your post.');
  }
  await CommentModel.deleteOne({ _id: comment._id });
  const commentsCount = await CommentModel.countDocuments({ postId: post._id });
  return { success: true, commentId: String(comment._id), comments_count: commentsCount };
}
