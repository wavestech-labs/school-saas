import type { Metadata } from 'next';
import './globals.css';
import { Providers } from './providers';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://wavesedu.vercel.app';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'WavesEdu | Modern School Management ERP by Waves Technology',
    template: '%s | WavesEdu',
  },
  description:
    'WavesEdu by Waves Technology brings admissions, daily attendance, exam grading, fee billing, and parent communication into one secure, role-based school management workspace.',
  applicationName: 'WavesEdu',
  keywords: [
    'WavesEdu',
    'Waves Technology',
    'school management software',
    'school ERP',
    'student information system',
    'attendance management',
    'fee management system',
    'CBSE report card software',
    'school SaaS India',
  ],
  authors: [{ name: 'Waves Technology' }],
  creator: 'Waves Technology',
  publisher: 'Waves Technology',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    url: SITE_URL,
    siteName: 'WavesEdu',
    title: 'WavesEdu — Where learning meets possibility.',
    description:
      'Modern school management ERP for admissions, attendance, exams, fees, notices, and parent/teacher portals. Powered by Waves Technology.',
    images: [
      {
        url: '/wavesedu-hero-school.jpg',
        width: 1344,
        height: 756,
        alt: 'WavesEdu — Modern School Management ERP',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'WavesEdu — Where learning meets possibility.',
    description:
      'Modern school management ERP by Waves Technology. Admissions, attendance, exams, fees, and parent portals in one secure workspace.',
    images: ['/wavesedu-hero-school.jpg'],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-snippet': -1,
      'max-image-preview': 'large',
      'max-video-preview': -1,
    },
  },
  manifest: '/manifest.json',
  icons: { icon: '/wavesedu-logo.png', apple: '/wavesedu-logo.png' },
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'WavesEdu',
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Web',
  url: SITE_URL,
  description:
    'School management ERP platform for admissions, attendance, exam marks, fee collection, and parent/teacher communication.',
  publisher: {
    '@type': 'Organization',
    name: 'Waves Technology',
    url: SITE_URL,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                if (localStorage.getItem('school_saas_theme') === 'dark') {
                  document.documentElement.classList.add('dark');
                } else {
                  document.documentElement.classList.remove('dark');
                }
              } catch (_) {}
            `,
          }}
        />
      </head>
      <body className="font-sans antialiased bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 min-h-screen">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
