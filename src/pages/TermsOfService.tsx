import LegalLayout from '../components/legal/LegalLayout';

/**
 * DRAFT terms of service — tailored to the platform but NOT legally reviewed.
 * [NATHAN: ...] markers flag decisions to confirm before launch.
 */
export default function TermsOfService() {
  return (
    <LegalLayout title="Terms of Service" lastUpdated="12 November 2026">
      <p>
        These Terms govern your use of Talbiyah.ai. By creating an account or using the service you agree to them.
        Please also read our <a href="/privacy">Privacy Policy</a>, <a href="/refunds">Refund Policy</a> and{' '}
        <a href="/safeguarding">Safeguarding</a> policy.
        {' '}{/* NATHAN: confirm legal entity name for "the provider" references. */}
      </p>

      <h2>1. Who we are</h2>
      <p>The service is provided by [NATHAN: legal entity name], a company registered in [NATHAN: jurisdiction, e.g. England &amp; Wales] ([NATHAN: company number]).</p>

      <h2>2. Eligibility &amp; accounts</h2>
      <ul>
        <li>You must provide accurate account information and keep your login secure.</li>
        <li>Children must use parent/guardian-managed accounts. A parent/guardian accepts these Terms on the child&rsquo;s behalf. [NATHAN: confirm minimum age for self-managed accounts.]</li>
        <li>You are responsible for activity under your account.</li>
      </ul>

      <h2>3. Lessons, courses &amp; credits</h2>
      <ul>
        <li>You can book one-to-one lessons and enrol in courses. Some sessions may be free.</li>
        <li>Lesson credits and bundles are used to book lessons. [NATHAN: confirm whether credits expire and any expiry period.]</li>
        <li>Teachers set their own availability; we do not guarantee a specific teacher&rsquo;s availability.</li>
      </ul>

      <h2>4. Payments</h2>
      <p>Payments are processed securely by Stripe. Prices are shown in GBP (£) and include any applicable taxes unless stated. Teacher payouts are made via Stripe and, where applicable, other payout providers. Refunds are governed by our <a href="/refunds">Refund Policy</a>.</p>

      <h2>5. Recordings &amp; AI-generated notes</h2>
      <p>Lessons and course sessions are recorded and processed to generate transcripts and study notes using AI. By attending, you consent to this processing as described in our <a href="/privacy">Privacy Policy</a>. AI-generated notes are provided to support learning and may contain errors; they are not a substitute for the teacher&rsquo;s guidance or for scholarly rulings.</p>

      <h2>6. The teacher relationship</h2>
      <p>
        Teachers on the platform are [NATHAN: confirm — independent contractors who provide tuition, with Talbiyah acting as
        the platform/intermediary, OR employed by Talbiyah]. This affects who is responsible for the tuition itself, so it
        must be stated accurately. We vet teachers as described in our <a href="/safeguarding">Safeguarding</a> policy.
      </p>

      <h2>7. Acceptable use</h2>
      <ul>
        <li>Be respectful; no harassment, abuse, or unlawful, hateful or harmful content.</li>
        <li>Do not share, download or redistribute lesson recordings, notes or materials outside your personal study without permission.</li>
        <li>Do not attempt to circumvent safeguarding controls (including monitored messaging) or arrange off-platform payments to avoid fees. [NATHAN: confirm off-platform policy.]</li>
      </ul>

      <h2>8. Intellectual property</h2>
      <p>Course materials, curriculum content and the platform are owned by us or our licensors. Your personal study notes and progress remain accessible to you while your account is active.</p>

      <h2>9. Availability &amp; changes</h2>
      <p>We aim to keep the service available but may change, suspend or withdraw features. We may update these Terms and will revise the date above; significant changes will be notified.</p>

      <h2>10. Liability</h2>
      <p>Nothing in these Terms limits liability that cannot be limited by law (including for death or personal injury caused by negligence, or fraud). Otherwise, our liability is limited to the extent permitted by law. [NATHAN: have a solicitor confirm the liability and indemnity wording before launch.]</p>

      <h2>11. Governing law</h2>
      <p>These Terms are governed by the laws of [NATHAN: confirm — e.g. England &amp; Wales], and disputes are subject to the courts of that jurisdiction.</p>

      <h2>12. Contact</h2>
      <p>Questions about these Terms: <a href="mailto:contact@talbiyah.ai">contact@talbiyah.ai</a>.</p>
    </LegalLayout>
  );
}
