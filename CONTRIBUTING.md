# 参与贡献

## 结构

| 位置 | 角色 |
|---|---|
| `index.js` | 宿主半：`/dsh-msg-edit` 路由，读写 `session.v4.jsonl.zstd` |
| `client.js` | 客户端半：往 Web 界面注入「撤回 / 编辑 / 编辑思考」按钮 |
| `bin/dsh-msg-edit.mjs` | 命令行，能力与宿主接口一致 |
| `cordis.patch.yml` | bundle 补丁，把插件 insert 进 profile |

宿主半与命令行**共用同一套规则**：按文本定位消息、截断前校验 `seq` 连续、写临时文件再原子替换。改一处就要同时看另一处，别让两边行为分叉。

## 自检

1. `node --check index.js && node --check client.js && node --check bin/dsh-msg-edit.mjs`
2. `node bin/dsh-msg-edit.mjs list` —— 能列出会话才算环境对
3. 真改之前先跑 `--dry`：`rewind --session <id> --at-seq N --dry`，确认报告里的 before/after 合理
4. 界面侧改动要在 DSH Web 里看按钮是否出现、点击是否有反馈

## 不要提交

- 会话日志、`.msg-edit-bak`、`.msg-edit-tmp`（已在 `.gitignore`）
- 真实会话 ID 与对话内容、任何密钥
- `node_modules/`

## 提 PR

- 一个 PR 只改一件事；说清改了哪一段、为什么
- 描述里写验证方式（跑过哪条命令、看到什么输出）
- 发现别的问题只写进说明，不顺手改
