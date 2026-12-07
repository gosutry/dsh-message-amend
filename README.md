# dsh-msg-edit

给 DSH 会话界面加「编辑」：用户正文、助手正文、助手思考、工具输出、图片、交付卡片都能就地改写，改动直接落进会话日志本身，而不是只改界面。撤回已移除。

当前版本 `0.1.0`，对应本机装的那一份（`link:/root/.dsh/plugin-src/dsh-msg-edit`）。

## 它做了什么

| 位置 | 按钮 | 行为 |
|---|---|---|
| 用户气泡左侧 | 编辑 | 改写这条用户消息的正文（inbox 里的那份，模型真正读到的内容） |
| 助手回复的动作行 / 节点末尾 | 编辑 | 改写这条回复的 `text` 块 |
| 思考块头部右侧 | 编辑思考 | 改写这条回复的 `reasoning` 块 |
| 工具结果卡片 | 编辑 | 改写工具输出的正文 |
| 对话里的图片 | 换图 / 改名 | 替换图片附件或改显示名 |
| 交付卡片 | 编辑 | 改文件说明或路径 |

点「编辑」后正文**原地变成输入框**，不浮层、不弹窗；保存写入日志，还原退回编辑前的原文。改写的是 `$DSH_HOME/sessions/<workspace>/<session>/session.v4.jsonl.zstd`，**改完要重启 DSH 才看得到效果**。

## 构成

| 文件 | 作用 |
|---|---|
| `index.js` | 宿主半：注册 `/dsh-msg-edit` 前缀路由，读写会话日志与附件 |
| `client.js` | 客户端半：往 Web 界面注入按钮与就地编辑器 |
| `bin/dsh-msg-edit.mjs` | 命令行：同能力，不依赖界面 |
| `cordis.patch.yml` | bundle 补丁，把插件 insert 进 profile |
| `package.json` | 包信息与 `dsh.bundle` / `dsh.client` 声明 |

## 宿主接口

前缀 `/dsh-msg-edit`，全部返回 JSON。写操作前客户端一定先调 `/read` 拿到 `seq` 与原文。

| 方法 | 路径 | 入参 | 说明 |
|---|---|---|---|
| GET | `/sessions` | — | 列出活动会话（id、是否运行中） |
| POST | `/read` | `kind`, `field`, `text`, `session?`, `turn?`, `step?`, `index?`, `msgId?`, `fileIndex?`, `blockIndex?` | 定位事件并交还原文；返回 `seq`、`blockIndex` 与可用的还原点 |
| POST | `/edit` | `kind`, `field`, `seq`, `session`, `blockIndex?`, `newText?`, `image?`, `imageIndex?`, `fileIndex?`, `dry?`, `restore?` | 改写正文/思考/工具输出、换图、改交付说明；`dry` 只报告 |

`kind` 可取 `user`、`assistant`、`tool`、`image`、`deliverable`；助手思考用 `field: 'reasoning'`，其余正文是 `'text'`。成功的写操作返回 `needRestart: true`。找不到内容是 404，找不到块或会话正在运行是 409。

## 命令行

```bash
node bin/dsh-msg-edit.mjs list                      # 所有会话概况（只读）
node bin/dsh-msg-edit.mjs msgs --session <id>       # 这条会话里可操作的消息
node bin/dsh-msg-edit.mjs edit --session <id> --seq 34 --field reasoning --text "新内容"
node bin/dsh-msg-edit.mjs edit --session <id> --seq 34 --text "新正文" --dry
```

没写 `--dry` 才会落盘；`DSH_HOME` 决定去哪找 `sessions/`。

## 安全约定

- **只改会话日志和它自己的附件**，不碰别的文件；全程不发起网络请求，不读取密钥
- 写入优先拿 DSH 的写租约；拿不到才直接写，并在返回值里标 `direct`
- 写临时文件再 `rename` 原子替换；写完立刻读回校验条数与题头，再用 DSH 的只读句柄复核
- 任一步失败就用写前字节回滚；失败后不会把会话停在半截状态
- 换图时新图先落盘，写日志失败会删掉这张孤儿图；旧图只在全库再无引用时才删（附件是内容寻址、不可变的）
- 会话正在运行时拒绝写入，避免和模型推流抢同一份日志
- 「还原」记在插件进程内存里，绑定写入时的会话末尾；会话之后再往前走，旧还原点自动作废
- 不写 `.msg-edit-bak` 备份文件（旧版本的做法已删除）

## 安装

```bash
dsh plugin --profile web add /path/to/dsh-msg-edit
```

然后在 profile 的 `bundles` 里会多出 `dsh-msg-edit`，重启 DSH 生效。

## 已知边界

- 只在 DSH Web 界面上生效：客户端靠 `data-message-bubble`、`data-chat-node-key*="assistant-step"`、`data-chat-group-part="reasoning"`、`data-chat-flow-kind="tool-result"`、`data-turn-tail` 这些 DOM 标记定位，界面结构变了就找不到
- 优先用界面节点自带的锚点（用户消息 id、助手轮次+步号）精确定位；虚拟列表只渲染一部分时退回轮内序号，并用界面文字前 6 字复核，对不上就 404，不改错消息
- 改写后必须重启 DSH；跨进程同时写同一份日志时只靠 DSH 的写租约，命令行直写不做锁
