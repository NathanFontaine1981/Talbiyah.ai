import LegalLayout from '../components/legal/LegalLayout';

/**
 * Contact page. [NATHAN: ...] markers flag business details to confirm
 * (trading address, response times, phone if any).
 */
export default function Contact() {
  return (
    <LegalLayout title="Contact Us" lastUpdated="12 November 2026">
      <p>We&rsquo;d love to hear from you. For most enquiries, email is the quickest way to reach us.</p>

      <h2>General &amp; support</h2>
      <p><a href="mailto:contact@talbiyah.ai">contact@talbiyah.ai</a> — questions about lessons, courses, your account or payments. We aim to reply within [NATHAN: confirm response time, e.g. 2 working days].</p>

      <h2>Refunds &amp; billing</h2>
      <p>See our <a href="/refunds">Refund Policy</a>, then email <a href="mailto:contact@talbiyah.ai">contact@talbiyah.ai</a> with your account email and booking details.</p>

      <h2>Privacy &amp; data requests</h2>
      <p>To access, correct or delete your data, email <a href="mailto:contact@talbiyah.ai">contact@talbiyah.ai</a>. See our <a href="/privacy">Privacy Policy</a> for your rights.</p>

      <h2>Safeguarding</h2>
      <p>For safeguarding concerns, see our <a href="/safeguarding">Safeguarding Policy</a>. In an emergency call 999.</p>

      <h2>Business details</h2>
      <p>
        [NATHAN: legal entity name], [NATHAN: registered/trading address], United Kingdom.
        {' '}Company number: [NATHAN: if registered]. {/* Add a phone number here only if you want one public. */}
      </p>
    </LegalLayout>
  );
}
