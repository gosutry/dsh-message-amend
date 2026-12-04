# dsh-msg-edit

给 DSH 会话界面加两个动作：**撤回**一条用户消息（连同之后的内容），**编辑**一条助手回复的正文或思考，并把改动落进会话日志本身。

当前版本 `0.1.0`，对应本机装的那一份（`link:/root/.dsh/plugin-src/dsh-msg-edit`）。

## 它做了什么

| 位置 | 按钮 | 行为 |
|---|---|---|
| 用户气泡左侧 | 撤回 | 截断到这条用户消息之前：删掉它和它之后的所有事件 |
| 助手回复的动作行 / 节点末尾 | 编辑 | 改写这条回复的 `text` 块 |
| 思考块头部右侧 | 编辑思考 | 改写这条回复的 `reasoning` 块 |

改写的是会话日志 `$DSH_HOME/sessions/<workspace>/<session>/session.v4.jsonl.zstd`，**改完要重启 DSH 才看得到效果**。

## 构成

| 文件 | 作用 |
|---|---|
| `index.js` | 宿主半：注册 `/dsh-msg-edit` 前缀路由，读写会话日志 |
| `client.js` | 客户端半：往 Web 界面注入按钮，点了调用宿主接口 |
| `bin/dsh-msg-edit.mjs` | 命令行：同能力，不依赖界面 |
| `cordis.patch.yml` | bundle 补丁，把插件 insert 进 profile |
| `package.json` | 包信息与 `dsh.bundle` / `dsh.client` 声明 |

## 宿主接口

前缀 `/dsh-msg-edit`，全部返回 JSON。

| 方法 | 路径 | 入参 | 说明 |
|---|---|---|---|
| GET | `/sessions` | — | 列出最近 40 个会话（id、工作区、大小、最后一条用户消息前 40 字） |
| POST | `/rewind` | `text`, `session?`, `nth?`, `dry?` | 按文本找到用户消息并截断；`dry` 只报告 |
| POST | `/edit` | `text`, `session?`, `nth?`, `field`(`content`/`reasoning`), `newText`, `dry?` | 改写该助手消息的正文或思考块 |

成功的写操作返回 `needRestart: true`。找不到消息是 404，找不到块是 409。

## 命令行

```bash
node bin/dsh-msg-edit.mjs list                      # 所有会话概况（只读）
node bin/dsh-msg-edit.mjs msgs --session <id>       # 这条会话里可操作的消息
node bin/dsh-msg-edit.mjs rewind --session <id> --at-seq 12 --dry
node bin/dsh-msg-edit.mjs rewind --session <id> --before-text "某句用户原话"
node bin/dsh-msg-edit.mjs edit --session <id> --seq 34 --field reasoning --text "新内容"
```

没写 `--dry` 才会落盘；`DSH_HOME` 决定去哪找 `sessions/`。

## 安全约定

- **只改会话日志**，不碰别的文件
- 第一次写前留 `session.v4.jsonl.zstd.msg-edit-bak`（已存在就不再覆盖，保留最早那份）
- 写临时文件再 `rename` 原子替换，写一半断掉不会毁档
- 撤回前先检查截断后 `seq` 是否连续，不连续直接放弃写入
- 全程不发起网络请求，不读取密钥

## 安装

```bash
dsh plugin --profile web add /path/to/dsh-msg-edit
```

然后在 profile 的 `bundles` 里会多出 `dsh-msg-edit`，重启 DSH 生效。

## 已知边界

- 只在 DSH Web 界面上生效：客户端靠 `data-message-bubble`、`data-chat-node-key*="assistant-step"`、`data-chat-group-part="reasoning"`、`data-turn-tail` 这些 DOM 标记定位，界面结构变了就找不到
- 按「正文前 200 字」匹配消息，同文重复时用 `nth` 选第几条
- 改写后必须重启 DSH；日志被别处同时写入时不做锁
