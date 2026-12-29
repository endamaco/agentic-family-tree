/* What deploy/update.sh wrote about its last run. */
import fs from 'node:fs';

export function lastUpdates(statusFile) {
  try {
    return Object.entries(JSON.parse(fs.readFileSync(statusFile, 'utf8'))).map(([app, u]) => ({ app, ...u }));
  } catch { return []; }
}

/** How many apps are still on the version before, because the new one did not start. */
export const failedUpdates = (statusFile) => lastUpdates(statusFile).filter((u) => u.ok === false).length;
