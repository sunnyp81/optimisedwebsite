import { googlePage } from '../../../portal/lib/google-page';
import type { Ctx } from '../../../portal/lib/types';

export const onRequestGet = ({ request, env }: Ctx) => googlePage(env, env.PORTAL_DB!, request.url, new URL(request.url).searchParams.get('n') || '');
