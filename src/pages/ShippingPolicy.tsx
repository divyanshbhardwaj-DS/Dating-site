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
              ' is digital and is delivered inside your account.',
          ],
        },
        {
          heading: '2. What “delivery” means on Mingloo',
          paragraphs: [
            'A successful purchase is delivered as follows:',
          ],
          bullets: [
            'Virtual coins are credited to your Mingloo wallet after your UPI payment has been received and verified against our bank statement. The credit appears in your wallet balance and in your coin transaction history.',
            'Weekly and monthly plans are activated after successful payment verification, and the plan’s coins are credited to your wallet for the current billing period.',
            'Digital features linked to a plan become available in your account as soon as the purchase is verified.',
            'Sending a gift with coins is delivered instantly to the recipient in the chat.',
          ],
        },
        {
          heading: '3. Delivery after payment verification',
          paragraphs: [
            'Coin packs and plans are only delivered once the payment is confirmed against our bank statement. Delivery normally follows shortly after verification, and your Wallet shows the updated balance and the transaction entry. A QR code, screenshot or submitted UTR alone is not treated as proof of payment, so an order can stay pending until the payment is matched.',
            'We do not ship any physical item, so no shipping address is required for any purchase.',
          ],
        },
        {
          heading: '4. Failed or pending transactions',
          paragraphs: [
            'A payment that fails, is declined, is cancelled or remains pending is not treated as a successful purchase. No coins are credited and no plan is activated for such transactions.',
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
            'if the purchase still does not appear, email our support team with your registered email address, the UTR / transaction reference, the amount, the date and time, and the coin pack or plan name;',
            'we will verify the payment and deliver the missing coins or subscription, or refund the amount where delivery is not possible — see our Refund & Cancellation Policy.',
          ],
        },
        {
          heading: '6. Recurring plans',
          paragraphs: [
            'Weekly and monthly plans are delivered period by period: the coins for a 7-day or 30-day period are delivered once the payment for that period has been verified. No payment is taken automatically, and no coins are delivered for a period that has not been paid for and verified. Deliveries stop once you cancel the plan from your Wallet.',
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
