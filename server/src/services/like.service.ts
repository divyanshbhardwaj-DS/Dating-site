import { Types } from 'mongoose';
import { AppError } from '../errors.js';
import { ProfileLikeModel } from '../models/ProfileLike.js';
import { UserModel } from '../models/User.js';
import { isObjectIdString } from '../utils/ids.js';
import { createChatMessage, createOrGetChat } from './chat.service.js';
import { assertActiveAdultAccount, getEligibleTargetUser } from './accountGuard.service.js';
import { assertNotBlocked } from './block.service.js';

function autoGreeting(likerName: string): string {
  const first = String(likerName || '').trim().split(/\s+/)[0] || 'there';
  return `Hi ${first} 👋 Thanks for liking my profile! I'd love to get to know you — what do you like to do for fun?`;
}

export interface LikeProfileResult {
  liked: boolean;
  auto_message: {
    conversation_id: string;
    message: any;
  } | null;
}

/**
 * Record a profile like. When the liked member is female, her account sends
 * the liker one automatic greeting message (creating their chat if needed).
 * Repeated likes from the same member never trigger a second greeting.
 */
export async function likeProfile(likerId: string, targetIdRaw: string): Promise<LikeProfileResult> {
  if (!isObjectIdString(targetIdRaw)) {
    throw new AppError(400, 'INVALID_USER_ID', 'Invalid user id.');
  }
  if (likerId === targetIdRaw) {
    throw new AppError(400, 'INVALID_LIKE', 'You cannot like your own profile.');
  }

  await assertActiveAdultAccount(likerId, { requireOnboarded: true });
  await getEligibleTargetUser(targetIdRaw);
  await assertNotBlocked(likerId, targetIdRaw);

  const [liker, target] = await Promise.all([
    UserModel.findById(likerId).select('name').lean(),
    UserModel.findOne({ _id: targetIdRaw, onboarded: true }).select('gender').lean(),
  ]);
  if (!liker || !target) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  }

  const likeFilter = {
    likerId: new Types.ObjectId(likerId),
    targetId: new Types.ObjectId(targetIdRaw),
  };

  let firstLike = false;
  try {
    await ProfileLikeModel.create(likeFilter);
    firstLike = true;
  } catch (error: any) {
    if (error?.code !== 11000) throw error;
  }

  if (!firstLike || target.gender !== 'female') {
    return { liked: true, auto_message: null };
  }

  try {
    const { chat } = await createOrGetChat(targetIdRaw, likerId);
    const message = await createChatMessage({
      chatId: String(chat._id),
      senderId: targetIdRaw,
      text: autoGreeting(String(liker.name || '')),
    });
    await ProfileLikeModel.updateOne(likeFilter, {
      $set: { autoMessageSent: true, autoMessageChatId: chat._id },
    });
    return {
      liked: true,
      auto_message: { conversation_id: String(chat._id), message },
    };
  } catch (error: any) {
    // Keep the swipe working; remove the like row so a later attempt can retry.
    await ProfileLikeModel.deleteOne(likeFilter).catch(() => {});
    console.error('[LIKE] Could not send automatic greeting:', error?.message || error);
    return { liked: true, auto_message: null };
  }
}
