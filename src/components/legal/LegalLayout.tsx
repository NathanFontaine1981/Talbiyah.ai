import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import TalbiyahLogo from '../TalbiyahLogo';

/**
 * Shared chrome for the public legal pages (/privacy, /terms, /refunds,
 * /safeguarding, /contact). Content is drafted for review — see the
 * [NATHAN: ...] markers inside each page for decisions that need confirming
 * before launch. These drafts are NOT a substitute for professional legal review.
 */
interface LegalLayoutProps {
  title: string;
  lastUpdated: string;
  children: ReactNode;
}

const legalLinks = [
  { to: '/privacy', label: 'Privacy Policy' },
  { to: '/terms', label: 'Terms of Service' },
  { to: '/refunds', label: 'Refund Policy' },
  { to: '/safeguarding', label: 'Safeguarding' },
  { to: '/contact', label: 'Contact' },
];

export default function LegalLayout({ title, lastUpdated, children }: LegalLayoutProps) {
  return (
    <div className="min-h-screen bg-white text-gray-800">
      <header className="border-b border-gray-100">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-5 flex items-center justify-between">
          <TalbiyahLogo size="md" />
          <Link to="/" className="text-sm text-emerald-600 hover:underline">← Back to home</Link>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
        <h1 className="text-3xl sm:text-4xl font-serif text-gray-900 mb-2">{title}</h1>
        <p className="text-sm text-gray-500 mb-10">Last updated: {lastUpdated}</p>
        <div className="legal-prose space-y-5 leading-relaxed text-[15px] text-gray-700
          [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-gray-900 [&_h2]:mt-10 [&_h2]:mb-3
          [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-gray-900 [&_h3]:mt-6 [&_h3]:mb-2
          [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-1
          [&_a]:text-emerald-600 [&_a]:hover:underline
          [&_strong]:text-gray-900">
          {children}
        </div>
      </main>

      <footer className="border-t border-gray-100 mt-12">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
          <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-gray-500">
            {legalLinks.map((l) => (
              <Link key={l.to} to={l.to} className="hover:text-emerald-600">{l.label}</Link>
            ))}
          </nav>
          <p className="text-xs text-gray-400 mt-4">
            Talbiyah.ai — Islamic education platform. {/* NATHAN: confirm registered trading name / legal entity for this line. */}
          </p>
        </div>
      </footer>
    </div>
  );
}
