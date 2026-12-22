import { gate } from '../../portal/lib/gate';
import type { Ctx } from '../../portal/lib/types';

export const onRequest = (ctx: Ctx) => gate(ctx);
