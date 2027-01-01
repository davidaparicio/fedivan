import { listAccounts } from '#lib/server/accounts.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => ({ accounts: await listAccounts() });
