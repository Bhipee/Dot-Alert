import { createAlertServer } from './server.js';
import { createSlackTransport } from './transports/slack.js';

const { HOST = '127.0.0.1', PORT = '8787', DOT_ALERT_TOKEN, SLACK_WEBHOOK_URL, SLACK_DOT_USER_ID } = process.env;
const port = Number(PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be 1–65535');
const transport = createSlackTransport({ webhookUrl: SLACK_WEBHOOK_URL, dotUserId: SLACK_DOT_USER_ID });
const server = createAlertServer({ token: DOT_ALERT_TOKEN, transport });
server.listen(port, HOST, () => console.log(`Dot Alert listening on ${HOST}:${port} (${transport.name})`));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
