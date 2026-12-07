import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createAlertServer } from '../src/server.js';
import { createSlackTransport } from '../src/transports/slack.js';

const token = 'a'.repeat(40);
const config = { webhookUrl: 'https://hooks.slack.com/services/Ttest/Btest/secret', dotUserId: 'U123' };

async function startRelay(context, fetchImpl) {
  const transport = createSlackTransport(config, fetchImpl);
  const server = createAlertServer({ token, transport });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}`;
  const post = (body, headers) => fetch(url + '/v1/notifications', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...headers },
    body
  });
  return { post, url };
}

test('each type reaches only the configured Slack destination with a Dot mention', async context => {
  const sent = [];
  const { post, url } = await startRelay(context, async (destination, options) => {
    sent.push({ destination, ...JSON.parse(options.body) });
    return new Response('ok');
  });
  assert.equal((await fetch(url + '/healthz')).status, 200);
  for (const [type, label] of Object.entries({ chat: '💬 聊天', important: '🚨 重要提醒', info: 'ℹ️ 信息' })) {
    const result = await post(JSON.stringify({ type, message: '<!channel> & <@U456>' }));
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), { status: 'forwarded', transport: 'slack' });
    assert.deepEqual(sent.pop(), {
      destination: config.webhookUrl, text: `<@U123> ${label}\n&lt;!channel&gt; &amp; &lt;@U456&gt;`,
      unfurl_links: false, unfurl_media: false
    });
  }
});

test('invalid requests never leave the server', async context => {
  let calls = 0;
  const { post } = await startRelay(context, () => { calls++; });
  for (const [body, headers, status] of [
    ['{}', { authorization: '' }, 401],
    ['{}', { 'content-type': 'text/plain' }, 415],
    ['{', {}, 400],
    ['{"type":"other","message":"test"}', {}, 400],
    ['{"type":"info","message":" "}', {}, 400],
    ['{"type":"info","message":"test","channel":"elsewhere"}', {}, 400],
    ['x'.repeat(33000), {}, 413]
  ]) assert.equal((await post(body, headers)).status, status);
  assert.equal(calls, 0);
});

test('does not report success on a rejection, unexpected reply, or network error', async context => {
  const responses = [() => new Response('error', { status: 429 }), () => new Response('unexpected'),
    () => { throw new Error(config.webhookUrl); }];
  const { post } = await startRelay(context, () => responses.shift()());
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await post('{"type":"chat","message":"hello"}');
    assert.equal(result.status, 502);
    assert.deepEqual(await result.json(), { error: 'Delivery not confirmed', transport: 'slack' });
  }
});
