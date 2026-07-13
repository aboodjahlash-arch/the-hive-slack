import { hiveBuildModalCallback } from './hive_build_modal.js';

/**
 * @param {import("@slack/bolt").App} app
 */
export const register = (app) => {
  app.view('hive_build_modal', hiveBuildModalCallback);
};
