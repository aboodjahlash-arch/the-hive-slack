export const hiveBuildCallback = async ({ ack, body, client, logger }) => {
  await ack();
  try {
    await client.views.open({
      trigger_id: body.trigger_id,
      view: {
        type: 'modal',
        callback_id: 'hive_build_modal',
        title: { type: 'plain_text', text: 'The Hive Builder' },
        submit: { type: 'plain_text', text: 'Build' },
        close: { type: 'plain_text', text: 'Cancel' },
        blocks: [
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: 'Describe the software feature you want the swarm to build.',
            },
          },
          {
            type: 'input',
            block_id: 'request_block',
            element: {
              type: 'plain_text_input',
              action_id: 'request_input',
              multiline: true,
              placeholder: {
                type: 'plain_text',
                text: 'e.g. Add an Express endpoint that returns the current time as ISO 8601',
              },
            },
            label: { type: 'plain_text', text: 'Build request' },
          },
        ],
      },
    });
  } catch (err) {
    logger.error('Failed to open /hive-build modal', err);
  }
};
