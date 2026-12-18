import LegalLayout from '../components/legal/LegalLayout';

/**
 * DRAFT refund policy — NOT legally reviewed. Must be reconciled with the
 * "full refund if not happy with your first lesson" claim shown on /features.
 * [NATHAN: ...] markers flag decisions to confirm.
 */
export default function RefundPolicy() {
  return (
    <LegalLayout title="Refund Policy" lastUpdated="12 November 2026">
      <p>
        This policy explains when you can get a refund for lessons, credits and courses bought on Talbiyah.ai. It sits
        alongside your legal rights as a UK consumer, which it does not take away.
      </p>

      <h2>1. Your statutory rights (UK)</h2>
      <p>
        As a consumer you normally have a 14-day &ldquo;cooling-off&rdquo; period to cancel a purchase of digital
        services. Because lessons are a service that may begin during that period, [NATHAN: confirm how you handle this —
        e.g. the cooling-off right ends once a lesson has been delivered with the customer&rsquo;s agreement; unused
        credits remain refundable within 14 days]. These statutory rights are not affected by the goodwill terms below.
      </p>

      <h2>2. First-lesson satisfaction guarantee</h2>
      <p>
        If you are not happy with your first paid one-to-one lesson, we will offer a full refund or a free replacement
        lesson. [NATHAN: confirm the exact terms of this guarantee — the /features page currently promises &ldquo;full
        refund if not happy with your first lesson&rdquo;, so the wording here must match. Confirm the window to claim.]
      </p>

      <h2>3. Unused credits</h2>
      <p>Unused lesson credits can be refunded [NATHAN: confirm — within what period, and whether any processing fee applies]. Credits already used to take a completed lesson are non-refundable.</p>

      <h2>4. Cancellations &amp; no-shows</h2>
      <ul>
        <li><strong>If you cancel</strong> a booked lesson with at least [NATHAN: confirm notice period, e.g. 24 hours] notice, the credit is returned to your account.</li>
        <li><strong>Late cancellations/no-shows</strong> may be charged. [NATHAN: confirm the no-show policy for students and teachers.]</li>
        <li><strong>If a teacher cancels</strong> or does not attend, you receive a full credit back or a refund.</li>
      </ul>

      <h2>5. Courses &amp; free sessions</h2>
      <p>Free sessions involve no payment and so no refund. For paid courses, [NATHAN: confirm refund terms — e.g. pro-rata for sessions not yet delivered].</p>

      <h2>6. How to request a refund</h2>
      <p>
        Email <a href="mailto:contact@talbiyah.ai">contact@talbiyah.ai</a> with your account email and the lesson/booking
        details. We aim to respond within [NATHAN: confirm response time] and to process approved refunds within
        [NATHAN: confirm timescale]. Refunds are returned to your original payment method via Stripe, which may take a
        few business days to appear.
      </p>

      <h2>7. Contact</h2>
      <p>Questions about refunds: <a href="mailto:contact@talbiyah.ai">contact@talbiyah.ai</a>.</p>
    </LegalLayout>
  );
}
