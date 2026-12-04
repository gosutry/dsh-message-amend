// dsh-msg-edit 客户端半：在用户气泡左侧加「撤回」，在助手正文/思考右侧加「编辑」。
// 点击后调宿主接口改写会话日志，提示重启 DSH 生效。
window.__ModuleLoader__.load({
  id: 'dsh-msg-edit',
  factory: function msgEditFactory() {
    const API = '/dsh-msg-edit';
    const MARK = 'data-msg-edit-btn';

    function textOf(el) {
      return (el && el.textContent ? el.textContent : '').replace(/\s+/g, ' ').trim();
    }

    async function post(path, payload) {
      const r = await fetch(API + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return r.json().catch(() => ({ ok: false, error: 'HTTP ' + r.status }));
    }

    function mkButton(label, title) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.title = title || label;
      b.setAttribute(MARK, '');
      b.style.cssText = [
        'flex:0 0 auto', 'font:inherit', 'font-size:12px', 'line-height:1',
        'padding:6px 10px', 'margin:0 6px', 'border-radius:9px', 'cursor:pointer',
        'color:#92400e', 'background:#fffbeb', 'border:1px solid #fde68a',
      ].join(';');
      return b;
    }

    async function doRewind(bubble) {
      const text = textOf(bubble).slice(0, 200);
      if (!confirm('撤回这条用户消息及其之后的所有内容？（会改写会话日志，重启 DSH 后生效）')) return;
      const res = await post('/rewind', { text });
      alert(res.ok ? '已撤回：删掉 ' + (res.before - res.after) + ' 条事件（cut@seq ' + res.cutAtSeq + '）。重启 DSH 生效。' : '失败：' + (res.error || '未知'));
    }

    async function doEdit(target, field) {
      const current = textOf(target);
      const next = prompt('编辑这段' + (field === 'reasoning' ? '思考' : '正文') + '（会改写会话日志，重启 DSH 后生效）：', current);
      if (next === null) return;
      const res = await post('/edit', { text: current.slice(0, 200), field, newText: next });
      alert(res.ok ? '已改写第 ' + res.seq + ' 条消息。重启 DSH 生效。' : '失败：' + (res.error || '未知'));
    }

    function inject() {
      try {
        // 用户消息：撤回按钮放在气泡左侧
        for (const bubble of document.querySelectorAll('[data-message-bubble]')) {
          const row = bubble.parentElement;
          if (!row || row.querySelector('[' + MARK + ']')) continue;
          const btn = mkButton('撤回', '撤回这条及其之后的对话');
          btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); doRewind(bubble); });
          row.insertBefore(btn, bubble);
        }
        // 助手正文：动作行在节点里就挂动作行，不在就挂节点末尾
        for (const step of document.querySelectorAll('[data-chat-node-key*="assistant-step"]')) {
          if (step.querySelector('[' + MARK + ']')) continue;
          const tail = step.querySelector('[data-turn-tail]');
          const host = tail || step;
          const btn = mkButton('编辑', '改写这段回复正文');
          btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); doEdit(step, 'content'); });
          host.appendChild(btn);
        }
        // 兜底：孤立的动作行（不在助手节点内）也挂一个
        for (const tail of document.querySelectorAll('[data-turn-tail]')) {
          if (tail.querySelector('[' + MARK + ']')) continue;
          if (tail.closest('[data-chat-node-key*="assistant-step"]')) continue;
          const btn = mkButton('编辑', '改写这段回复正文');
          btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); doEdit(tail, 'content'); });
          tail.appendChild(btn);
        }
        // 思考块：编辑按钮放在头部右侧
        for (const think of document.querySelectorAll('[data-chat-group-part="reasoning"]')) {
          // 只给最外层思考块加一次，嵌套节点跳过
          let anc = think.parentElement;
          let nested = false;
          while (anc) { if (anc.getAttribute && anc.getAttribute('data-chat-group-part') === 'reasoning') { nested = true; break; } anc = anc.parentElement; }
          if (nested) continue;
          if (think.querySelector('[' + MARK + ']')) continue;
          const btn = mkButton('编辑思考', '改写这段思考');
          btn.style.marginLeft = 'auto';
          btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); doEdit(think, 'reasoning'); });
          (think.firstElementChild || think).appendChild(btn);
        }
      } catch (err) {
        try { console.warn('[dsh-msg-edit] 注入失败', err); } catch {}
      }
    }

    return {
      inject: [],
      apply() {
        inject();
        const mo = new MutationObserver(() => inject());
        mo.observe(document.body, { childList: true, subtree: true });
      },
    };
  },
});
