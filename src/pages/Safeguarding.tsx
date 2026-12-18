import LegalLayout from '../components/legal/LegalLayout';

/**
 * DRAFT safeguarding policy — children attend via 1:1 lessons and the madrasa
 * track, so this matters for launch. NOT legally/DSL reviewed. [NATHAN: ...]
 * markers flag facts that must be confirmed (DBS, DSL identity, procedures).
 */
export default function Safeguarding() {
  return (
    <LegalLayout title="Safeguarding Policy" lastUpdated="12 November 2026">
      <p>
        Talbiyah is committed to protecting the welfare of children and vulnerable people who learn with us, whether in
        one-to-one lessons or through our madrasa track. This summary explains the measures we take. [NATHAN: confirm this
        reflects your full safeguarding policy, which should be reviewed by a designated safeguarding lead.]
      </p>

      <h2>1. Our commitment</h2>
      <p>The welfare of the child is paramount. We expect everyone on the platform — teachers, staff and families — to help keep children safe online and offline.</p>

      <h2>2. Teacher vetting</h2>
      <ul>
        <li>Teachers are vetted and approved before they can teach. [NATHAN: confirm whether this includes an enhanced DBS check (or equivalent), reference checks, and identity verification — the marketing says &ldquo;background checked&rdquo;, so state what that actually means.]</li>
        <li>Teachers agree to our teaching and conduct standards before onboarding.</li>
      </ul>

      <h2>3. Monitored, recorded environment</h2>
      <ul>
        <li><strong>No unmonitored private messaging</strong> between adults and children — communications on the platform are monitored.</li>
        <li>Lessons are <strong>recorded</strong>, which supports both learning and safeguarding. Recordings are handled as described in our <a href="/privacy">Privacy Policy</a>.</li>
        <li>Parents/guardians manage children&rsquo;s accounts and can review activity and progress.</li>
      </ul>

      <h2>4. Reporting a concern</h2>
      <p>
        If you have a safeguarding concern, contact our designated safeguarding lead immediately at
        {' '}[NATHAN: confirm DSL name and dedicated contact — a monitored email/phone]. You can also email
        {' '}<a href="mailto:contact@talbiyah.ai">contact@talbiyah.ai</a> marked &ldquo;Safeguarding&rdquo;. In an
        emergency, or if a child is at immediate risk, contact the police on 999. You can also contact the NSPCC Helpline
        on 0808 800 5000.
      </p>

      <h2>5. How we respond</h2>
      <p>We take all concerns seriously and will act promptly, which may include suspending accounts, preserving recordings/evidence, and referring to the relevant authorities (such as local authority children&rsquo;s services or the police). [NATHAN: confirm your escalation and record-keeping procedure.]</p>

      <h2>6. Online safety for families</h2>
      <ul>
        <li>Keep your child&rsquo;s account details private and supervise younger children during lessons.</li>
        <li>Report anything that makes your child uncomfortable.</li>
        <li>Encourage children to speak up if something isn&rsquo;t right.</li>
      </ul>

      <h2>7. Contact</h2>
      <p>Safeguarding questions: [NATHAN: DSL contact] / <a href="mailto:contact@talbiyah.ai">contact@talbiyah.ai</a>.</p>
    </LegalLayout>
  );
}
