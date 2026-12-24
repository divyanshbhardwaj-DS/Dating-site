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
              ', including one-time virtual coin packs and weekly or monthly coin plans, paid by UPI QR payment.',
            'Nothing in this policy limits any refund or cancellation rights you have under applicable consumer law.',
          ],
        },
        {
          heading: '2. Virtual coin purchases',
          paragraphs: [
            'Coins are digital credits delivered to your wallet after your UPI payment has been verified by our team against our bank statement. Once coins have been credited to your account, they are generally non-refundable, and coins that have already been spent (for example on gifts sent in chat) cannot be returned or reversed.',
            'A QR code, a payment screenshot or a submitted UTR is not proof of payment and does not by itself create an entitlement to coins or a refund.',
            'Refunds for coin purchases are considered in the situations described below, where a payment problem occurred or where applicable law requires a refund.',
          ],
        },
        {
          heading: '3. Subscription purchases and cancellation',
          paragraphs: [
            'Weekly and monthly plans cover a billing period of 7 or 30 days. There are no automatic charges: a new period, and its coins, only start after you pay for that plan again and the payment is verified.',
            'You can stop a plan at any time from your Wallet using the “Cancel subscription” option.',
            'Coins credited for a period you have already paid for are not refunded when you cancel, unless applicable law requires otherwise.',
          ],
        },
        {
          heading: '4. Duplicate payments',
          paragraphs: [
            'If you paid more than once for the same purchase, contact us with both UTR / transaction reference IDs, the amounts and the dates. Once we verify the duplicate payment against our bank statement, we will refund the duplicate amount back to the UPI account it was paid from.',
          ],
        },
        {
          heading: '5. Failed transactions',
          paragraphs: [
            'A payment that fails, is declined, is cancelled or is left pending is not treated as a successful purchase: no coins are credited and no plan is activated.',
            'If your bank or UPI app shows a deduction for a payment that did not complete, the amount is usually reversed by your bank or your UPI app. The time it takes depends on your bank and is outside our control — please check your account statement and contact your bank if the reversal does not appear.',
          ],
        },
        {
          heading: '6. Payment successful but coins not credited',
          paragraphs: [
            'If your payment was confirmed in your UPI app but your coins or plan were not delivered:',
          ],
          bullets: [
            'check your Wallet’s coin history first — the credit appears there once it is processed;',
            'email us with your registered email address, the UTR / transaction reference, the amount, the date and time, and the coin pack or plan name;',
            'we will match the payment against our bank statement and credit the missing coins, or — where crediting is not possible — refund the amount to the UPI account it was paid from.',
          ],
        },
        {
          heading: '7. How to request a refund',
          paragraphs: ['To request a refund, email us and include:'],
          bullets: [
            'the email address registered to your Mingloo account;',
            'the payment or transaction reference ID, the amount and the date of the charge;',
            'the coin pack or subscription involved and the reason for your request;',
            'any supporting evidence, such as a screenshot of the payment confirmation (screenshots help us locate the transaction but are not accepted as proof of payment on their own).',
          ],
        },
        {
          heading: '8. Refund eligibility and processing',
          paragraphs: [
            'Every request is reviewed individually against our bank statement records and this policy. Approved refunds are returned to the UPI account the original payment was made from.',
            'We do not guarantee automatic refunds or a fixed processing time: the time an approved refund takes to reach your account depends on your bank, and we will keep you updated on the status of your request by email.',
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
