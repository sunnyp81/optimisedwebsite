import { GoogleError, startUrl } from '../../../portal/lib/google';
import { redirect } from '../../../portal/lib/http';
import type { Ctx } from '../../../portal/lib/types';

export const onRequestGet = async ({ request, env, data }: Ctx) => {
  try {
    return redirect(await startUrl(env, env.PORTAL_DB!, request.url, data.session!.tokenHash), 302);
  } catch (e) {
    if (e instanceof GoogleError) return redirect('/portal/google', 302);
    throw e;
  }
};
