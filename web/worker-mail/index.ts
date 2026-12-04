// Scheduled Worker for the parcel mails (Cloudflare Pages has no cron). Logic: src/mail/schedule.ts. It has no public route.
import { runScheduled } from "../src/mail/schedule";
import type { MailEnv } from "../src/mail/sender";

export default {
  async scheduled(_event: unknown, env: MailEnv): Promise<void> {
    console.log(JSON.stringify(await runScheduled(env))); // counts only, no address and no coordinates
  },
};
