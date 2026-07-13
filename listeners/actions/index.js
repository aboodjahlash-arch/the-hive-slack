import { swarmActionCallback } from './swarm_actions.js';

/**
 * @param {import("@slack/bolt").App} app
 */
export const register = (app) => {
  app.action(/^hive_/, swarmActionCallback);
};
