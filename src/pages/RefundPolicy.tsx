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
              ', including one-time virtual coin packs and weekly or monthly coin plans. Website purchases are paid by manual UPI QR payment. Purchases made inside the Android app distributed on Google Play are processed by Google Play Billing and are also subject to Google Play’s refund and subscription policies.',
            'Nothing in this policy limits any refund or cancellation rights you have under applicable consumer law or the Google Play Terms of Service.',
          ],
        },
        {
          heading: '2. Virtual coin purchases',
          paragraphs: [
            'Coins are digital credits delivered to your wallet after your payment has been verified. Website UPI payments are verified by our team against our bank statement; Google Play purchases are verified server-side with the Google Play Developer API. Once coins have been credited to your account, they are generally non-refundable, and coins that have already been spent (for example on gifts sent in chat) cannot be returned or reversed.',
            'A QR code, a payment screenshot or a submitted UTR is not proof of payment and does not by itself create an entitlement to coins or a refund.',
            'If Google Play issues a refund, chargeback or revocation for a purchase, the corresponding coins credited for that purchase are reversed from your wallet, and your purchase record is marked refunded or revoked. This may result in a negative wallet balance if those coins were already spent.',
            'Refunds for coin purchases are considered in the situations described below, where a payment problem occurred or where applicable law requires a refund.',
          ],
        },
        {
          heading: '3. Subscription purchases and cancellation',
          paragraphs: [
            'Website (UPI) plans: weekly and monthly plans cover a billing period of 7 or 30 days. There are no automatic charges on the website: a new period, and its coins, only start after you pay for that plan again and the payment is verified. You can stop a website plan at any time from your Wallet using the “Cancel subscription” option.',
            'Google Play subscriptions: weekly and monthly plans bought in the Android app are auto-renewing subscriptions managed by Google Play. Google Play charges the renewal at the start of each billing period until you cancel. You can cancel or manage the subscription in the Google Play Store app (Payments & subscriptions → Subscriptions); cancelling stops future renewals and access continues until the end of the current paid period. Deleting the app or your Mingloo account does not cancel a Google Play subscription.',
            'Coins credited for a period you have already paid for are not refunded when you cancel, unless applicable law or Google Play policy requires otherwise. Subscription refunds for Play purchases are handled by Google Play under its policies; where Google Play refunds a renewal, we reverse the corresponding coins.',
          ],
        },
        {
          heading: '4. Duplicate payments',
          paragraphs: [
            'Website UPI payments: if you paid more than once for the same purchase, contact us with both UTR / transaction reference IDs, the amounts and the dates. Once we verify the duplicate payment against our bank statement, we will refund the duplicate amount back to the UPI account it was paid from.',
            'Google Play purchases: Google Play prevents duplicate charges for the same purchase and our server verifies each purchase token once (idempotent credit), so a duplicate credit is not issued for the same purchase. If you believe you were charged twice by Google Play, request a refund through Google Play and contact us with the Google Play order number.',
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
            'for Google Play purchases, open the Wallet and tap “Restore purchases”. This re-syncs your verified Google Play purchases and subscriptions with our server, including renewals;',
            'for website UPI payments, email us with your registered email address, the UTR / transaction reference, the amount, the date and time, and the coin pack or plan name;',
            'we will match the payment against our bank statement and credit the missing coins, or — where crediting is not possible — refund the amount to the UPI account it was paid from. For Google Play purchases we cannot issue a UPI refund; approved refunds are processed by Google Play to your original Play payment method.',
          ],
        },
        {
          heading: '7. How to request a refund',
          paragraphs: ['To request a refund, email us and include:'],
          bullets: [
            'the email address registered to your Mingloo account;',
            'the payment or transaction reference ID (UTR for website UPI, or the Google Play order number such as GPA.xxxx-xxxx-xxxx-xxxxx), the amount and the date of the charge;',
            'the coin pack or subscription involved and the reason for your request;',
            'any supporting evidence, such as a screenshot of the payment confirmation (screenshots help us locate the transaction but are not accepted as proof of payment on their own).',
          ],
        },
        {
          heading: '8. Refund eligibility and processing',
          paragraphs: [
            'Website UPI refunds: every request is reviewed individually against our bank statement records and this policy. Approved refunds are returned to the UPI account the original payment was made from.',
            'Google Play refunds: refund requests for Play purchases are submitted through Google Play (play.google.com/store/account → Order history → Report a problem, or the Play Store app) and are decided under Google Play’s refund policy. If Google Play approves a refund, it returns the amount to your original Play payment method and notifies our server (or our purchase sync picks it up), and we reverse the corresponding coins.',
            'We do not guarantee automatic refunds or a fixed processing time: the time an approved refund takes to reach your account depends on your bank, UPI app or Google Play, and we will keep you updated on the status of your request by email.',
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
