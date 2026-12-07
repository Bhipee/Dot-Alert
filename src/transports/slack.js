const labels = { chat: '💬 聊天', important: '🚨 重要提醒', info: 'ℹ️ 信息' };

export function createSlackTransport({ webhookUrl, dotUserId }, fetchImpl = fetch) {
  if (!/^https:\/\/hooks\.slack\.com\/services\/[\w-]+\/[\w-]+\/[\w-]+$/.test(webhookUrl ?? '')) {
    throw new Error('Set SLACK_WEBHOOK_URL to a Slack incoming webhook URL');
  }
  if (!/^[UW][A-Z0-9]+$/.test(dotUserId ?? '')) {
    throw new Error('Set SLACK_DOT_USER_ID to Dot’s Slack member ID');
  }
  return {
    name: 'slack',
    async send({ type, message }) {
      const safeMessage = message.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
      const response = await fetchImpl(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ text: `<@${dotUserId}> ${labels[type]}\n${safeMessage}`, unfurl_links: false, unfurl_media: false })
      });
      if (!response.ok || (await response.text()).trim() !== 'ok') {
        throw new Error('Slack did not acknowledge the notification');
      }
    }
  };
}
