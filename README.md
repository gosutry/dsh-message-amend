# dsh-message-amend

DSH 会话编辑：改写用户正文、助手正文、助手思考、对话图片，直接写进会话日志。

**保存即生效，不重启、不刷新。**

## 用法

| 位置 | 按钮 | 行为 |
|---|---|---|
| 用户消息下方动作行 | 修改输入 | 改这条用户消息的正文（inbox 那份，模型读到的内容） |
| 助手回复动作行 | 编辑回复 | 改 `text` 块 |
| 思考块头部右侧 | 编辑思考 | 改 `reasoning` 块 |
| 对话里的图片 | 换图 | 替换图片，与「修改输入」同排 |

点编辑后原地变输入框；保存写入日志，可还原。工具输出与交付卡片不参与。

## 生效链路

保存时 `/edit` 改事件 → `commitLog` 原子写并回读校验 → `syncLiveSession` 同步内存历史 → 客户端 `showNow` 就地换文本。因此无需重启。

## 宿主接口

前缀 `/dsh-message-amend`，JSON，写前先调 `/read` 拿 `seq`。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/sessions` | 活动会话（id、是否运行中） |
| POST | `/read` | 定位事件，返回原文、`seq`、还原点 |
| POST | `/edit` | 改写正文/思考、换图；`dry` 只报告 |

`kind`：`user` / `assistant` / `image`；思考用 `field:'reasoning'`，正文 `'text'`，换图 `'replace'`。找不到 404，会话运行中 409。

### 诊断字段 `diag`

`/edit` 成功的回执里带一个 `diag` 对象，用来确认这次改写有没有真的进到「模型读的那份历史」。它**只在内存里、只出现在这一次响应里**：不写文件，重启清空，事后取不到。

```json
"diag": {
  "at": 1796663855722,
  "targets": 2,
  "same": false,
  "store": { "changed": 1, "bump": { "ok": true, "generation": 1 },
             "derived": { "wanted": 1, "hits": [true] } },
  "agent": { "changed": 1, "bump": { "ok": true, "generation": 4 },
             "derived": { "wanted": 1, "hits": [true] } }
}
```

- `targets`：改到了几份 Session。同一个会话可能同时有两份活着的实例——会话仓库里一份，正在跑的 agent 手里一份；只改到一份，模型下一轮仍会用另一份的旧历史。
- `same`：两份是不是同一个对象。`true` 时只有一份，`store` / `agent` 里只会出现一个。
- `store` / `agent`：各自的 `changed`（换了几条事件）、`bump`（有没有把派生缓存版本号加一）、`derived`（改完立刻重新派生一次，`hits:[true]` 表示该份历史里已经是新文本）。
- `bump.ok=false`：拿不到 `surfaceManager._state.contentGeneration`，通常意味着 DSH 内部结构变了。

## 边界

- 保存后该条显示为纯文本，刷新或切会话恢复富文本，内容不变
- 界面侧依赖 `data-message-bubble` 等 DOM 标记
- 会话运行中拒绝写；跨进程靠 DSH 写租约，CLI 直写不加锁
- 日志是多帧 zstd，必须逐帧解
- 换图后的旧图在无引用时才删；还原点只在内存，重启清空

## 安装

从 npm 安装（`<name>` 换成你的 profile 名，随发行版有 `web`、`headless`、`sdk`、`acp`）：

```text
dsh plugin --profile <name> add dsh-message-amend
```

本地开发、或还没发布到 npm 时，直接指向源码目录：

```text
dsh plugin --profile <name> add /path/to/dsh-message-amend
```

Windows 上在 cmd 或 PowerShell 里直接运行，入口是 `dsh.cmd`，不需要 bash；macOS / Linux 用同名的 `dsh`。

装完或改过插件源码后重新加载 DSH；编辑消息不需要。文件：`index.js`（宿主）、`client.js`（界面）、`cordis.patch.yml`（bundle）。
