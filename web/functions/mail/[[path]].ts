// Cloudflare Pages Function: /mail/subscribe, confirm, unsubscribe, interval and (localhost only) outbox. All logic lives in
// src/mail/handler.ts (tested with vitest there); this file only hands Cloudflare's request and env to it.
// Settings: D1 binding MAIL_DB, secret MAIL_SECRET, MAIL_BASE_URL, MAIL_FROM, MAIL_MODE=brevo with secret BREVO_API_KEY.
// Without them the routes answer "uskoro". Setup and local run: web/worker-mail/README.md.
import { handleMail } from "../../src/mail/handler";
import type { MailEnv } from "../../src/mail/sender";

export const onRequest = (ctx: { request: Request; env: MailEnv }): Promise<Response> => handleMail(ctx.request, ctx.env);
