# 安全策略

## 支持范围

只维护 `main` 最新提交。

## 怎么报告

用仓库 **Security → Report a vulnerability** 私密报告，不要开公开 issue。写清：插件版本、DSH 版本、复现步骤、实际影响。

## 这个插件的权限就是它的功能（不是漏洞，是设计）

- 它**会改写** `$DSH_HOME/sessions/<workspace>/<session>/session.v4.jsonl.zstd`：撤回是截断，编辑是替换正文或思考块
- 第一次写入前留 `session.v4.jsonl.zstd.msg-edit-bak`；**已存在就不再覆盖**，只保留最早那份
- 写入走「临时文件 + rename」，中途失败不会留下半截日志
- 截断前校验 `seq` 连续，不连续就放弃写入
- 不发起网络请求，不读取密钥

## 用之前要知道

- 改写后必须重启 DSH；重启前看到的还是旧内容
- 它与别的同时写日志的进程之间没有锁；一次只跑一个写者
- 删错内容无法从插件里恢复，只能靠 `.msg-edit-bak` 手工还原
