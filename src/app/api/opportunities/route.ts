import { route } from '@/server/http';
import { opportunities } from '@/server/opportunities';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export const GET = route(opportunities, 'everyone');
