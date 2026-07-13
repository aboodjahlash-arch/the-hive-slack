import { appHomeOpenedCallback } from './app_home_opened.js';
import { appMentionCallback } from './app_mention.js';
import { messageImCallback } from './message_im.js';

/**
 * @param {import("@slack/bolt").App} app
 */
export const register = (app) => {
  app.event('app_mention', appMentionCallback);
  app.event('app_home_opened', appHomeOpenedCallback);
  app.message(messageImCallback);
};
