import { Link } from 'react-router-dom';
import PolicyPage from '../components/PolicyPage';
import { SITE_NAME, SITE_OPERATOR, SUPPORT_EMAIL } from '../lib/site';

export default function RefundPolicy() {
  return (
    <PolicyPage
      eyebrow="Payments"
      title="Refund & Cancellation Policy"
      summary={`This policy explains when refunds can be requested for ${SITE_NAME} coin packs and subscriptions, and how to cancel a subscription. ${SITE_NAME} is operated by ${SITE_OPERATOR}.`}
      sections={[
        {
          heading: '1. Scope of this policy',
          paragraphs: [
            'This policy applies to purchases made on ' +
              SITE_NAME +
              ', including one-time virtual coin packs and weekly or monthly coin subscriptions.',
            'Nothing in this policy limits any refund or cancellation rights you have under applicable consumer law.',
          ],
        },
        {
          heading: '2. Virtual coin purchases',
          paragraphs: [
            'Coins are digital credits delivered instantly to your wallet. Once coins have been credited to your account, they are generally non-refundable, and coins that have already been spent (for example on gifts sent in chat) cannot be returned or reversed.',
            'Refunds for coin purchases are considered in the situations described below, where a payment problem occurred or where applicable law requires a refund.',
          ],
        },
        {
          heading: '3. Subscription purchases and cancellation',
          paragraphs: [
            'Weekly and monthly plans are subscriptions that renew automatically at the end of each billing period while they remain active.',
            'You can cancel your subscription at any time from your Wallet using the “Cancel subscription” option. Cancelling stops future renewals and future charges; you keep the coins already credited for the current period.',
            'Coins credited for a period you have already paid for are not refunded when you cancel, unless applicable law requires otherwise.',
          ],
        },
        {
          heading: '4. Duplicate payments',
          paragraphs: [
            'If you were charged more than once for the same purchase, contact us with both payment reference IDs, the amounts and the dates. Once we verify the duplicate charge against our payment records, we will refund the duplicate amount to the original payment method.',
          ],
        },
        {
          heading: '5. Failed transactions',
          paragraphs: [
            'If a payment fails, is declined or is left pending, it is not treated as a successful purchase: no coins are credited and no subscription is activated.',
            'If your bank or wallet shows a deduction for a failed payment, the amount is usually reversed by your bank or the payment gateway. The time it takes depends on your bank and payment provider and is outside our control — please check your account statement and contact your bank if the reversal does not appear.',
          ],
        },
        {
          heading: '6. Payment successful but coins not credited',
          paragraphs: [
            'If your payment was confirmed but your coins or subscription were not delivered:',
          ],
          bullets: [
            'check your Wallet’s coin history first — the credit appears there once it is processed;',
            'email us with your registered email address, the payment/reference ID, the amount, the date and time, and the coin pack or subscription name;',
            'we will verify the payment against our records and credit the missing coins, or — where crediting is not possible — refund the amount to the original payment method.',
          ],
        },
        {
          heading: '7. How to request a refund',
          paragraphs: ['To request a refund, email us and include:'],
          bullets: [
            'the email address registered to your Mingloo account;',
            'the payment or transaction reference ID, the amount and the date of the charge;',
            'the coin pack or subscription involved and the reason for your request;',
            'any supporting evidence, such as a screenshot of the payment confirmation.',
          ],
        },
        {
          heading: '8. Refund eligibility and processing',
          paragraphs: [
            'Every request is reviewed individually against our payment records and this policy. Approved refunds are issued back to the original payment method through our payment gateway.',
            'We do not guarantee automatic refunds or a fixed processing time: the time an approved refund takes to reach your account depends on the payment provider and your bank, and we will keep you updated on the status of your request by email.',
            'Refunds are generally not available for coins that have already been used, for periods already delivered under an active subscription, or where the account has violated our Terms — except where applicable law requires otherwise.',
          ],
        },
        {
          heading: '9. Contact',
          paragraphs: [
            'For refund, cancellation and payment questions:',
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
              Digital delivery of coins and subscriptions is described in our{' '}
              <Link to="/shipping-policy" className="text-primary hover:underline">
                Shipping &amp; Delivery Policy
              </Link>
              .
            </>,
          ],
        },
      ]}
    />
  );
}
