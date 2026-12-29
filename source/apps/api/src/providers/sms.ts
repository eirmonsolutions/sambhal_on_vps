import { config } from '../config.js';
import { logger } from '../logger.js';

export interface SmsProvider {
  send(to: string, message: string): Promise<void>;
}

/** Dev and test: the code goes to the log, never to a gateway. */
class ConsoleSms implements SmsProvider {
  async send(to: string, message: string): Promise<void> {
    logger.info({ to: to.slice(0, 4) + '…' + to.slice(-3) }, `[sms] ${message}`);
  }
}

/**
 * No text messages yet: the office reads sign-in codes out from the admin panel.
 * Anything else that would have been a text is recorded as not sent, without its words.
 */
class OfficeOnly implements SmsProvider {
  async send(to: string): Promise<void> {
    logger.warn({ to: to.slice(0, 4) + '…' + to.slice(-3) }, '[sms] not sent: no SMS provider is connected');
  }
}

/** Placeholder for MSG91 — fill in when the account exists. */
class Msg91Sms implements SmsProvider {
  async send(to: string, message: string): Promise<void> {
    if (!config.MSG91_AUTH_KEY) throw new Error('MSG91_AUTH_KEY is not set');
    const res = await fetch('https://control.msg91.com/api/v5/flow/', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authkey: config.MSG91_AUTH_KEY },
      body: JSON.stringify({
        template_id: config.MSG91_TEMPLATE_ID,
        recipients: [{ mobiles: to.replace('+', ''), message }],
      }),
    });
    if (!res.ok) throw new Error(`MSG91 responded ${res.status}`);
  }
}

export const sms: SmsProvider = config.SMS_PROVIDER === 'msg91' ? new Msg91Sms()
  : config.SMS_PROVIDER === 'office' ? new OfficeOnly() : new ConsoleSms();
