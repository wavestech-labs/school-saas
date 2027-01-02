import { redirect } from 'next/navigation';

export default async function SchoolLoginRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  redirect(`/?schoolSlug=${encodeURIComponent(slug)}`);
}
