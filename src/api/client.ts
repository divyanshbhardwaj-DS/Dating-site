export interface UserProfile {
  id: string;
  firebase_uid: string;
  email: string | null;
  display_name: string;
  username?: string | null;
  bio?: string;
  gender: 'male' | 'female' | 'other' | null;
  date_of_birth?: string | null;
  age?: number | null;
  location?: string;
  website?: string | null;
  show_gender?: boolean;
  show_age?: boolean;
  avatar_url: string | null;
  cover_url?: string | null;
  verified?: boolean;
  onboarded: boolean;
  account_status?: 'active' | 'suspended' | 'banned';
  status_reason?: string | null;
  is_adult?: boolean;
  minimum_age?: number;
  is_online?: boolean;
  rating?: number | null;
  rating_count?: number;
  created_at: string;
  updated_at: string;
}

export interface UpdateProfileInput {
  display_name?: string;
  username?: string;
  bio?: string | null;
  gender?: 'male' | 'female' | 'other' | null;
  date_of_birth?: string | null;
  location?: string | null;
  website?: string | null;
  show_gender?: boolean;
  show_age?: boolean;
  avatar_url?: string | null;
  avatarMediaId?: string | null;
  coverMediaId?: string | null;
}

export interface ProfileStats {
  posts: number;
  followers: number;
  following: number;
}

export interface WalletInfo {
  user_id: string;
  balance: number;
  updated_at: string;
}

export interface Gift {
  id: string;
  name: string;
  emoji: string;
  coin_cost: number;
  sort_order: number;
}

export interface Plan {
  id: string;
  name: string;
  description: string | null;
  coins: number;
  bonus_coins: number;
  price_cents: number;
  currency: string;
  interval: 'one_time' | 'weekly' | 'monthly';
  google_play_product_id?: string | null;
  sort_order: number;
}

export interface WalletTransaction {
  id: string;
  user_id: string;
  amount: number;
  kind: string;
  reference_id: string | null;
  description: string | null;
  created_at: string;
}

export interface ActiveSubscription {
  id: string;
  user_id: string;
  plan_id: string;
  status: 'active' | 'cancelled' | 'expired';
  provider?: 'upi' | 'google_play';
  auto_renewing?: boolean;
  started_at: string;
  current_period_end: string;
  created_at: string;
  plan_name?: string;
  plan_interval?: string;
}

export type PaymentOrderStatus = 'pending' | 'provisional' | 'verified' | 'rejected' | 'expired';

/** A manual UPI payment order with a provisional screenshot credit pending review. */
export interface PaymentOrder {
  id: string;
  user_id: string;
  user_email?: string | null;
  order_ref: string;
  plan_id: string;
  plan_name: string;
  interval: 'one_time' | 'weekly' | 'monthly';
  coins: number;
  amount_cents: number;
  currency: string;
  status: PaymentOrderStatus;
  utr: string | null;
  utr_submitted_at: string | null;
  proof_media_id?: string | null;
  proof_submitted_at?: string | null;
  proof_url?: string | null;
  created_at: string;
  expires_at: string;
  reviewed_at: string | null;
  reject_reason: string | null;
  credited_at: string | null;
  reversed_at?: string | null;
  upi_uri: string | null;
  qr_data_url: string | null;
  upi_vpa: string | null;
  payee_name: string | null;
}

/** Admin-only UPI collection configuration. */
export interface UpiAdminConfig {
  configured: boolean;
  vpa: string | null;
  account_holder_name: string | null;
  qr_image_data_url: string | null;
  updated_at: string | null;
}

export interface CreditOutcome {
  credited: boolean;
  alreadyCredited: boolean;
  creditInFlight?: boolean;
  wallet?: { balance: number } | null;
}

export interface ReconcileRowResult {
  row: number;
  utr: string;
  amount_paise: number | null;
  result: string;
  order_id?: string;
  message: string;
}

/** Sanitized member row returned by GET /admin/users. */
export interface AdminUserSummary {
  id: string;
  email: string;
  display_name: string;
  username: string | null;
  gender: 'male' | 'female' | 'other' | null;
  verified: boolean;
  onboarded: boolean;
  role: string;
  created_at: string | null;
  last_login_at: string | null;
  wallet_balance: number;
  posts_count: number;
  media_count: number;
  account_status?: 'active' | 'suspended' | 'banned';
  suspended_until?: string | null;
  status_reason?: string | null;
  date_of_birth?: string | null;
  age?: number | null;
  open_reports_count?: number;
  strikes?: number;
}

export interface AgeNoticeResult {
  totalMissingAge: number;
  notified: number;
  notificationsSkipped: number;
  emailConfigured: boolean;
  emailsSent: number;
  emailsFailed: number;
  emailsSkipped: number;
}

export type ReportTargetType = 'user' | 'profile' | 'post' | 'comment' | 'message' | 'media';
export type ReportReason =
  | 'harassment'
  | 'sexual_content'
  | 'minor_safety'
  | 'compensated_dating'
  | 'spam'
  | 'scam'
  | 'impersonation'
  | 'violence'
  | 'other';

export interface SafetyReport {
  id: string;
  reporter_id: string;
  target_user_id: string;
  target_type: ReportTargetType;
  target_id: string;
  reason: ReportReason;
  details: string | null;
  content_snapshot?: string | null;
  status: 'open' | 'resolved' | 'dismissed';
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  resolution_action: string | null;
  resolution_note: string | null;
  content_removed: boolean;
  created_at: string;
  reporter?: { id: string; display_name: string; username: string | null; email?: string | null } | null;
  target_user?: {
    id: string;
    display_name: string;
    username: string | null;
    account_status: string;
    suspended_until?: string | null;
    onboarding_complete?: boolean;
    email?: string | null;
  } | null;
  open_reports?: number;
  upheld_reports?: number;
  repeat_offender?: boolean;
}

export interface BlockedUser {
  id: string;
  display_name: string;
  username: string | null;
  avatar_url: string | null;
  blocked_at: string;
}

export interface ModerationActionEntry {
  id: string;
  admin_id: string;
  action: string;
  report_id: string | null;
  target_type: string;
  target_id: string;
  target_user_id: string | null;
  reason: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface ModerationReportsResponse {
  reports: SafetyReport[];
  stats: {
    open_reports: number;
    banned_users: number;
    suspended_users: number;
    repeat_offender_threshold: number;
  };
  pagination: PaginationMeta;
}

export interface BillingConfig {
  provider: 'google_play';
  enabled: boolean;
  package_name: string | null;
  products: Array<{
    plan_id: string;
    product_id: string;
    product_type: 'inapp' | 'subs';
    interval: 'one_time' | 'weekly' | 'monthly';
    plan: Plan;
  }>;
  all_plans: Plan[];
}

export interface GooglePlayPurchaseSummary {
  id: string;
  plan_id: string;
  product_id: string;
  product_type: 'inapp' | 'subs';
  order_id: string | null;
  purchase_state: number | null;
  status: string;
  acknowledged: boolean;
  consumed: boolean;
  coins_credited: number;
  credited_at: string | null;
  expiry_time: string | null;
  auto_renewing: boolean;
  purchase_time: string | null;
  last_synced_at: string | null;
  refunded_at: string | null;
  created_at: string | null;
}

export interface GooglePlayVerifyResult {
  status: string;
  credited: boolean;
  already_credited: boolean;
  message: string;
  purchase: GooglePlayPurchaseSummary;
  wallet?: WalletInfo | null;
  subscription?: ActiveSubscription | null;
}

export interface DeleteUserResult {
  deleted_user: {
    id: string;
    email: string;
    display_name: string;
    username: string | null;
  };
  deleted: {
    media_objects: number;
    media: number;
    posts: number;
    comments: number;
    post_likes: number;
    profile_likes: number;
    follows: number;
    chats: number;
    messages: number;
    wallet: number;
    wallet_transactions: number;
    subscriptions: number;
    purchases: number;
    payment_orders: number;
    push_subscriptions: number;
    reports?: number;
    blocks?: number;
    moderation_actions?: number;
    google_play_purchases?: number;
  };
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  recipient_id: string;
  type: 'text' | 'gift' | 'image' | 'video' | 'voice' | 'audio' | 'file';
  content: string;
  gift_id: string | null;
  gift_name: string | null;
  gift_emoji: string | null;
  coin_cost: number;
  media_url: string | null;
  file_name: string | null;
  mime_type: string | null;
  duration_ms: number | null;
  media_id?: string | null;
  media_size?: number | null;
  created_at: string;
}

export type MediaScope = 'profile' | 'gallery' | 'cover' | 'post' | 'chat' | 'payment';
export type MediaCategory = 'image' | 'video' | 'audio' | 'voice' | 'document';

export interface MediaInfo {
  id: string;
  scope: MediaScope;
  chatId: string | null;
  category: MediaCategory;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  durationMs: number | null;
  status: 'pending' | 'ready' | 'deleted';
  createdAt: string;
  completedAt: string | null;
}

export interface PresignUploadInput {
  scope: MediaScope;
  chatId?: string;
  category: MediaCategory;
  fileName: string;
  contentType: string;
  size: number;
}

export interface UploadTicket {
  media: MediaInfo;
  uploadUrl: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresIn: number;
}

export interface MediaUrlResponse {
  media: MediaInfo;
  url: string;
  expiresIn: number | null;
}

export interface PublicUser {
  id: string;
  username?: string | null;
  display_name: string;
  bio?: string;
  location?: string;
  website?: string | null;
  gender: 'male' | 'female' | 'other' | null;
  age?: number | null;
  avatar_url: string | null;
  cover_url?: string | null;
  verified?: boolean;
  onboarded?: boolean;
  created_at?: string;
  stats?: ProfileStats;
  is_following?: boolean;
  is_self?: boolean;
  is_online?: boolean;
  rating?: number | null;
  rating_count?: number;
}

export interface UserCard {
  id: string;
  username: string | null;
  display_name: string;
  avatar_url: string | null;
  verified: boolean;
  is_following: boolean;
  is_self: boolean;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
  totalPages: number;
}

export interface PostMedia {
  id: string;
  media_type: 'image' | 'video';
  mime_type: string;
  file_name: string;
  duration_ms: number | null;
  url: string | null;
}

export interface PostAuthor {
  id: string;
  username: string | null;
  display_name: string;
  avatar_url: string | null;
  verified: boolean;
}

export interface Post {
  id: string;
  author: PostAuthor;
  caption: string;
  media: PostMedia[];
  created_at: string;
  likes_count: number;
  comments_count: number;
  liked_by_me: boolean;
  is_owner: boolean;
}

export interface PostComment {
  id: string;
  post_id: string;
  text: string;
  created_at: string;
  can_delete: boolean;
  author: PostAuthor;
}

export interface ConversationSummary {
  id: string;
  other: PublicUser;
  last_message: ChatMessage | null;
  last_message_at: string;
  unread_count?: number;
  created_at: string;
}

export type LeaderboardPeriod = 'weekly' | 'monthly' | 'all_time';

export interface GiftBoxGift {
  gift_id: string;
  name: string;
  emoji: string;
  count: number;
  coin_cost: number;
  total_coins: number;
  last_received_at: string;
}

export interface GiftBoxResponse {
  user: {
    id: string;
    display_name: string;
    username: string | null;
    avatar_url: string | null;
    verified: boolean;
  };
  is_self: boolean;
  summary: {
    total_received: number;
    total_coins: number;
    unique_gifts: number;
    rating: number | null;
    rating_count: number;
  };
  gifts: GiftBoxGift[];
}

export interface GiftHistoryEntry {
  id: string;
  gift_id: string | null;
  gift_name: string;
  gift_emoji: string;
  coin_cost: number;
  created_at: string;
  sender: {
    id: string;
    display_name: string;
    username: string | null;
    avatar_url: string | null;
    verified: boolean;
  };
}

export interface GiftHistoryResponse {
  history: GiftHistoryEntry[];
  pagination: PaginationMeta;
}

export interface GiftLeaderboardEntry {
  rank: number;
  user_id: string;
  username: string | null;
  display_name: string;
  avatar_url: string | null;
  verified: boolean;
  gift_count: number;
  total_coins: number;
  unique_senders: number;
  reached_at: string;
  is_current_user: boolean;
}

export interface GiftLeaderboardResponse {
  period: LeaderboardPeriod;
  period_start: string | null;
  period_end: string | null;
  timezone: string;
  ranking_rule: string;
  entries: GiftLeaderboardEntry[];
  pagination: PaginationMeta;
  current_user: GiftLeaderboardEntry | null;
}

export interface SiteNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  reference_id: string | null;
  read_at: string | null;
  created_at: string;
}

export interface WebPushConfig {
  enabled: boolean;
  publicKey: string | null;
}

export interface WebPushSubscriptionInput {
  endpoint: string;
  expirationTime: number | null;
  keys: { p256dh: string; auth: string };
}

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const DEV_API_FALLBACK = 'http://localhost:5000/api';

/**
 * API base URL. Configure VITE_API_URL for every deployed build (for example
 * https://your-api.onrender.com/api). In development it falls back to the local
 * Express server; in production an unset value uses the same origin, which
 * only works if the static host proxies /api to the backend.
 */
export function getApiBaseUrl(): string {
  let url = String(import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '').trim();
  if (!url) {
    url = import.meta.env.DEV ? DEV_API_FALLBACK : '/api';
    if (!import.meta.env.DEV && typeof console !== 'undefined') {
      console.warn(
        '[API] VITE_API_URL is not set. Falling back to same-origin /api; set VITE_API_URL to your Render backend URL before building.'
      );
    }
  }
  url = url.replace(/\/+$/, '');
  if (!/\/api$/i.test(url)) {
    url = `${url}/api`;
  }
  return url;
}

/**
 * Socket.IO base URL. Defaults to the API host (without the `/api` suffix),
 * because Socket.IO is served from the same Express HTTP server.
 */
export function getSocketBaseUrl(): string {
  const explicit = (import.meta.env.VITE_SOCKET_URL || '').trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  return getApiBaseUrl().replace(/\/api$/, '');
}

/** Resolve a relative upload path like `/uploads/abc.png` to a full URL. */
export function resolveMediaUrl(url?: string | null): string {
  if (!url) return '';
  if (/^https?:\/\//i.test(url) || url.startsWith('blob:')) return url;
  const apiRoot = getApiBaseUrl().replace(/\/api$/, '');
  return `${apiRoot}${url.startsWith('/') ? '' : '/'}${url}`;
}

import {
  ADMIN_EXPIRED_EVENT,
  ADMIN_TOKEN_KEY,
  AUTH_EXPIRED_EVENT,
  AUTH_TOKEN_KEY,
} from '../lib/auth-storage';
import { isNativeAndroidPlatform } from '../lib/platform';

export function getStoredToken(): string {
  return localStorage.getItem(AUTH_TOKEN_KEY) || '';
}

export function getAdminToken(): string {
  return localStorage.getItem(ADMIN_TOKEN_KEY) || '';
}

export function setAdminToken(token: string): void {
  localStorage.setItem(ADMIN_TOKEN_KEY, token);
}

export function clearAdminToken(): void {
  localStorage.removeItem(ADMIN_TOKEN_KEY);
}

export interface RequestOptions extends RequestInit {
  /**
   * Which bearer token to send: the normal user session (default), the admin
   * panel session, or none at all (public endpoints such as admin login).
   */
  auth?: 'user' | 'admin' | 'none';
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { auth = 'user', ...fetchOptions } = options;
  const token =
    auth === 'admin' ? getAdminToken() : auth === 'user' ? getStoredToken() : '';
  const isFormData = typeof FormData !== 'undefined' && fetchOptions.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(fetchOptions.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!headers['x-client-platform'] && isNativeAndroidPlatform()) {
    headers['x-client-platform'] = 'android';
  }

  let res: Response;
  try {
    res = await fetch(`${getApiBaseUrl()}${path}`, { ...fetchOptions, headers });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the server. Check your connection.');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && auth === 'user' && token && typeof window !== 'undefined') {
      // The stored JWT is no longer valid (expired user, rotated secret, etc.).
      // Clear it and let AuthProvider reset the UI session.
      localStorage.removeItem(AUTH_TOKEN_KEY);
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    }
    if (res.status === 401 && auth === 'admin' && token && typeof window !== 'undefined') {
      // Admin session expired or the server credentials changed — back to login.
      localStorage.removeItem(ADMIN_TOKEN_KEY);
      window.dispatchEvent(new Event(ADMIN_EXPIRED_EVENT));
    }
    throw new ApiError(
      res.status,
      data.error || 'REQUEST_FAILED',
      data.message || data.error || `Request failed (${res.status})`
    );
  }
  return data as T;
}

export interface AuthSession {
  token: string;
  user?: UserProfile;
  profile: UserProfile;
  wallet: WalletInfo;
  subscription: ActiveSubscription | null;
  isNewUser?: boolean;
  bonusAwarded?: boolean;
  signupBonusCoins?: number;
}

export const ApiClient = {
  register(email: string, password: string, name?: string) {
    return request<AuthSession>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, ...(name ? { name } : {}) }),
    });
  },

  login(email: string, password: string) {
    return request<AuthSession>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  getMe() {
    return request<{ profile: UserProfile; wallet: WalletInfo; subscription: ActiveSubscription | null }>(
      '/auth/me'
    );
  },

  deleteMe() {
    return request<{ success: boolean; message: string }>('/auth/me', { method: 'DELETE' });
  },

  updateMe(patch: UpdateProfileInput) {
    return request<{ profile: UserProfile; wallet: WalletInfo; subscription: ActiveSubscription | null }>(
      '/profiles/me',
      { method: 'PUT', body: JSON.stringify(patch) }
    );
  },

  // --- Community safety: reporting and blocking ---

  reportContent(input: {
    target_type: ReportTargetType;
    target_id: string;
    reason: ReportReason;
    details?: string | null;
  }) {
    return request<{ report: SafetyReport; duplicate: boolean }>('/reports', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  getMyReports() {
    return request<{ reports: SafetyReport[] }>('/reports/mine');
  },

  blockUser(userId: string) {
    return request<{ blocked: boolean; user_id: string }>(
      `/users/${encodeURIComponent(userId)}/block`,
      { method: 'POST' }
    );
  },

  unblockUser(userId: string) {
    return request<{ blocked: boolean; user_id: string }>(
      `/users/${encodeURIComponent(userId)}/block`,
      { method: 'DELETE' }
    );
  },

  listBlockedUsers() {
    return request<{ users: BlockedUser[] }>('/users/blocked');
  },

  // --- Google Play Billing ---

  getBillingConfig() {
    return request<BillingConfig>('/billing/config');
  },

  verifyGooglePlayPurchase(input: { productId: string; purchaseToken: string; planId?: string | null }) {
    return request<GooglePlayVerifyResult>('/billing/google/verify', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  restoreGooglePlayPurchases(
    purchases?: Array<{ productId: string; purchaseToken: string; planId?: string | null }>
  ) {
    return request<{ results: Array<GooglePlayVerifyResult & { ok: boolean; error?: string }> }>(
      '/billing/google/restore',
      { method: 'POST', body: JSON.stringify(purchases ? { purchases } : {}) }
    );
  },

  listGooglePlayPurchases() {
    return request<{ purchases: GooglePlayPurchaseSummary[] }>('/billing/google/purchases');
  },

  checkUsername(username: string) {
    return request<{ username: string; available: boolean }>(
      `/profiles/username-available?username=${encodeURIComponent(username)}`
    );
  },

  listUsers() {
    return request<{ users: PublicUser[] }>('/profiles/users');
  },

  getUser(userId: string) {
    return request<{ user: PublicUser }>(`/profiles/users/${encodeURIComponent(userId)}`);
  },

  likeProfile(userId: string) {
    return request<{
      liked: boolean;
      auto_message: { conversation_id: string; message: ChatMessage } | null;
    }>(`/profiles/users/${encodeURIComponent(userId)}/like`, { method: 'POST' });
  },

  // --- Social graph ---

  followUser(userId: string) {
    return request<{ following: boolean; followers_count: number }>(
      `/users/${encodeURIComponent(userId)}/follow`,
      { method: 'POST' }
    );
  },

  unfollowUser(userId: string) {
    return request<{ following: boolean; followers_count: number }>(
      `/users/${encodeURIComponent(userId)}/follow`,
      { method: 'DELETE' }
    );
  },

  getFollowers(userId: string, page = 1, limit = 20) {
    return request<{ users: UserCard[]; pagination: PaginationMeta }>(
      `/users/${encodeURIComponent(userId)}/followers?page=${page}&limit=${limit}`
    );
  },

  getFollowing(userId: string, page = 1, limit = 20) {
    return request<{ users: UserCard[]; pagination: PaginationMeta }>(
      `/users/${encodeURIComponent(userId)}/following?page=${page}&limit=${limit}`
    );
  },

  // --- Posts, likes and comments ---

  getUserPosts(userId: string, page = 1, limit = 12) {
    return request<{ posts: Post[]; pagination: PaginationMeta }>(
      `/posts/user/${encodeURIComponent(userId)}?page=${page}&limit=${limit}`
    );
  },

  getPost(postId: string) {
    return request<{ post: Post }>(`/posts/${encodeURIComponent(postId)}`);
  },

  createPost(input: { caption?: string; mediaIds: string[] }) {
    return request<{ post: Post }>('/posts', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  deletePost(postId: string) {
    return request<{ success: boolean; postId: string }>(
      `/posts/${encodeURIComponent(postId)}`,
      { method: 'DELETE' }
    );
  },

  likePost(postId: string) {
    return request<{ liked: boolean; likes_count: number }>(
      `/posts/${encodeURIComponent(postId)}/like`,
      { method: 'POST' }
    );
  },

  unlikePost(postId: string) {
    return request<{ liked: boolean; likes_count: number }>(
      `/posts/${encodeURIComponent(postId)}/like`,
      { method: 'DELETE' }
    );
  },

  getPostComments(postId: string, page = 1, limit = 30) {
    return request<{ comments: PostComment[]; pagination: PaginationMeta }>(
      `/posts/${encodeURIComponent(postId)}/comments?page=${page}&limit=${limit}`
    );
  },

  createComment(postId: string, text: string) {
    return request<{ comment: PostComment; comments_count: number }>(
      `/posts/${encodeURIComponent(postId)}/comments`,
      { method: 'POST', body: JSON.stringify({ text }) }
    );
  },

  deleteComment(postId: string, commentId: string) {
    return request<{ success: boolean; commentId: string; comments_count: number }>(
      `/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`,
      { method: 'DELETE' }
    );
  },

  getConversations() {
    return request<{ conversations: ConversationSummary[] }>('/chats/conversations');
  },

  startConversation(userId: string) {
    return request<{ conversation: { id: string }; other: PublicUser }>('/chats/conversations', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
  },

  getMessages(conversationId: string) {
    return request<{ messages: ChatMessage[] }>(`/chats/conversations/${conversationId}/messages`);
  },

  sendMessage(conversationId: string, content: string) {
    return request<{ message: ChatMessage }>(`/chats/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    });
  },

  /** Send a chat message referencing media already uploaded+completed in Supabase Storage. */
  sendUploadedMedia(conversationId: string, mediaId: string, content?: string) {
    return request<{ message: ChatMessage; conversation: unknown }>(
      `/chats/conversations/${conversationId}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({
          mediaId,
          ...(content && content.trim() ? { content: content.trim() } : {}),
        }),
      }
    );
  },

  sendGift(conversationId: string, giftId: string) {
    return request<{
      message: ChatMessage;
      senderBalance: number;
      recipientBalance: number;
      recipientCredited: boolean;
    }>(`/chats/conversations/${conversationId}/gifts`, {
      method: 'POST',
      body: JSON.stringify({ giftId }),
    });
  },

  getWallet() {
    return request<{
      wallet: WalletInfo;
      subscription: ActiveSubscription | null;
      transactions: WalletTransaction[];
    }>('/wallet');
  },

  getGifts() {
    return request<{ gifts: Gift[] }>('/wallet/gifts');
  },

  getGiftBox(userId?: string) {
    const query = userId ? `?userId=${encodeURIComponent(userId)}` : '';
    return request<GiftBoxResponse>(`/gifts/box${query}`);
  },

  getGiftHistory(page = 1, limit = 20) {
    return request<GiftHistoryResponse>(`/gifts/history?page=${page}&limit=${limit}`);
  },

  getGiftLeaderboard(period: LeaderboardPeriod = 'weekly', page = 1, limit = 20) {
    return request<GiftLeaderboardResponse>(
      `/gifts/leaderboard?period=${period}&page=${page}&limit=${limit}`
    );
  },

  getPlans() {
    return request<{ plans: Plan[] }>('/wallet/plans');
  },

  // --- Manual UPI QR payments ---

  createPaymentOrder(planId: string) {
    return request<{ order: PaymentOrder }>('/payments/orders', {
      method: 'POST',
      body: JSON.stringify({ planId }),
    });
  },

  listPaymentOrders() {
    return request<{ orders: PaymentOrder[] }>('/payments/orders');
  },

  getPaymentOrder(orderId: string) {
    return request<{ order: PaymentOrder }>(`/payments/orders/${orderId}`);
  },

  submitPaymentUtr(orderId: string, utr: string) {
    return request<{ order: PaymentOrder }>(`/payments/orders/${orderId}/utr`, {
      method: 'POST',
      body: JSON.stringify({ utr }),
    });
  },

  submitPaymentProof(orderId: string, mediaId: string, utr?: string) {
    return request<{ order: PaymentOrder; credit: CreditOutcome }>(`/payments/orders/${orderId}/proof`, {
      method: 'POST',
      body: JSON.stringify({ mediaId, ...(utr ? { utr } : {}) }),
    });
  },

  listNotifications() {
    return request<{ notifications: SiteNotification[] }>('/notifications');
  },

  markNotificationRead(notificationId: string) {
    return request<{ notification: SiteNotification }>(`/notifications/${notificationId}/read`, { method: 'POST' });
  },

  getWebPushConfig() {
    return request<WebPushConfig>('/notifications/push/config');
  },

  saveWebPushSubscription(subscription: WebPushSubscriptionInput) {
    return request<void>('/notifications/push/subscriptions', {
      method: 'POST',
      body: JSON.stringify(subscription),
    });
  },

  deleteWebPushSubscription(endpoint: string) {
    return request<void>('/notifications/push/subscriptions', {
      method: 'DELETE',
      body: JSON.stringify({ endpoint }),
    });
  },

  // --- Admin panel login + admin-only endpoints (separate admin session) ---

  adminLogin(adminId: string, password: string) {
    return request<{ token: string; expiresAt: string; admin: { id: string } }>('/admin/login', {
      method: 'POST',
      body: JSON.stringify({ adminId, password }),
      auth: 'none',
    });
  },

  adminListUsers(opts: { search?: string; page?: number; limit?: number } = {}) {
    const params = new URLSearchParams();
    if (opts.search?.trim()) params.set('search', opts.search.trim());
    if (opts.page) params.set('page', String(opts.page));
    if (opts.limit) params.set('limit', String(opts.limit));
    const query = params.toString();
    return request<{ users: AdminUserSummary[]; pagination: PaginationMeta }>(
      `/admin/users${query ? `?${query}` : ''}`,
      { auth: 'admin' }
    );
  },

  adminListNotifications() {
    return request<{ notifications: SiteNotification[] }>('/admin/notifications', { auth: 'admin' });
  },

  adminMarkNotificationRead(notificationId: string) {
    return request<{ notification: SiteNotification }>(`/admin/notifications/${notificationId}/read`, {
      method: 'POST',
      auth: 'admin',
    });
  },

  adminDeleteUser(userId: string) {
    return request<DeleteUserResult>(`/admin/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
      auth: 'admin',
    });
  },

  adminNotifyAgeDetails(opts: { sendEmails?: boolean; skipExisting?: boolean } = {}) {
    return request<AgeNoticeResult>('/admin/users/notify-age', {
      method: 'POST',
      auth: 'admin',
      body: JSON.stringify(opts),
    });
  },

  adminListModerationReports(opts: { status?: string; page?: number; limit?: number } = {}) {
    const params = new URLSearchParams();
    if (opts.status) params.set('status', opts.status);
    if (opts.page) params.set('page', String(opts.page));
    if (opts.limit) params.set('limit', String(opts.limit));
    const query = params.toString();
    return request<ModerationReportsResponse>(`/admin/moderation/reports${query ? `?${query}` : ''}`, {
      auth: 'admin',
    });
  },

  adminResolveReport(
    reportId: string,
    input: {
      action: 'dismiss' | 'remove_content' | 'warn' | 'suspend' | 'ban';
      note?: string | null;
      suspendDays?: number | null;
      removeContent?: boolean | null;
    }
  ) {
    return request<{ report: SafetyReport; removal: string | null }>(
      `/admin/moderation/reports/${encodeURIComponent(reportId)}/resolve`,
      { method: 'POST', body: JSON.stringify(input), auth: 'admin' }
    );
  },

  adminListModerationActions(opts: { page?: number; limit?: number } = {}) {
    const params = new URLSearchParams();
    if (opts.page) params.set('page', String(opts.page));
    if (opts.limit) params.set('limit', String(opts.limit));
    const query = params.toString();
    return request<{ actions: ModerationActionEntry[]; pagination: PaginationMeta }>(
      `/admin/moderation/actions${query ? `?${query}` : ''}`,
      { auth: 'admin' }
    );
  },

  adminSetUserStatus(
    userId: string,
    input: { status: 'active' | 'suspended' | 'banned'; reason?: string | null; suspendDays?: number | null }
  ) {
    return request<{
      user: { id: string; account_status: string; suspended_until: string | null; reason: string | null };
    }>(`/admin/moderation/users/${encodeURIComponent(userId)}/status`, {
      method: 'POST',
      body: JSON.stringify(input),
      auth: 'admin',
    });
  },

  getUpiConfig() {
    return request<{ config: UpiAdminConfig }>('/admin/payments/config', { auth: 'admin' });
  },

  setUpiConfig(input: { vpa: string; accountHolderName: string; qrImageDataUrl?: string | null }) {
    return request<{ config: UpiAdminConfig }>('/admin/payments/config', {
      method: 'PUT',
      body: JSON.stringify(input),
      auth: 'admin',
    });
  },

  adminListPaymentOrders(opts: { status?: string; page?: number; limit?: number } = {}) {
    const params = new URLSearchParams();
    if (opts.status) params.set('status', opts.status);
    if (opts.page) params.set('page', String(opts.page));
    if (opts.limit) params.set('limit', String(opts.limit));
    const query = params.toString();
    return request<{
      orders: PaymentOrder[];
      pagination: { page: number; limit: number; total: number; totalPages: number; hasMore: boolean };
    }>(`/admin/payments/orders${query ? `?${query}` : ''}`, { auth: 'admin' });
  },

  verifyPaymentOrder(orderId: string) {
    return request<{ order: PaymentOrder; credit: CreditOutcome }>(
      `/admin/payments/orders/${orderId}/verify`,
      { method: 'POST', auth: 'admin' }
    );
  },

  rejectPaymentOrder(orderId: string, reason?: string) {
    return request<{ order: PaymentOrder }>(`/admin/payments/orders/${orderId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || '' }),
      auth: 'admin',
    });
  },

  retryPaymentCredit(orderId: string) {
    return request<{ order: PaymentOrder; credit: CreditOutcome }>(
      `/admin/payments/orders/${orderId}/retry-credit`,
      { method: 'POST', auth: 'admin' }
    );
  },

  reconcilePayments(csv: string) {
    return request<{
      summary: {
        rows: number;
        credited: number;
        rejected_mismatch: number;
        duplicate_utr: number;
        unmatched: number;
        already_processed: number;
        skipped: number;
      };
      results: ReconcileRowResult[];
    }>('/admin/payments/reconcile', {
      method: 'POST',
      body: JSON.stringify({ csv }),
      auth: 'admin',
    });
  },

  cancelSubscription(subscriptionId: string) {
    return request<{ subscription: ActiveSubscription; activeSubscription: ActiveSubscription | null }>(
      `/wallet/subscriptions/${subscriptionId}/cancel`,
      { method: 'POST' }
    );
  },

  // --- Supabase Storage media helpers (signed direct upload/download) ---

  presignUpload(input: PresignUploadInput) {
    return request<UploadTicket>('/upload/presign', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  completeUpload(mediaId: string, durationMs?: number) {
    return request<MediaUrlResponse>('/upload/complete', {
      method: 'POST',
      body: JSON.stringify({
        mediaId,
        ...(durationMs && durationMs > 0 ? { durationMs: Math.round(durationMs) } : {}),
      }),
    });
  },

  getMediaMetadata(mediaId: string) {
    return request<{ media: MediaInfo }>(`/media/${mediaId}`);
  },

  getMediaUrl(mediaId: string) {
    return request<MediaUrlResponse>(`/media/${mediaId}/url`);
  },

  deleteMedia(mediaId: string) {
    return request<{ success: boolean; mediaId: string; status: 'deleted' }>(`/media/${mediaId}`, {
      method: 'DELETE',
    });
  },
};

/**
 * Direct-to-Supabase Storage upload helper: asks the backend for a short-lived
 * signed PUT URL, uploads the file straight to the private bucket, then asks
 * the backend to verify the object metadata and mark the media record ready.
 * No Supabase secret key ever reaches the browser.
 */
export async function uploadFileDirect(
  input: PresignUploadInput,
  file: Blob,
  durationMs?: number,
  onProgress?: (percent: number) => void
): Promise<MediaUrlResponse> {
  const ticket = await ApiClient.presignUpload(input);

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(ticket.method, ticket.uploadUrl, true);
    xhr.timeout = 120000;
    for (const [key, value] of Object.entries(ticket.headers || {})) {
      try {
        xhr.setRequestHeader(key, value);
      } catch {
        // Some headers may be restricted by the browser; the signed URL still works.
      }
    }
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
        return;
      }
      const message =
        xhr.responseText?.slice(0, 200) || `Upload failed (${xhr.status || 'network error'}).`;
      reject(new ApiError(xhr.status || 500, 'UPLOAD_FAILED', message));
    };
    xhr.onerror = () =>
      reject(
        new ApiError(
          0,
          'UPLOAD_NETWORK_ERROR',
          'Could not reach Supabase Storage to upload the file. Check your connection and bucket CORS settings.'
        )
      );
    xhr.ontimeout = () =>
      reject(new ApiError(0, 'UPLOAD_TIMEOUT', 'The upload timed out. Please try again.'));
    xhr.send(file);
  });

  return ApiClient.completeUpload(ticket.media.id, durationMs);
}
