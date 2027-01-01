import { readConfig } from '../../../server/config.js';

export type { Config } from '../../../server/config.js';
export { readConfig };

let config: ReturnType<typeof readConfig> | undefined;

/** The settings of this process, read once. */
export function getConfig() {
  return (config ??= readConfig(process.env));
}
