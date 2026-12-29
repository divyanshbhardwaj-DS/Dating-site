import PolicyPage from '../components/PolicyPage';
import { SITE_NAME, SITE_OPERATOR, SUPPORT_EMAIL } from '../lib/site';

export default function Privacy() {
  return (
    <PolicyPage
      title="Privacy Policy"
      summary={`This policy explains what personal information ${SITE_NAME} (operated by ${SITE_OPERATOR}) collects, how it is used and stored, and the choices and rights you have. ${SITE_NAME} is a dating and social networking platform.`}
      sections={[
        {
          heading: '1. Who we are',
          paragraphs: [
            <>
              {SITE_NAME} (“we”, “us” or “our”) is a dating and social networking platform operated
              by {SITE_OPERATOR}. This Privacy Policy applies to the {SITE_NAME} app and website and
              to the personal information we process about you.
            </>,
            <>
              For any privacy question or request, contact us at{' '}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="text-primary hover:underline">
                {SUPPORT_EMAIL}
              </a>
              .
            </>,
          ],
        },
        {
          heading: '2. Information we collect',
          paragraphs: ['We collect the following categories of information:'],
          bullets: [
            'Registration information: your email address, your password (stored only as a salted bcrypt hash) and your name.',
            'Profile information: display name, unique username, bio, gender, date of birth (used to verify that you are 18 or older), location, website, privacy settings (such as whether your gender or age is shown), and the avatar and cover images you upload.',
            'Media you upload: photos, videos, audio/voice recordings and documents used for your profile, gallery, posts and chat messages.',
            'Chat and communication data: your one-to-one messages, gift messages, read receipts, and the signalling data needed to connect audio/video calls. Audio and video calls themselves run directly between the two participants and are not recorded by us.',
            'Social activity: the posts you create, likes, comments, follows, profile likes (used to deliver automatic greetings between members), and the discovery/swipe decisions we store on your device to personalise discovery.',
            'Payment and transaction records: the coin packs or plans you buy, amounts, provisional and confirmed coin credits, payment status, order references, any UTR / transaction reference you submit, payment screenshots you upload, and your wallet transaction history. Website payments happen in your own UPI app: we never ask for your UPI PIN or UPI credentials. For purchases made in the Android app through Google Play Billing, we store the Google Play product ID, order ID, purchase token, purchase time, subscription status, auto-renew flag and expiry time; we do not receive or store your full card or bank details.',
            'Safety and moderation data: reports you submit or that concern your account (including the reason, any details you provide and a snapshot of the reported content), members you block, moderation actions and warnings, account status (active, suspended or banned), suspension end date and the reason, and an internal moderation audit log recording which administrator took each action.',
            'Age and eligibility data: your date of birth and the resulting adult-eligibility flag used to block under-18 accounts from discovery, matching, posting and chat.',
            'Device and technical information: authentication tokens kept in your browser’s local storage, IP address, browser/device information and interaction logs, processed as needed to secure the service, prevent abuse and enforce rate limits.',
          ],
        },
        {
          heading: '3. How we use your information',
          bullets: [
            'to create and secure your account and let you sign in;',
            'to provide the Platform: discovery, profiles, posts, chat, calls, gifts and the coin wallet;',
            'to process purchases, credit coins, maintain subscriptions and keep transaction records;',
            'for Google Play purchases, to verify purchase tokens with Google Play, acknowledge or consume completed purchases, deliver coins and subscriptions, restore purchases across devices, and reverse coins when Google Play reports a refund, chargeback or revocation;',
            'to review uploaded payment screenshots and reconcile UPI payments against our bank records;',
            'to enforce the 18+ age requirement and block underage accounts;',
            'to operate safety features: process reports and blocks, review reported content, remove violating content, warn, suspend or ban members, detect repeat offenders and maintain an audit log of moderation actions;',
            'to filter objectionable content in profiles, posts, comments and messages;',
            'to personalise discovery and show you relevant members;',
            'to provide customer support and respond to your requests;',
            'to detect, prevent and address fraud, abuse, spam and security incidents;',
            'to comply with legal obligations and enforce our Terms.',
          ],
        },
        {
          heading: '4. How we store your information',
          paragraphs: [
            'Application data — profiles, chats, posts, follows, wallets, plans, subscriptions and media metadata — is stored in our MongoDB database, operated by our hosting provider.',
            'Uploaded files (photos, videos, audio and documents) are stored in a private Supabase Storage bucket. Files are never written to our application server’s disk, and access to them is granted through short-lived signed links rather than permanent public URLs.',
            'Payment screenshots are stored in the same private bucket and are visible to authorised payment administrators for reconciliation. They may contain details displayed by your UPI app, so crop unrelated personal or account information before uploading.',
            'Google Play purchase tokens are stored server-side in our database, are never returned to other members, and are used only to verify purchases and manage subscriptions with Google Play. Moderation reports, content snapshots, block records, account status and the moderation audit log are stored in our database and visible only to authorised administrators.',
            'Passwords are stored as bcrypt hashes and are never stored in plain text. Sign-in uses a signed authentication token that is sent with your requests. If an account is deleted, suspended or banned, existing sessions are invalidated so the token stops working.',
            'We keep personal information for as long as your account is active and as needed to provide the service, resolve disputes, prevent abuse and comply with legal obligations. When you delete your account in the app, we delete your profile, posts, media, chats, likes, follows, wallet, purchases, reports, blocks and related records (see section 7). We may retain limited records where required by law or for legitimate fraud, safety and abuse-prevention purposes.',
          ],
        },
        {
          heading: '5. Sharing and third-party services',
          paragraphs: [
            'We do not sell your personal information. We share it only with:',
          ],
          bullets: [
            'infrastructure and service providers that run the Platform for us — cloud hosting, our MongoDB database provider, Supabase Storage for uploaded media, real-time messaging infrastructure and email delivery providers (such as Brevo or Resend) for configured notification emails;',
            'our payment administrators, who can view payment screenshots and related order details to verify payments;',
            'your UPI app and bank, which you choose to pay with — they receive the payment details needed to complete your transfer and provide the transaction reference (UTR) that we later match against our bank statement;',
            'Google Play (and our Google Play Developer API integration) for purchases made in the Android app — Google Play processes the payment, and we send the purchase token and product details to Google to verify the purchase, acknowledge or consume it, and sync subscription status, refunds and revocations. Google handles your payment method under its own privacy policy; we do not receive your full card or bank account details;',
            'authorities or other parties where we are legally required to disclose information, or where needed to protect the rights, safety or property of our members or the public;',
            'a successor entity in connection with a merger, acquisition or sale of assets, with notice to you where applicable.',
          ],
        },
        {
          heading: '6. Security',
          paragraphs: [
            'We apply technical and organisational measures appropriate to the data we handle, including bcrypt password hashing, signed authentication tokens with session revocation, server-side permission checks on every data access, rate limiting on API endpoints, a private media bucket with signed access links, and file type/size validation for uploads. Server-side secrets are never exposed to the browser. Google Play purchases are verified server-side with the Google Play Developer API before coins or subscriptions are delivered, and purchase verification is idempotent to prevent duplicate credits.',
            'No method of transmitting or storing information is completely secure, so we cannot guarantee absolute security. Please keep your password confidential and contact us immediately if you suspect unauthorised access to your account.',
          ],
        },
        {
          heading: '7. Your rights and account deletion',
          paragraphs: [
            'Depending on the law that applies to you, you may have the right to access, correct, delete or restrict the processing of your personal information, to object to certain processing, and to receive a copy of your data.',
            'You can review and edit most profile information directly in your account settings at any time.',
            'You can delete your account directly in the app: open your Profile page and choose “Delete account permanently”. This calls our server endpoint (DELETE /api/auth/me), removes your account and cascades the deletion of your profile, posts, media, messages, chats, wallet activity, purchases, subscriptions, reports, blocks and related data, and signs you out. You can also email us from your registered email address if you need help with deletion.',
            'We will action verified deletion requests and keep only the records we must retain by law or need for legitimate security and abuse-prevention purposes. Note that if you purchased a subscription through Google Play, deleting your Mingloo account does not cancel the Google Play subscription — cancel it in Google Play Store → Payments & subscriptions → Subscriptions.',
          ],
        },
        {
          heading: '8. Cookies and local storage',
          paragraphs: [
            'We do not use advertising cookies. We use your browser’s local storage to keep you signed in, remember your preferences and remember your discovery decisions on your device.',
          ],
        },
        {
          heading: '9. Children’s privacy',
          paragraphs: [
            SITE_NAME +
              ' is for adults aged 18 and over. We require a date of birth during onboarding and validate it on our servers; accounts under 18 cannot complete onboarding and are blocked from discovery, matching, posting and chat. We do not knowingly collect personal information from anyone under 18. If you believe a minor has provided us with information, contact us and we will take steps to delete it.',
          ],
        },
        {
          heading: '10. Changes to this policy',
          paragraphs: [
            'We may update this Privacy Policy from time to time. The latest version is always published on this page, and the “Last updated” date at the top shows when it was most recently changed.',
          ],
        },
        {
          heading: '11. Contact for privacy queries',
          paragraphs: [
            'Questions, requests and complaints about your personal information are handled by email:',
          ],
          bullets: [
            <>
              Privacy/support email:{' '}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="text-primary hover:underline">
                {SUPPORT_EMAIL}
              </a>
            </>,
            <>
              Operator: <strong className="text-white/80">{SITE_OPERATOR}</strong> (operator of{' '}
              {SITE_NAME})
            </>,
            'Please include the email address registered to your account so we can verify your request.',
          ],
        },
      ]}
    />
  );
}
