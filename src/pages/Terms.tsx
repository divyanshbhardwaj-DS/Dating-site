import { Link } from 'react-router-dom';
import PolicyPage from '../components/PolicyPage';
import { SITE_NAME, SITE_OPERATOR, SUPPORT_EMAIL } from '../lib/site';

export default function Terms() {
  return (
    <PolicyPage
      title="Terms & Conditions"
      summary={`These terms govern your use of ${SITE_NAME}, a dating and social networking platform operated by ${SITE_OPERATOR}. Please read them carefully before creating an account.`}
      sections={[
        {
          heading: '1. Agreement to these terms',
          paragraphs: [
            <>
              These Terms &amp; Conditions (the “Terms”) are a binding agreement between you and{' '}
              {SITE_OPERATOR}, the operator of {SITE_NAME} (“{SITE_NAME}”, “we”, “us” or “our”).
            </>,
            <>
              By creating an account, accessing or otherwise using {SITE_NAME}, you confirm that you
              have read, understood and agree to these Terms and to our{' '}
              <Link to="/privacy" className="text-primary hover:underline">
                Privacy Policy
              </Link>
              . If you do not agree, please do not use the Platform.
            </>,
            'We may update these Terms from time to time. The latest version is always published on this page. Continued use of the Platform after changes means you accept the updated Terms.',
          ],
        },
        {
          heading: '2. Eligibility and account registration',
          paragraphs: [
            <>
              {SITE_NAME} is intended for adults aged 18 or older who want to meet and connect with
              other people. To register you provide your email address, a password and profile
              details. You agree that:
            </>,
          ],
          bullets: [
            'you are at least 18 years old and legally able to enter into this agreement;',
            'you will provide accurate, current and complete information, including your date of birth, and keep it up to date;',
            'you are responsible for all activity that happens under your account and will keep your password confidential;',
            'you will tell us promptly at the support email below if you believe your account has been accessed without permission;',
            'you will not create additional accounts to evade a suspension or these Terms.',
          ],
        },
        {
          heading: '2A. Age verification (18+)',
          paragraphs: [
            'You must be at least 18 years old to use ' +
              SITE_NAME +
              '. We validate your date of birth on our servers during sign-up and profile editing. Accounts that do not meet the minimum age cannot complete onboarding, are refused access to discovery, matching and chat, and may be removed. You must not falsify your date of birth or help anyone under 18 use the Platform.',
          ],
        },
        {
          heading: '3. Using the dating and social networking platform',
          paragraphs: [
            <>
              {SITE_NAME} is a dating and social networking platform. Core features include
              discovering other members, social profiles, posts, followers, likes and comments, and
              real-time one-to-one messaging.
            </>,
            'You are responsible for your own interactions and conversations with other members. We do not background-check or verify members, and we are not a party to any arrangement, relationship or agreement that forms between members.',
            'Use the Platform respectfully. Members who breach these Terms may have their content removed or their account restricted.',
          ],
        },
        {
          heading: '4. Chat, audio/video calls and virtual gifts',
          paragraphs: [
            'Members can exchange real-time messages, including text, images, video, audio recordings and documents, and can make audio and video calls with members they share a chat with.',
            'You may send virtual emoji gifts (for example roses, hearts, crowns and diamonds) to other members. Gifts are bought with coins from your wallet and are delivered instantly in the chat.',
            'When a gift is received, the recipient’s wallet may be credited with coins according to the gift rules shown in the app — female recipients receive the full coin value of a gift in their wallet in real time.',
            'Do not record, screenshot or redistribute other members’ messages or calls without their consent, and never use chat or calls to harass, threaten, deceive or spam other members.',
          ],
        },
        {
          heading: '5. Virtual coin packages and subscriptions',
          paragraphs: [
            'Coins are virtual credits used inside ' +
              SITE_NAME +
              '. They can be obtained in two ways:',
          ],
          bullets: [
            'One-time coin packs — a single purchase that credits a fixed number of coins, sometimes with bonus coins;',
            'Weekly and monthly subscription plans — a recurring purchase that credits coins at the start of each billing period while the subscription is active.',
            'A free welcome coin bonus may be granted once when you register.',
          ],
        },
        {
          heading: '5A. Website UPI payments vs Google Play purchases',
          paragraphs: [
            'On the ' +
              SITE_NAME +
              ' website (and any web-based purchase flow), coin packs and plans are paid manually by UPI QR transfer as described in section 7. In the ' +
              SITE_NAME +
              ' Android app distributed on Google Play, all digital purchases (coin packs and weekly/monthly subscriptions) are processed through Google Play Billing. We do not offer manual UPI or any external payment link inside the Play-distributed app.',
            'Weekly and monthly plans bought through Google Play are auto-renewing subscriptions: Google Play charges the renewal price at the start of each billing period until you cancel. You can review, cancel or manage your Play subscriptions in the Google Play Store app (Payments & subscriptions → Subscriptions). Cancelling stops future renewals; access already paid for continues until the end of the current period. Deleting the app does not cancel a Play subscription.',
            'Google Play acts as merchant of record for Play purchases, handles payment processing and taxes, and its refund rules apply in addition to our Refund & Cancellation Policy. We do not receive your full card or bank details — only the purchase token, order details and subscription status needed to verify and deliver your purchase.',
          ],
        },
        {
          heading: '6. Coin usage and validity',
          paragraphs: [
            'The exact coin amount, bonus coins, price, currency and billing interval of every plan are displayed in your Wallet before you confirm a purchase.',
          ],
          bullets: [
            'Coins are used to send gifts in chat; the coin cost of each gift is shown in the gift menu before you send it.',
            'Coins are virtual items with no cash value. They cannot be withdrawn, redeemed for cash, exchanged for money or paid out to you — ' +
              SITE_NAME +
              ' does not offer any coin withdrawal, cash-out or user payout feature.',
            'Coins do not expire while your account is active.',
            'Coin purchases are subject to our Refund & Cancellation Policy; once coins have been credited and used, they are generally not refundable.',
            'Gift costs and plan prices may change over time; changes apply to future sends and purchases and do not reduce your existing balance.',
          ],
        },
        {
          heading: '7. Payment processing and wallet crediting',
          paragraphs: [
            'Website UPI payments: on the website, purchases are paid manually with UPI. When you choose a coin pack, ' +
              SITE_NAME +
              ' creates a payment order with a unique reference and shows a QR code (and UPI ID) for our designated collection account. You complete the payment yourself in your own UPI app, then upload a screenshot of the completed payment. You may also submit the UTR / transaction reference.',
            SITE_NAME +
              ' does not process card payments on the website and does not use a payment gateway for UPI payments: we never collect or store your card number, UPI PIN, bank account or UPI credentials — the payment happens entirely between you and your UPI app / bank.',
            'Google Play purchases: inside the Android app from Google Play, payment is completed through Google Play Billing. After Google Play approves a purchase, the app sends the purchase token to our server, which verifies it with the Google Play Developer API before crediting coins or activating a subscription. If verification fails or the purchase is pending or cancelled, no coins are credited. When Google Play reports a refund, chargeback or revocation, we reverse the corresponding coins and update the purchase record.',
            'After you submit a payment screenshot, the purchased coins are credited provisionally while our team checks the payment against our bank statement. A screenshot or UTR alone does not confirm that money reached us. If the payment is not found, we may reject the order and reverse the provisional coins; your wallet can show a negative balance if you already spent them. You will receive an in-app notice and an email when the order is rejected.',
            'When a payment is confirmed, the provisional coin credit is confirmed and any plan is activated for its billing period. The decision appears in your in-app transaction history and notifications.',
            'Weekly and monthly plans do not renew or charge automatically: each new billing period starts only after you pay again for that plan and the payment is verified. You can cancel an active plan at any time from your Wallet, which stops the plan; coins already credited for a period are not removed when you cancel.',
            'You are responsible for paying the exact amount shown for your order. We may change plan prices for future purchases; the price shown on your payment order is the price you pay.',
          ],
        },
        {
          heading: '8. Prohibited activities',
          paragraphs: ['You must not use ' + SITE_NAME + ' to:'],
          bullets: [
            'harass, threaten, bully, defame or abuse other members, or target anyone with hate speech or discrimination;',
            'share sexually explicit content without consent, post any content involving minors, or upload any child sexual abuse material;',
            'promote or solicit sexual exploitation, prostitution, escort services, compensated dating, sugar-dating arrangements or any exchange of money, gifts or coins for sexual favours or companionship;',
            'impersonate another person, run fake profiles, or misrepresent your identity or intentions;',
            'commit or facilitate fraud, scams, phishing, or solicit money or payments from other members;',
            'send spam, unsolicited advertising or promotional messages, or farm coins through abusive behaviour;',
            'scrape, harvest or mine data, create accounts by automated means, or interfere with the service or other members’ access;',
            'attempt to gain unauthorised access to accounts, systems or data, hack, or reverse engineer any part of the Platform;',
            'post content that infringes intellectual property rights, is illegal, or violates applicable law;',
            'use the Platform for any commercial or illegal purpose without our written permission.',
          ],
        },
        {
          heading: '9. Content moderation, suspension and termination',
          paragraphs: [
            <>
              Members can report profiles, posts, comments, messages and media, and can block other members, using the
              in-app safety menu. Reports are reviewed by our moderation team under our{' '}
              <Link to="/community-guidelines" className="text-primary hover:underline">
                Community Guidelines
              </Link>
              ; every moderation action is logged.
            </>,
            'We may remove content that violates these Terms or our policies, issue a warning, or temporarily suspend or permanently ban an account. Repeat offenders and serious violations (including sexual exploitation, compensated dating, harassment, scams and any content involving minors) may be banned without prior notice.',
            'We may suspend or terminate accounts that breach these Terms, create risk for other members, or are required to be restricted for legal or security reasons. Where we believe it is necessary, we may act without prior notice. Suspended or banned accounts cannot sign in and their access to discovery, matching, chat and posting is blocked on the server.',
            'You may stop using ' +
              SITE_NAME +
              ' at any time and delete your account directly in the app from your Profile page (Delete account). Deleting your account removes your profile, content and related data as described in our Privacy Policy. You can also contact us by email for help with deletion.',
            'Coin balances and content held in an account that is terminated for rule violations are not refundable, except where applicable law requires otherwise.',
            'If you believe your account was suspended in error, contact us with your registered email address and we will review the matter.',
          ],
        },
        {
          heading: '10. User-generated content',
          paragraphs: [
            'You keep ownership of the content you create on ' +
              SITE_NAME +
              ' — your posts, photos, videos, captions, comments and messages.',
            'By posting content you grant us a non-exclusive, worldwide, royalty-free licence to store, host, transmit and display that content as needed to operate and provide the Platform to you and other members.',
            'You are responsible for your content and must have the rights to share it. Content you post publicly is visible to other members, and messages are visible to the participants of that chat.',
            'We use automated filters to block objectionable content (including sexual exploitation, harassment, spam and compensated-dating solicitation) in profiles, posts, comments and messages. Automated filtering can make mistakes, and we may also remove content that breaks these Terms or that we are asked to remove for legal reasons.',
            'You can report any content or member you see using the in-app report option, and block members so they cannot contact or follow you. Reports include a snapshot of the content so it can be reviewed even if it is later edited or deleted.',
          ],
        },
        {
          heading: '11. Intellectual property',
          paragraphs: [
            'The ' +
              SITE_NAME +
              ' name, logo, software, design and content (other than members’ content) belong to ' +
              SITE_OPERATOR +
              ' or its licensors. We grant you a limited, personal, non-transferable licence to use the Platform for its intended purpose.',
            'You may not copy, modify, distribute, sell or reverse engineer any part of the Platform except where applicable law expressly permits it.',
          ],
        },
        {
          heading: '12. Disclaimers and limitation of liability',
          paragraphs: [
            'The Platform is provided on an “as is” and “as available” basis to the fullest extent permitted by applicable law. We do not warrant that it will be uninterrupted, error-free or that using it will result in any particular relationship or outcome.',
            'To the maximum extent permitted by applicable law, ' +
              SITE_OPERATOR +
              ' and ' +
              SITE_NAME +
              ' are not liable for indirect, incidental, special, consequential or punitive damages, or for loss of data, goodwill or profits, arising from your use of the Platform.',
            'Our aggregate liability for any claim arising out of or relating to the Platform will not exceed the total amount you have paid to ' +
              SITE_NAME +
              ' in the six (6) months before the event giving rise to the claim.',
            'Nothing in these Terms limits or excludes any liability that cannot be limited or excluded under applicable law.',
          ],
        },
        {
          heading: '13. Changes to the Platform',
          paragraphs: [
            'We may add, change or discontinue features, coin plans, gift catalogues or pricing over time. Where a change materially affects a purchase you have already made, we will handle it in line with these Terms and applicable law.',
          ],
        },
        {
          heading: '14. Contact and dispute resolution',
          paragraphs: [
            'If you have a question, complaint or dispute, please contact us first — most issues are resolved quickly by email:',
          ],
          bullets: [
            <>
              Support email:{' '}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="text-primary hover:underline">
                {SUPPORT_EMAIL}
              </a>
            </>,
            <>
              See our{' '}
              <Link to="/contact" className="text-primary hover:underline">
                Contact Us
              </Link>{' '}
              page for what to include in your message.
            </>,
            <>
              Payment and refund questions are also covered by our{' '}
              <Link to="/refund-policy" className="text-primary hover:underline">
                Refund &amp; Cancellation Policy
              </Link>
              .
            </>,
          ],
        },
      ]}
    />
  );
}
