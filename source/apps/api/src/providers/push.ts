import { config } from '../config.js';
import { logger } from '../logger.js';

export type PushChannel = 'sambhal_emergency' | 'sambhal_care';

export type PushMessage = {
  tokens: string[];
  channel: PushChannel;
  title: string;
  body: string;
  /** Deep link the notification opens, e.g. sambhal://incident/<id>. */
  link?: string;
  data?: Record<string, string>;
};

export interface PushProvider {
  send(msg: PushMessage): Promise<{ sent: number }>;
}

class ConsolePush implements PushProvider {
  async send(msg: PushMessage): Promise<{ sent: number }> {
    logger.info(
      { channel: msg.channel, recipients: msg.tokens.length, link: msg.link },
      `[push] ${msg.title} — ${msg.body}`,
    );
    return { sent: msg.tokens.length };
  }
}

/**
 * FCM v1. The emergency channel is sent at high priority with a distinct sound so
 * it can break through Do Not Disturb where the platform allows it; everything
 * else goes at normal priority.
 */
class FcmPush implements PushProvider {
  async send(msg: PushMessage): Promise<{ sent: number }> {
    if (!config.FCM_SERVICE_ACCOUNT_JSON) throw new Error('FCM_SERVICE_ACCOUNT_JSON is not set');
    throw new Error('FCM transport not wired yet — set PUSH_PROVIDER=console until it is');
  }
}

export const push: PushProvider = config.PUSH_PROVIDER === 'fcm' ? new FcmPush() : new ConsolePush();
