import { Link } from 'react-router-dom';
import PolicyPage from '../components/PolicyPage';
import { SITE_NAME, SITE_OPERATOR, SUPPORT_EMAIL } from '../lib/site';

export default function ShippingPolicy() {
  return (
    <PolicyPage
      eyebrow="Payments"
      title="Shipping & Delivery Policy"
      summary={`${SITE_NAME} is a fully digital platform operated by ${SITE_OPERATOR}. This policy explains how digital purchases — virtual coins and subscriptions — are delivered to your account.`}
      sections={[
        {
          heading: '1. No physical products are shipped',
          paragraphs: [
            SITE_NAME +
              ' does not sell, ship or deliver any physical goods. There are no shipping charges, couriers or delivery addresses involved. Everything you buy on ' +
              SITE_NAME +
              ' is digital and is delivered inside your account. Website purchases are paid by UPI QR; purchases in the Android app from Google Play are billed through Google Play Billing.',
          ],
        },
        {
          heading: '2. What “delivery” means on Mingloo',
          paragraphs: [
            'A successful purchase is delivered as follows:',
          ],
          bullets: [
            'Website UPI payments: after you upload a payment screenshot, virtual coins are credited provisionally to your Mingloo wallet while we check the UPI payment against our bank statement. Once verified, the credit is confirmed. If the payment cannot be found, the order may be rejected and the provisional coins reversed.',
            'Google Play purchases: after Google Play approves a purchase, the app sends the purchase token to our server, which verifies it with the Google Play Developer API. Once verified, the coins are credited to your wallet (or the subscription is activated) immediately, usually within seconds.',
            'Weekly and monthly plans are activated after successful payment verification, and the plan’s coins are credited to your wallet for the current billing period. Google Play subscriptions renew automatically through Google Play while active.',
            'Digital features linked to a plan become available in your account as soon as the purchase is verified.',
            'Sending a gift with coins is delivered instantly to the recipient in the chat.',
          ],
        },
        {
          heading: '3. Delivery after payment verification',
          paragraphs: [
            'Uploading a screenshot credits coins provisionally so they appear right away. An admin later checks the payment against the bank statement and confirms or rejects the order. A screenshot or UTR alone does not confirm that money reached us. If an order is rejected, provisional coins are removed and you receive an in-app notification and an email.',
            'For Google Play purchases, delivery happens only after our server successfully verifies the purchase token with Google. If Google Play reports the purchase as pending (for example a cash payment awaiting completion), coins are not delivered until the payment completes; the app will re-check on launch or when you tap “Restore purchases”.',
            'We do not ship any physical item, so no shipping address is required for any purchase.',
          ],
        },
        {
          heading: '4. Failed or pending transactions',
          paragraphs: [
            'A payment that fails, is declined, is cancelled or cannot be matched is not treated as a successful purchase. If coins were credited provisionally after a screenshot upload, those coins are reversed when the order is rejected and no plan is activated.',
            'If your bank shows a deduction for a payment that did not complete, the amount is reversed by your bank or your UPI app according to their own timelines, which are outside our control.',
          ],
        },
        {
          heading: '5. If you do not receive your purchase',
          paragraphs: [
            'If your payment was successful but your coins or subscription have not arrived:',
          ],
          bullets: [
            'open your Wallet and check the coin history for the credit;',
            'reload the app to make sure your balance is up to date;',
            'for Google Play purchases, tap “Restore purchases” in the Wallet — this re-checks your Play purchases with our server and delivers any verified coins or subscription credit that is missing;',
            'if the purchase still does not appear, email our support team with your registered email address, the payment or Google Play order reference, the amount, the date and time, and the coin pack or plan name;',
            'we will verify the payment and deliver the missing coins or subscription, or refund the amount where delivery is not possible — see our Refund & Cancellation Policy. For Google Play purchases, refunds are processed by Google Play.',
          ],
        },
        {
          heading: '6. Recurring plans',
          paragraphs: [
            'Website UPI plans: weekly and monthly plans are delivered period by period: the coins for a 7-day or 30-day period are delivered once the payment for that period has been verified. No payment is taken automatically, and no coins are delivered for a period that has not been paid for and verified. Deliveries stop once you cancel the plan from your Wallet.',
            'Google Play subscriptions: weekly and monthly subscriptions are delivered at the start of each billing period after Google Play confirms the charge and our server verifies the subscription. Google Play automatically charges the renewal until you cancel in Google Play Store → Payments & subscriptions → Subscriptions. Cancelling stops future renewals; the current paid period remains delivered until it expires. If a renewal payment fails or the subscription is put on hold, delivery for that period is paused until the payment method is updated in Google Play.',
          ],
        },
        {
          heading: '7. Delivery-related complaints and contact',
          paragraphs: [
            'For any complaint about a purchase that was not delivered, or about digital delivery in general, contact us by email:',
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
              Refunds for undelivered purchases are handled under our{' '}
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
