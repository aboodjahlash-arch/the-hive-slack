import { hiveBuildCallback } from './hive_build.js';

/**
 * @param {import("@slack/bolt").App} app
 */
export const register = (app) => {
  app.command('/hive-build', hiveBuildCallback);
};
