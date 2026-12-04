## 这个 PR 做了什么

<!-- 一句话；一个 PR 只做一件事 -->

## 动了哪里

- [ ] index.js（宿主接口）
- [ ] client.js（界面注入）
- [ ] bin/dsh-msg-edit.mjs（命令行）
- [ ] 文档 / 其它（说明）：

## 验证方式

- [ ] node --check 三个入口都过
- [ ] node bin/dsh-msg-edit.mjs list 能列出会话
- [ ] 真改前用 --dry 看过 before/after
- [ ] 界面改动在 DSH Web 里点过、重启后生效

## 安全自检

- [ ] 没提交会话日志、.msg-edit-bak、.msg-edit-tmp
- [ ] 没贴真实对话 / 会话 ID / 密钥
