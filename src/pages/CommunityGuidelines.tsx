import { Link } from 'react-router-dom';
import PolicyPage from '../components/PolicyPage';
import { SITE_NAME, SITE_OPERATOR, SUPPORT_EMAIL } from '../lib/site';

export default function CommunityGuidelines() {
  return (
    <PolicyPage
      eyebrow="Safety"
      title="Community Guidelines"
      summary={`${SITE_NAME} is an adults-only (18+) dating and social networking platform. These guidelines explain what is welcome, what is strictly prohibited, and how reporting, blocking and moderation work. They apply to every profile, photo, video, post, comment and message.`}
      sections={[
        {
          heading: '1. Adults only — 18+',
          paragraphs: [
            `${SITE_NAME} is strictly for adults aged 18 or older. Every account must provide a valid date of birth, and our server blocks accounts that do not meet the minimum age from discovery, matching, posting and chat.`,
            'Do not create an account if you are under 18, and do not help anyone under 18 use the Platform. If we learn that an account belongs to a minor, we will remove it and its content. You can report a suspected minor profile using the Report option on the profile or in chat.',
          ],
        },
        {
          heading: '2. Respect other members',
          paragraphs: [
            'Treat others the way you want to be treated. Dating involves rejection, so be polite when someone is not interested and accept a "no" without pressure.',
          ],
          bullets: [
            'No harassment, bullying, threats, hate speech or discrimination based on caste, religion, race, ethnicity, gender, sexual orientation, disability or any other characteristic.',
            'No stalking, doxxing or sharing someone else’s private information (phone number, address, workplace, photos, ID documents) without their consent.',
            'No unsolicited sexual content, sexual comments or requests for sexual favours.',
            'No impersonation, fake profiles or catfishing, and do not misrepresent your age, identity or intentions.',
          ],
        },
        {
          heading: '3. Zero tolerance for sexual exploitation and compensated dating',
          paragraphs: [
            'We have zero tolerance for sexual exploitation and illegal sexual content. The following are strictly prohibited and may be reported to law enforcement:',
          ],
          bullets: [
            'any sexual content involving minors, child sexual abuse material (CSAM) or sexualisation of minors — report it immediately;',
            'trafficking, prostitution, escort services, brothels or any form of sexual exploitation;',
            'compensated dating, sugar-dating arrangements, "escort" or "massage" offers, or soliciting money, gifts or coins in exchange for sexual favours or companionship;',
            'sharing intimate images of another person without their consent, or threatening to share them;',
            'non-consensual sexual content, revenge porn, or sexual violence.',
          ],
        },
        {
          heading: '4. No scams, spam or fraud',
          paragraphs: [
            'Never send unsolicited advertising, chain messages, phishing links, investment or job offers, or promotional spam in messages, profiles or posts. Do not ask other members for money, bank details, UPI PINs, OTPs or gift cards, and do not promote get-rich-quick schemes or gambling.',
            'Be careful with financial requests: never send money to someone you met on the Platform. If someone asks you for money, report the conversation and block them.',
          ],
        },
        {
          heading: '5. Content standards',
          bullets: [
            'Do not post or send nudity, pornography or sexually explicit material. Intimate conversations are allowed only between consenting adults through private chat.',
            'Do not post violent, graphic, gory or glorifying-violence content, or content promoting self-harm, suicide or terrorism.',
            'Do not share illegal content, drugs, weapons, stolen goods or pirated material.',
            'Do not upload content that infringes someone else’s copyright, trademark or privacy rights.',
            'Keep profile photos and posts accurate and your own. Do not upload photos of other people without their permission.',
          ],
        },
        {
          heading: '6. Reporting and blocking',
          paragraphs: [
            'You can report a member, profile, photo, post, comment, message or media item from its menu in the app. Reporting is confidential — the person you report is not told who reported them.',
            'When you report something, our safety system saves a snapshot of the reported content so it can be reviewed even if the member later edits or deletes it. You can also block a member: blocking removes their posts and messages from your experience and prevents them from following, messaging or calling you.',
            'If someone is in immediate danger or you believe a serious crime is happening, contact your local emergency services first, then tell us by email.',
          ],
        },
        {
          heading: '7. How moderation works',
          paragraphs: [
            'Reports go to a moderation queue reviewed by our trust and safety team. Depending on what we find, we may:',
          ],
          bullets: [
            'dismiss the report if the content does not break these guidelines;',
            'remove the reported content (post, comment, message, media or profile details);',
            'issue a warning to the member;',
            'temporarily suspend the account for a set period;',
            'permanently ban the account for severe or repeated violations.',
            'Every moderation decision is written to an internal audit log.',
            'We also use automated content filters that block objectionable words and phrases (including sexual exploitation, harassment, spam and compensated-dating solicitation) in profiles, bios, posts, comments and messages. Over-blocking can happen; you can contact us to ask for a review.',
            'We aim to act on reports of serious harm (such as threats, CSAM or exploitation) as a priority. Reports of fraud, extra content and other violations are normally reviewed as quickly as possible, but we do not guarantee a specific response time.',
          ],
        },
        {
          heading: '8. Repeat offenders and enforcement',
          paragraphs: [
            'Accounts that accumulate upheld reports or moderation actions are flagged as repeat offenders in our moderation dashboard. Repeated or severe violations lead to permanent account bans, loss of access to the Platform and, where required by law, a report to law enforcement.',
            'Ban evasion (creating a new account to get around a suspension or ban) is itself a violation. Suspended or banned accounts cannot sign in or use the app. If you believe a moderation decision was made in error, email us from your registered address and we will review it.',
            'Coins and content in an account terminated for violating these guidelines are not refundable, except where the law requires otherwise.',
          ],
        },
        {
          heading: '9. Your data and account deletion',
          paragraphs: [
            'You can delete your account at any time from your Profile page (Delete account). Deleting your account removes your profile, posts, media, chats and related personal data, subject to records we must keep by law or for fraud and abuse prevention.',
            'For privacy questions, see our Privacy Policy. For anything else about these guidelines, contact us by email.',
          ],
        },
        {
          heading: '10. Contact and related policies',
          bullets: [
            <>
              Support email:{' '}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="text-primary hover:underline">
                {SUPPORT_EMAIL}
              </a>
            </>,
            <>
              Read our{' '}
              <Link to="/terms" className="text-primary hover:underline">
                Terms &amp; Conditions
              </Link>{' '}
              and{' '}
              <Link to="/privacy" className="text-primary hover:underline">
                Privacy Policy
              </Link>
              .
            </>,
            <>
              {SITE_NAME} is operated by {SITE_OPERATOR}. These guidelines form part of your agreement with us.
            </>,
          ],
        },
      ]}
    />
  );
}
