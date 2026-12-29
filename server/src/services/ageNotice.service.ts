import { NotificationModel } from '../models/Notification.js';
import { UserModel } from '../models/User.js';
import { isEmailConfigured, emailAgeVerificationRequired } from './email.service.js';
import { createNotification } from './notification.service.js';
import { sendPushToUser } from './push.service.js';

const AGE_NOTICE_TYPE = 'age_verification_required';
const AGE_NOTICE_TITLE = 'Confirm your age to continue';
const AGE_NOTICE_BODY =
  'Add your date of birth in your profile to confirm you are 18 or older. Until then, your profile stays hidden and social features are limited.';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Notify every account that is missing a date of birth:
 *  - creates an in-app notification (and browser push when subscribed)
 *  - sends the age-verification email when a real email provider is configured
 *
 * Safe to re-run: accounts that already have an `age_verification_required`
 * notification are skipped completely (notification and email) unless
 * `skipExisting` is false.
 */
export async function notifyMissingAgeDetails(options: {
  sendEmails?: boolean;
  skipExisting?: boolean;
} = {}) {
  const sendEmails = options.sendEmails !== false;
  const skipExisting = options.skipExisting !== false;

  const users = await UserModel.find({
    $or: [{ dateOfBirth: null }, { dateOfBirth: { $exists: false } }],
    accountStatus: { $ne: 'banned' },
  })
    .select('_id email name dateOfBirth')
    .sort({ createdAt: 1 })
    .lean();

  const emailConfigured = isEmailConfigured();
  let notified = 0;
  let notificationsSkipped = 0;
  let emailsSent = 0;
  let emailsFailed = 0;
  let emailsSkipped = 0;

  for (const user of users as any[]) {
    const userId = String(user._id);
    const email = user.email ? String(user.email) : null;

    const existing = skipExisting
      ? await NotificationModel.exists({
          recipientType: 'user',
          recipientId: userId,
          type: AGE_NOTICE_TYPE,
        })
      : null;

    if (!existing) {
      await createNotification({
        recipientType: 'user',
        recipientId: userId,
        type: AGE_NOTICE_TYPE,
        title: AGE_NOTICE_TITLE,
        body: AGE_NOTICE_BODY,
      });
      await sendPushToUser(userId, {
        title: AGE_NOTICE_TITLE,
        body: AGE_NOTICE_BODY,
        url: '/profile/edit',
        tag: 'age-verification-required',
      }).catch(() => {});
      notified += 1;

      if (sendEmails && email) {
        if (!emailConfigured) {
          emailsSkipped += 1;
        } else {
          const ok = await emailAgeVerificationRequired({
            to: email,
            userName: String(user.name || 'there'),
          });
          if (ok) emailsSent += 1;
          else emailsFailed += 1;
          // Stay well under Brevo/Resend per-second rate limits.
          await delay(250);
        }
      }
    } else {
      notificationsSkipped += 1;
    }
  }

  return {
    totalMissingAge: users.length,
    notified,
    notificationsSkipped,
    emailConfigured,
    emailsSent,
    emailsFailed,
    emailsSkipped,
  };
}
