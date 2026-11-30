import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import type { Env } from '../../config/env';
import type { EmailSender, Logger } from '../../core/ports';
import { renderEmail } from './templates';

type RenderedEmail = Awaited<ReturnType<typeof renderEmail>> & { to: string };
type Transport = (email: RenderedEmail) => Promise<void>;

function consoleTransport(logger: Logger): Transport {
  return async ({ to, subject, text }) =>
    logger.info('Email (console provider)', { to, subject, text });
}

/** Resend over its REST API with native fetch: no SDK needed. */
function resendTransport(apiKey: string, from: string): Transport {
  return async ({ to, subject, html, text }) => {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to, subject, html, text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok)
      throw new Error(`Resend responded ${response.status}: ${await response.text()}`);
  };
}

function sesTransport(region: string, from: string): Transport {
  const client = new SESv2Client({ region });
  return async ({ to, subject, html, text }) => {
    await client.send(
      new SendEmailCommand({
        FromEmailAddress: from,
        Destination: { ToAddresses: [to] },
        Content: {
          Simple: {
            Subject: { Data: subject },
            Body: { Html: { Data: html }, Text: { Data: text } },
          },
        },
      }),
    );
  };
}

/** Picks the provider from EMAIL_PROVIDER. Templates are rendered the same way for all of them. */
export function createEmailSender(env: Env, logger: Logger): EmailSender {
  const transport: Transport =
    env.EMAIL_PROVIDER === 'resend'
      ? resendTransport(env.RESEND_API_KEY ?? '', env.EMAIL_FROM)
      : env.EMAIL_PROVIDER === 'ses'
        ? sesTransport(env.AWS_REGION ?? '', env.EMAIL_FROM)
        : consoleTransport(logger);

  return {
    async send(message) {
      const rendered = await renderEmail(message);
      await transport({ ...rendered, to: message.to });
    },
  };
}
