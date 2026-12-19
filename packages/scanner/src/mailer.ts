/**
 * Sends sign-in links. Uses Resend's HTTP API when RESEND_API_KEY is set;
 * otherwise prints the link to the server log (local development only).
 */
export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: { filename: string; content: Buffer }[];
}

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

export function createMailer(log: (msg: string) => void): Mailer {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM ?? "NudgeAudit <hello@nudgeaudit.in>";
  if (!key) {
    return {
      async send(m) {
        log(`[mail not configured] to=${m.to} subject="${m.subject}"${m.attachments?.length ? ` attachments=${m.attachments.map((a) => a.filename).join(",")}` : ""}\n${m.text}`);
      },
    };
  }
  return {
    async send(m) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({
          from,
          to: [m.to],
          subject: m.subject,
          text: m.text,
          html: m.html,
          ...(m.attachments?.length ? { attachments: m.attachments.map((a) => ({ filename: a.filename, content: a.content.toString("base64") })) } : {}),
        }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`mail send failed: ${res.status} ${await res.text()}`);
    },
  };
}
