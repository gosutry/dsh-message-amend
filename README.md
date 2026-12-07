# dsh-message-amend

DSH Web 会话编辑：改写用户正文、助手正文、助手思考、对话图片，直接写进会话日志。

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

保存时 `/edit` 改事件 → `commitLog` 原子写并回读校验 → `syncLiveSession` 同步内存历史 → 客户端 `showNow` 就地换文本。因此无需重启；接口回执的 `needRestart` 是旧字段，忽略即可。

## 宿主接口

前缀 `/dsh-message-amend`，JSON，写前先调 `/read` 拿 `seq`。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/sessions` | 活动会话（id、是否运行中） |
| POST | `/read` | 定位事件，返回原文、`seq`、还原点 |
| POST | `/edit` | 改写正文/思考、换图；`dry` 只报告 |

`kind`：`user` / `assistant` / `image`；思考用 `field:'reasoning'`，正文 `'text'`，换图 `'replace'`。找不到 404，会话运行中 409。

## 边界

- 保存后该条显示为纯文本，刷新或切会话恢复富文本，内容不变
- 只支持 Web，依赖 `data-message-bubble` 等 DOM 标记
- 会话运行中拒绝写；跨进程靠 DSH 写租约，CLI 直写不加锁
- 日志是多帧 zstd，必须逐帧解
- 换图后的旧图在无引用时才删；还原点只在内存，重启清空

## 安装

```bash
dsh plugin --profile web add /path/to/dsh-message-amend
```

装完或改过插件源码后重新加载 DSH；编辑消息不需要。文件：`index.js`（宿主）、`client.js`（界面）、`cordis.patch.yml`（bundle）。
