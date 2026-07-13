import { Assistant } from '@slack/bolt';

/**
 * Minimal Assistant handler. The primary interaction surface for The Hive is
 * @mentions and /hive-build, but this handler keeps the Slack Agent panel usable.
 */
export const register = (app) => {
  const assistant = new Assistant({
    threadStarted: async ({ say, setSuggestedPrompts }) => {
      await say('Hi! I am The Hive. Use /hive-build or mention me in a channel to start a feature build.');
      await setSuggestedPrompts({
        title: 'Try these prompts:',
        prompts: [
          { title: 'Build a feature', message: 'Build a small Express endpoint that returns the current time.' },
          { title: 'Show swarm status', message: 'Show me the live swarm status.' },
        ],
      });
    },
    threadContextChanged: async ({ saveThreadContext }) => {
      await saveThreadContext();
    },
    userMessage: async ({ say }) => {
      await say('Please use /hive-build or @TheHive in a channel to start a build. DMs work too!');
    },
  });

  app.assistant(assistant);
};
