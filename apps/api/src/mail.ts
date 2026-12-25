import { createTransport } from "nodemailer";
import type { Config } from "./config.ts";

// The organisation's mail server, over SMTP (docs/email.md). It's the only thing that sends email.

export interface Letter {
  /** The person it's about, whatever address it goes to. */
  to: { name: string; email: string };
  subject: string;
  text: string;
}

export interface Mail {
  /** Every email goes to this address instead of the person's own. */
  onlyTo: string | null;
  send: (letter: Letter) => Promise<void>;
}

/** Why nothing leaves this server: it's a demo, or it has no mail server. */
export type Unsent = "demo" | "no-server";
export type MailSettings = Pick<
  Config,
  | "LOCAL_SIGN_IN"
  | "MAIL_HOST"
  | "MAIL_PORT"
  | "MAIL_USER"
  | "MAIL_PASSWORD"
  | "MAIL_FROM"
  | "MAIL_ONLY_TO"
>;

/**
 * A demo's people are made up, so nothing is ever sent to their addresses. It only sends with
 * MAIL_ONLY_TO set, and then only there.
 */
export function unsent(config: MailSettings): Unsent | null {
  if (!config.MAIL_HOST) return config.LOCAL_SIGN_IN ? "demo" : "no-server";
  return config.LOCAL_SIGN_IN && !config.MAIL_ONLY_TO ? "demo" : null;
}

/** Whether a mail server is this machine, where there's no network to protect the email on. */
const isHere = (host: string) => ["localhost", "127.0.0.1", "::1"].includes(host);

const SECONDS = 1000;
export function mailFrom(config: MailSettings): Mail | Unsent {
  const stop = unsent(config);
  if (stop) return stop;
  const { MAIL_HOST: host = "", MAIL_PORT: port, MAIL_USER: user, MAIL_PASSWORD: pass } = config;
  const transport = createTransport({
    host,
    port,
    // 465 starts with TLS. Any other port has to switch to it before anything is sent.
    secure: port === 465,
    requireTLS: !isHere(host),
    ...(user && pass ? { auth: { user, pass } } : {}),
    connectionTimeout: 10 * SECONDS,
    greetingTimeout: 10 * SECONDS,
    socketTimeout: 20 * SECONDS,
    // Only words made here are sent, so an email can't pull in a file or an address.
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  const onlyTo = config.MAIL_ONLY_TO ?? null;
  return {
    onlyTo,
    async send({ to, subject, text }) {
      await transport.sendMail({
        from: { name: "arch-desk", address: config.MAIL_FROM ?? "" },
        to: onlyTo ?? { name: to.name, address: to.email },
        subject,
        text: onlyTo ? `This was for ${to.name}.\n\n${text}` : text,
        // Keeps out-of-office replies away.
        headers: { "Auto-Submitted": "auto-generated" },
      });
    },
  };
}
