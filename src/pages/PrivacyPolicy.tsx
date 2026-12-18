import LegalLayout from '../components/legal/LegalLayout';

/**
 * DRAFT privacy policy — tailored to the real platform stack but NOT yet
 * legally reviewed. Every [NATHAN: ...] marker is a decision/fact to confirm
 * before launch. Do not treat as final legal advice.
 */
export default function PrivacyPolicy() {
  return (
    <LegalLayout title="Privacy Policy" lastUpdated="12 November 2026">
      <p>
        This Privacy Policy explains how Talbiyah.ai (&ldquo;Talbiyah&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) collects and uses
        personal data when you use our website and services. We are the data controller for this personal data.
        {' '}{/* NATHAN: confirm legal entity name, company number, registered address, and ICO registration number for the controller statement below. */}
      </p>
      <p>
        <strong>Controller:</strong> [NATHAN: legal entity name] — [NATHAN: registered address], United Kingdom.
        {' '}ICO registration: [NATHAN: ICO number]. Data protection contact:{' '}
        <a href="mailto:contact@talbiyah.ai">contact@talbiyah.ai</a>.
      </p>

      <h2>1. The data we collect</h2>
      <ul>
        <li><strong>Account data:</strong> name, email address, password (hashed), role (student, parent, teacher, admin), and profile details you provide.</li>
        <li><strong>Children&rsquo;s data:</strong> where a parent or guardian adds a child (&ldquo;learner&rdquo;) or a child attends our madrasa track, we process the child&rsquo;s name, age/year group and learning progress. See section 6.</li>
        <li><strong>Lesson &amp; session data:</strong> bookings, attendance, and <strong>audio/video recordings</strong> of live lessons and course sessions (via our video provider), together with <strong>AI-generated transcripts and study notes</strong> derived from those recordings.</li>
        <li><strong>Payment data:</strong> processed by Stripe. We receive confirmation of payment, the last four digits and card type, and billing metadata — we do <strong>not</strong> store full card numbers.</li>
        <li><strong>Progress data:</strong> Qur&rsquo;an and Arabic tracking, homework, quiz results, and insights.</li>
        <li><strong>Technical data:</strong> device/browser information, and essential cookies/local storage needed to keep you signed in.</li>
      </ul>

      <h2>2. How we use your data &amp; our lawful bases</h2>
      <ul>
        <li><strong>To provide the service</strong> (accounts, bookings, lessons, recordings, notes, progress) — <em>performance of a contract</em>.</li>
        <li><strong>To take payment and pay teachers</strong> — <em>performance of a contract</em> / <em>legal obligation</em> (tax records).</li>
        <li><strong>To generate transcripts and study notes</strong> from lesson recordings using AI — <em>performance of a contract</em>; for children, with parental consent (section 6).</li>
        <li><strong>To send service emails</strong> (booking confirmations, reminders, &ldquo;study notes ready&rdquo;, safeguarding/account notices) — <em>performance of a contract</em> / <em>legitimate interests</em>. Non-essential updates are sent only with consent and include an unsubscribe link.</li>
        <li><strong>To keep the platform safe</strong> (safeguarding, fraud/abuse prevention, monitored messaging) — <em>legitimate interests</em> / <em>legal obligation</em>.</li>
        <li><strong>Religious-belief information</strong> (for example, a record that you took your shahada). This is special-category data under UK GDPR Article 9. We process it only on your <em>explicit consent</em>, recorded at the time, and only staff with an administrator role can see it — never teachers, parents, or other students. You can withdraw consent and have the record erased at any time (sections 7 &amp; 8).</li>
      </ul>

      <h2>3. Recordings, transcripts &amp; AI-generated notes</h2>
      <p>
        Live lessons and course sessions are recorded to produce study notes and allow review. Recordings are processed
        by our video provider and transcribed by a speech-to-text provider; study notes are generated using an AI model.
        Recording links expire automatically [NATHAN: confirm — code sets a 7-day presigned-URL expiry] and recordings are
        retained for [NATHAN: confirm recording retention period]. You can request deletion (section 7). If you do not wish
        to be recorded, [NATHAN: state the option — e.g. notify your teacher / attend audio-only], noting that study notes
        depend on the recording.
      </p>

      <h2>4. Who we share data with (sub-processors)</h2>
      <p>We use trusted providers who process data on our behalf. These currently include:</p>
      <ul>
        <li><strong>Supabase</strong> — database, authentication and file storage. [NATHAN: confirm hosting region.]</li>
        <li><strong>Stripe</strong> — payment processing and teacher payouts.</li>
        <li><strong>100ms</strong> — live video and recording.</li>
        <li><strong>ElevenLabs</strong> — speech-to-text transcription.</li>
        <li><strong>Anthropic (Claude)</strong> — AI generation of study notes/insights.</li>
        <li><strong>Resend</strong> — transactional email delivery.</li>
        <li><strong>Netlify</strong> — website hosting.</li>
        <li>[NATHAN: confirm whether Google (OAuth sign-in), Wise/TapTap Send (teacher payouts) or any other provider should be listed.]</li>
      </ul>
      <p>We do not sell your personal data.</p>

      <h2>5. International transfers</h2>
      <p>
        Some providers are based outside the UK (including the United States). Where personal data is transferred
        internationally, we rely on appropriate safeguards such as the UK International Data Transfer Agreement or
        Addendum to EU Standard Contractual Clauses. [NATHAN: confirm the specific transfer mechanism per provider.]
      </p>

      <h2>6. Children&rsquo;s data</h2>
      <p>
        We provide services to children through parent/guardian-managed accounts and our madrasa track. Where a user is
        under [NATHAN: confirm age threshold — UK age of consent for online services is 13], a parent or guardian must
        create and manage the account and provide consent, including consent to lesson recordings and AI-generated notes.
        Parents can access, correct and request deletion of their child&rsquo;s data. We apply additional safeguards to
        children&rsquo;s data — see our <a href="/safeguarding">Safeguarding</a> policy.
      </p>

      <h2>7. Your rights</h2>
      <p>Under UK GDPR you have the right to access, correct, delete, restrict or object to processing of your personal data, and to data portability. To exercise these rights, contact <a href="mailto:contact@talbiyah.ai">contact@talbiyah.ai</a>. You can also complain to the Information Commissioner&rsquo;s Office (ICO) at <a href="https://ico.org.uk" target="_blank" rel="noopener noreferrer">ico.org.uk</a>.</p>

      <h2>8. Data retention</h2>
      <p>We keep personal data only as long as needed for the purposes above or as required by law (for example, payment records for tax purposes). [NATHAN: confirm retention periods for account data, recordings, transcripts/notes, and payment records.]</p>
      <p><strong>Shahada / revert records.</strong> If you ask us to, we remove your shahada record completely on request &mdash; it is fully erased and no entry remains on our systems. Any certificate already issued to you is yours to keep; it lives outside the platform and is not affected by erasure.</p>

      <h2>9. Security</h2>
      <p>We use access controls, database row-level security, encryption in transit and reputable infrastructure providers to protect your data. No system is completely secure, but we take reasonable measures to reduce risk.</p>

      <h2>10. Cookies</h2>
      <p>We use essential cookies and local storage to keep you signed in and remember preferences. [NATHAN: confirm whether any analytics/non-essential cookies are in use so this section and the cookie banner match.]</p>

      <h2>11. Changes &amp; contact</h2>
      <p>We may update this policy and will revise the date above. Questions: <a href="mailto:contact@talbiyah.ai">contact@talbiyah.ai</a>.</p>
    </LegalLayout>
  );
}
