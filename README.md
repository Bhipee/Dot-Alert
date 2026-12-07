# Dot Alert

让 HPC 作业或个人脚本用一次 HTTP 请求，把通知投到固定的 Slack 频道并 @Dot。无需 OpenAI API key。接口是**单向**的：`chat` 可以携带问题，但 HTTP 响应不包含 Dot 的回复。

## 首次运行

需要 Node.js ≥22.9，无第三方运行依赖，不需要 `npm install`。服务所在节点必须能通过 HTTPS 访问 `hooks.slack.com`；发送通知的作业只需要能访问本服务。

1. 在一个用于发通知的 Slack App 中启用 **Incoming Webhooks → Add New Webhook to Workspace**，选择 Dot 已加入的频道，复制 URL。Webhook 在授权时绑定频道，邀请 Dot 本身不会生成 URL。[Slack 官方步骤](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/)
2. 从 Dot 的 Slack 个人资料复制 **Member ID**（不是显示名或 App ID）。所有类型都用这个 ID [显式提及 Dot](https://docs.slack.dev/messaging/formatting-message-text/#mentioning-users)。
3. 在项目目录执行以下命令，再编辑 `.env`，填入 `SLACK_WEBHOOK_URL`、`SLACK_DOT_USER_ID` 和随机生成的 `DOT_ALERT_TOKEN`（可用 `openssl rand -hex 32`）。Webhook URL 只留在服务端；调用方只需要本服务的 token。

```sh
umask 077
cp .env.example .env
# 填好 .env 后启动
npm start
```

## 从作业发送

在调用方安全地设置 `DOT_ALERT_TOKEN`，与服务端一致。默认地址只对同机进程可见。

```sh
curl --fail-with-body http://127.0.0.1:8787/v1/notifications \
  -H "Authorization: Bearer $DOT_ALERT_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"type":"important","message":"作业 4812 提前退出，请检查训练日志。"}'
```

| type | 适用场景 |
| --- | --- |
| `chat` | 向 Dot 提问，例如「帮我总结这次评测」。 |
| `important` | 需要关注的事件，例如训练中断；突出显示，不会 @ 整个频道。 |
| `info` | 普通进度，例如 checkpoint 已保存。 |

请求仅接受 `type` 和非空字符串 `message`（最多 2500 个 UTF-16 单元，JSON 请求体最多 32 KiB）。成功响应为 `200 {"status":"forwarded","transport":"slack"}`，只表示 Slack Webhook 已确认，**不表示 Dot 已处理或回复**。上线时先发一条带唯一标记的聊天，在目标频道确认发送者、@Dot 是否可点击，以及 Dot 是否响应应用发送的消息；若仅最后一步失败，可手动 @Dot 对照，检查 Dot 的触发规则。

`401` 为 token 不匹配；`400/413/415` 为输入错误；`502` 为未得到投递确认（含 Slack 拒绝、限流或 8 秒超时）。不排队、不自动重试；超时后重发可能重复。调用方可用 `GET /healthz` 检查进程是否在线，它不测试 Slack。

## 长期部署

- **个人服务器**：项目放在 `~/Dot-Alert`，配置好 `.env` 后，将 `deploy/dot-alert.service` 复制到 `~/.config/systemd/user/`（必要时创建目录），运行 `systemctl --user daemon-reload && systemctl --user enable --now dot-alert`。用 `journalctl --user -u dot-alert` 检查启动日志。若 Node 由 nvm 安装，修改单元的 `ExecStart` 为 Node 绝对路径；需要退出登录后常驻时确认管理员允许 user lingering。
- **HPC**：选择允许常驻服务且能出网的节点，不要默认在登录节点起后台服务。若通过调度器运行，将 `cd /项目路径 && npm start` 作为前台任务；节点和端口的可达性及作业时限取决于集群策略。计算节点禁止出网时，可把中继部署在个人服务器或指定网关。
- **跨主机访问**：默认 `HOST=127.0.0.1`、`PORT=8787`。推荐保持回环监听并使用 SSH 隧道（调用方运行 `ssh -N -L 8787:127.0.0.1:8787 user@relay-host`），或在反向代理上终止 TLS 并限流。也可在受控内网绑定指定网卡并用防火墙限制来源；不要把明文 HTTP 和 Bearer token 直接暴露到公网。

## 修改与验证

- `src/notification.js` 定义通知协议与校验；新增类型时在这里登记并更新各适配器的展示规则。
- `src/server.js` 负责 HTTP、鉴权和回执。它只依赖适配器契约 `{ name, async send({ type, message }) }`；投递确认后 resolve，失败时 throw。
- `src/transports/slack.js` 封装 Slack 凭据、提及和投递。要改走其他渠道，在同目录实现该契约，再到 `src/main.js` 替换注入的适配器，调用方不用改。
- `npm test` 通过本地 HTTP 端口测试请求链路，替换 Slack 网络调用，不需要凭据，也不会向真实频道发送消息。
