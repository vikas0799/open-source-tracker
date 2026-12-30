import type { Metadata } from 'next';
import { App } from '@/components/App';
import { pageAt, PAGES, titleOf } from '@/views/pages';

type Props = { params: Promise<{ page?: string[] }> };

/** One address per page. Any other address is not found. */
export const dynamicParams = false;
export const generateStaticParams = () => PAGES.map(({ id }) => ({ page: id === 'home' ? [] : [id] }));

const requested = async ({ params }: Props) => pageAt(`/${(await params).page?.[0] ?? ''}`);

export async function generateMetadata(props: Props): Promise<Metadata> {
  return { title: titleOf(await requested(props)) };
}

export default async function Page(props: Props) {
  return <App firstPage={await requested(props)} />;
}
