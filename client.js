// dsh-msg-edit 客户端半：用户正文、助手正文、助手思考、工具输出、图片、交付卡片上的「编辑」。
// 点「编辑」后正文原地变成输入框（就地），不浮层、不弹窗；写入要重启 DSH 生效。
window.__ModuleLoader__.load({
  id: 'dsh-msg-edit',
  factory: function msgEditFactory() {
    const API = '/dsh-msg-edit';
    const MARK = 'data-msg-edit-btn';
    const BTN_SEL = '[' + MARK + ']';
    const BUSY = '[data-msg-edit-active]';

    function textOf(el) {
      if (!el) return '';
      let text = '';
      try {
        if (el.cloneNode) {
          const copy = el.cloneNode(true);
          for (const b of copy.querySelectorAll(BTN_SEL)) b.remove();
          text = copy.textContent || '';
        } else { text = el.textContent || ''; }
      } catch (_) { text = el.textContent || ''; }
      return text.replace(/\s+/g, ' ').trim();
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

    const LABEL = { user: '你说的话', assistant: '回复正文', reasoning: '思考', tool: '工具输出', deliverable: '文件说明' };

    // 页面节点上带 data-chat-turn：第几轮。轮次只在一条会话里唯一，配上会话号就够定位了
    function turnOf(el) {
      let n = el;
      for (let i = 0; i < 40 && n && n.closest; i++) {
        const host = n.closest('[data-chat-turn]');
        if (host) {
          const v = Number(host.getAttribute('data-chat-turn'));
          if (Number.isInteger(v)) return v;
        }
        n = n.parentElement;
      }
      return undefined;
    }

    const USER_SEL = '[data-message-bubble]';
    const STEP_SEL = '[data-chat-node-key*="assistant-step"]';

    // 轮内序号：界面的顺序与日志里的顺序一致，比渲染后的文字可靠。
    // 助手节点可能嵌套重复，只数最外层；内层按钮向上找到所属步骤。
    function turnIndexOf(el, selector, outermost) {
      const turn = turnOf(el);
      if (!Number.isInteger(turn)) return undefined;
      const root = el.closest('[data-conversation-content]') || document.body;
      let nodes = [...root.querySelectorAll(selector)].filter((n) => {
        const host = n.closest('[data-chat-turn]');
        return host && Number(host.getAttribute('data-chat-turn')) === turn;
      });
      if (outermost) nodes = nodes.filter((n) => !(n.parentElement && n.parentElement.closest(selector)));
      let node = el;
      while (node && nodes.indexOf(node) < 0) node = node.parentElement;
      return node ? nodes.indexOf(node) : undefined;
    }

    // 节点自带的锚点：用户 input-message{uuid}，助手 assistant-step{turn}:{step}
    function anchorOf(el, kind) {
      let n = el;
      for (let i = 0; i < 20 && n && n.getAttribute; i++) {
        const k = n.getAttribute('data-chat-node-key');
        if (k) {
          if (kind === 'assistant') {
            const m = k.match(/assistant-step(\d+):(\d+)/);
            if (m) return { turn: Number(m[1]), step: Number(m[2]) };
          } else if (kind === 'user') {
            const m = k.match(/input-message([0-9a-fA-F-]{8,})/);
            if (m) return { msgId: m[1] };
          }
        }
        n = n.parentElement;
      }
      return null;
    }

    // 页面上的会话号（全局唯一），用来把搜索钉死在这一条会话里
    function sessionOf(el) {
      let n = el;
      while (n && n.closest) {
        const host = n.closest('[data-conversation-session]');
        if (host) { const v = host.getAttribute('data-conversation-session'); if (v && v !== 'undefined') return v; }
        n = n.parentElement;
      }
      // 兜底：页面上任意一处带着会话号就用它（会话号全局唯一）
      const any = document.querySelector('[data-conversation-session]');
      const v = any && any.getAttribute('data-conversation-session');
      return v && v !== 'undefined' ? v : undefined;
    }

    let toastTimer = 0;
    function toast(msg, bad) {
      let el = document.querySelector('[data-msg-edit-toast]');
      if (!el) {
        el = document.createElement('div');
        el.setAttribute('data-msg-edit-toast', '');
        document.body.appendChild(el);
      }
      el.textContent = msg;
      el.style.cssText = [
        'position:fixed', 'left:50%', 'bottom:18px', 'transform:translateX(-50%)',
        'z-index:2147483001', 'max-width:92vw', 'padding:10px 14px', 'border-radius:10px',
        'font-size:13px', 'line-height:1.4', 'box-shadow:0 6px 20px rgba(0,0,0,.22)',
        'background:' + (bad ? '#7f1d1d' : '#1f2937'), 'color:#fff',
      ].join(';');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { try { el.remove(); } catch (_) {} }, bad ? 6000 : 2600);
    }

    // 找真正装着文字的节点
    function pickTextEl(anchor) {
      if (!anchor || !anchor.querySelector) return anchor;
      return anchor.querySelector('[data-markdown-variant], [data-chat-flow-kind="assistant-text"], [class*="markdown"]') || anchor;
    }

    let restoreFn = null, hiddenBtns = [];
    function closeEditor() {
      const f = restoreFn; restoreFn = null;
      if (f) { try { f(); } catch (_) {} }
      const box = document.querySelector('[data-msg-edit-box]');
      if (box) { try { box.remove(); } catch (_) {} }
      for (const [b, d] of hiddenBtns) { try { b.style.display = d; } catch (_) {} }
      hiddenBtns = [];
    }

    // 就地编辑：正文本身变成输入框，随页面滚动、随键盘走
    function overEditor(anchorEl, current, hint, onSave, onRestore) {
      closeEditor();
      const target = pickTextEl(anchorEl);
      if (!target) return;
      hiddenBtns = [...document.querySelectorAll(BTN_SEL)].map((b) => [b, b.style.display]);
      for (const [b] of hiddenBtns) { try { b.style.display = 'none'; } catch (_) {} }
      const rect = target.getBoundingClientRect();
      const minH = Math.max(60, Math.min(rect.height || 0, 4000));
      const isImg = String(target.tagName || '').toUpperCase() === 'IMG';

      const wrap = document.createElement('div');
      wrap.setAttribute('data-msg-edit-box', '');
      wrap.setAttribute('data-msg-edit-active', '');
      wrap.style.cssText = [
        'display:flex', 'flex-direction:column', 'gap:6px', 'width:100%', 'box-sizing:border-box',
        'padding:6px', 'border-radius:10px', 'border:1px solid #fde68a',
        'background:var(--dsw-static-neutral-50,#fff)', 'color:inherit',
      ].join(';');

      const bar = document.createElement('div');
      bar.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;align-items:center;flex:0 0 auto';
      const tip = document.createElement('span');
      tip.textContent = hint || '';
      tip.style.cssText = 'margin-right:auto;font-size:11px;opacity:.65;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
      // 还原：有保存记录时撤销那一次保存；没有记录时把框里的字退回原文。
      const revert = mkButton('还原', onRestore ? '还原成发消息之前的内容（丢弃所有保存的草稿）' : '恢复成编辑之前的内容');
      const cancel = mkButton('关闭', '不保存，退出编辑');
      const ok = mkButton('保存', '写入会话日志（重启 DSH 后生效）');
      revert.style.margin = '0';
      cancel.style.margin = '0';
      ok.style.margin = '0';
      bar.appendChild(tip); bar.appendChild(revert); bar.appendChild(cancel); bar.appendChild(ok);

      const original = String(current ?? ''); // 点编辑那一刻的日志原文，还原就退回到这里
      const ta = document.createElement('textarea');
      ta.value = original;
      ta.setAttribute('enterkeyhint', 'done');
      ta.style.cssText = [
        'display:block', 'width:100%', 'box-sizing:border-box', 'font:inherit', 'font-size:16px',
        'line-height:1.55', 'padding:6px 8px', 'border:0', 'outline:0', 'border-radius:8px',
        'background:transparent', 'color:inherit', 'resize:none', 'overflow:hidden', 'min-height:52px',
      ].join(';');
      wrap.appendChild(bar); wrap.appendChild(ta);

      const fit = () => {
        ta.style.height = 'auto';
        ta.style.height = Math.max(isImg ? 52 : minH, ta.scrollHeight) + 'px';
      };

      // 不碰 React 管的节点内容：只隐藏它，把输入框插在它原来的位置（同一个父节点里）
      const savedDisplay = target.style.display;
      try { target.style.display = 'none'; } catch (_) {}
      try { target.insertAdjacentElement('afterend', wrap); } catch (_) { document.body.appendChild(wrap); }
      restoreFn = () => { try { target.style.display = savedDisplay; } catch (_) {} };

      fit();
      const save = () => { const v = ta.value; closeEditor(); onSave(v); };
      // 还原：退回到点编辑之前的原文。此刻日志还没被动过，所以只动框里的字，不写盘
      const restore = () => {
        if (ta.value === original) { toast('已经是编辑前的内容'); return; }
        ta.value = original;
        fit();
        try { const n = ta.value.length; ta.focus(); ta.setSelectionRange(n, n); } catch (_) {}
        toast('已还原成编辑前的内容');
      };
      ok.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); save(); });
      revert.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (onRestore) onRestore(); else restore(); });
      cancel.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); closeEditor(); });
      ta.addEventListener('input', fit);
      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeEditor(); }
        else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); save(); }
      });
      setTimeout(() => {
        try {
          ta.focus();
          const n = ta.value.length;
          ta.setSelectionRange(n, n);
          fit();
        } catch (_) {}
      }, 0);
    }

    // 写完立刻在页面上显示新内容（内存提示，不依赖重启）
    function showNow(el, text) {
      if (!el) return;
      try {
        el.style.display = '';
        el.textContent = String(text);
        el.style.whiteSpace = 'pre-wrap';
      } catch (_) {}
    }

    // 点编辑：先向宿主要“日志里的原文”（顺带把是第几条定死），框里显示的就是文件内容
    async function doEdit(host, opts) {
      const boxTarget = pickTextEl(opts.target || host);
      const domText = textOf(boxTarget);
      const ask = { kind: opts.kind, field: opts.field, text: domText.slice(0, 200) };
      // 锚点优先：用户消息 id / 助手 轮次+步号；拿不到才退回轮内序号。
      const targetEl = opts.target || host;
      if (opts.field === 'content' || opts.field === 'text') {
        if (opts.kind === 'assistant') {
          const a = anchorOf(targetEl, 'assistant');
          if (a) { ask.turn = a.turn; ask.step = a.step; }
          else {
            const i = turnIndexOf(targetEl, STEP_SEL, true);
            if (Number.isInteger(i)) ask.index = i;
          }
        } else if (opts.kind === 'user') {
          const a = anchorOf(targetEl, 'user');
          if (a) ask.msgId = a.msgId;
          else {
            const i = turnIndexOf(targetEl, USER_SEL, false);
            if (Number.isInteger(i)) ask.index = i;
          }
        }
      }
      const sid = sessionOf(boxTarget || host);
      if (sid) ask.session = sid;
      const tv = turnOf(boxTarget || host);
      if (Number.isInteger(tv)) ask.turn = tv;
      if (Number.isInteger(opts.fileIndex)) ask.fileIndex = opts.fileIndex;
      if (opts.field === 'reasoning') {
        const step = opts.target || host;
        const bodyEl = step && step.querySelector ? step.querySelector('[data-markdown-variant], [data-chat-flow-kind="assistant-text"]') : null;
        const anchorText = textOf(bodyEl);
        if (anchorText) ask.anchor = anchorText.slice(0, 200);
      }
      const got = await post('/read', ask);
      if (!got || got.ok !== true) {
        toast('打不开这条内容：' + ((got && got.error) || '未知'), true);
        return;
      }
      overEditor(boxTarget, got.text, 'Ctrl+Enter 保存 · Esc 关闭', async (next) => {
        const res = await post('/edit', {
          kind: opts.kind, field: opts.field,
          session: got.session, seq: got.seq, blockIndex: got.blockIndex,
          via: got.via, messageSeq: got.messageSeq,
          newText: next,
        });
        if (res.ok) {
          // 保存后只在页面上更新成草稿内容，不整页重载。
          showNow(boxTarget, next);
          return;
        }
        toast('失败：' + (res.error || '未知'), true);
      }, got.undo === undefined ? null : async () => {
        const res = await post('/edit', {
          kind: opts.kind, field: opts.field,
          session: got.session, seq: got.seq, blockIndex: got.blockIndex,
          via: got.undoVia, messageSeq: got.undoMessageSeq,
          restore: true, newText: got.undo,
        });
        if (res.ok) {
          closeEditor();
          showNow(boxTarget, got.undo);
          return;
        }
        toast('还原失败：' + (res.error || '未知'), true);
      });
    }

    function place(host, opts) {
      if (!host || host.querySelector(BTN_SEL)) return;
      const btn = mkButton('编辑', '编辑' + (LABEL[opts.kind] || '这段内容'));
      btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); doEdit(host, opts); });
      host.appendChild(btn);
    }

    function inject() {
      try {
        if (document.querySelector(BUSY)) return; // 正在编辑时不再插按钮
        // 1. 用户气泡
        for (const bubble of document.querySelectorAll('[data-message-bubble]')) {
          const row = bubble.parentElement;
          if (!row || row.querySelector(BTN_SEL)) continue;
          place(row, { kind: 'user', field: 'text', target: bubble });
        }
        // 2. 助手正文
        for (const step of document.querySelectorAll('[data-chat-node-key*="assistant-step"]')) {
          // 思考部分由下面的“编辑思考”负责，别把改正文的“编辑”先塞进思考块。
          const part = step.closest('[data-chat-group-part]');
          if (part && part.getAttribute('data-chat-group-part') === 'reasoning') continue;
          if (step.querySelector(BTN_SEL)) continue;
          const tail = step.querySelector('[data-turn-tail]');
          place(tail || step, { kind: 'assistant', field: 'content', target: step });
        }
        // 3. 工具输出
        for (const card of document.querySelectorAll('[data-chat-flow-kind="tool-result"]')) {
          if (card.querySelector(BTN_SEL)) continue;
          place(card, { kind: 'tool', field: 'content', target: card });
        }
        // 4. 思考块：只给最外层
        for (const think of document.querySelectorAll('[data-chat-group-part="reasoning"]')) {
          let anc = think.parentElement, nested = false;
          while (anc) { if (anc.getAttribute && anc.getAttribute('data-chat-group-part') === 'reasoning') { nested = true; break; } anc = anc.parentElement; }
          if (nested || think.querySelector(BTN_SEL)) continue;
          const host = think.firstElementChild || think;
          const btn = mkButton('编辑思考', '编辑这段思考');
          btn.style.marginLeft = 'auto';
          btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); doEdit(think, { kind: 'assistant', field: 'reasoning', target: think }); });
          host.appendChild(btn);
        }
        // 5. 用户消息里的图片：改名 / 换图
        for (const row of document.querySelectorAll('[data-message-attachments]')) {
          const imgs = [...row.querySelectorAll('img')];
          const box = row.parentElement;
          const bubble = box && box.querySelector('[data-message-bubble]');
          if (!bubble || imgs.length === 0) continue;
          imgs.forEach((img, idx) => {
            if (row.querySelector('[data-msg-edit-img="' + idx + '"]')) return;
            const swapBtn = mkButton('替换', '替换成另一张图（会先把新图存进附件库）');
            swapBtn.setAttribute('data-msg-edit-img', String(idx));
            swapBtn.addEventListener('click', (e) => {
              e.preventDefault(); e.stopPropagation();
              const pick = document.createElement('input');
              pick.type = 'file';
              pick.accept = 'image/png,image/jpeg,image/webp';
              pick.addEventListener('change', () => {
                const file = pick.files && pick.files[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = async () => {
                  const dataUrl = String(reader.result || '');
                  const comma = dataUrl.indexOf(',');
                  if (comma < 0) { toast('读不到这张图', true); return; }
                  const sid = sessionOf(bubble);
                  const tv = turnOf(bubble);
                  const res = await post('/edit', { kind: 'image', field: 'replace', session: sid, turn: tv, text: textOf(bubble).slice(0, 200), imageIndex: idx, image: { mediaType: file.type || 'image/png', name: file.name, base64: dataUrl.slice(comma + 1) } });
                  const why = res.purged && (res.purged.deleted ? '，旧图已删除' : (res.purged.reason ? '，旧图保留（' + res.purged.reason + '）' : ''));
                  if (res.ok) { try { img.style.visibility = ''; img.src = dataUrl; } catch (_) {} }
                  toast(res.ok ? '已换图（新对象 ' + String(res.newRef || '').slice(0, 18) + '…' + why + '），页面已更新' : '失败：' + (res.error || '未知'), !res.ok);
                };
                reader.readAsDataURL(file);
              });
              pick.click();
            });
            row.appendChild(swapBtn);
          });
        }
        // 6. 交付文件卡片
        const presented = [...document.querySelectorAll('[data-presented-file]')];
        for (const row of presented) {
          if (row.querySelector(BTN_SEL)) continue;
          const fi = Math.max(0, presented.indexOf(row));
          const btn = mkButton('编辑', '编辑这张卡片的说明');
          btn.style.position = 'absolute';
          btn.style.right = '6px';
          btn.style.top = '6px';
          btn.style.margin = '0';
          btn.style.zIndex = '2';
          btn.addEventListener('click', async (e) => {
            e.preventDefault(); e.stopPropagation();
            const descEl = row.querySelector('[data-presented-description]');
            const current = textOf(descEl || row);
            const sid = sessionOf(row);
            const tv = turnOf(row);
            const got = await post('/read', { kind: 'deliverable', field: 'description', session: sid, turn: tv, fileIndex: fi, text: current.slice(0, 200) });
            if (!got || got.ok !== true) { toast('打不开这张卡片：' + ((got && got.error) || '未知'), true); return; }
            overEditor(descEl || row, got.text, '这张卡片的说明 · Ctrl+Enter 保存', async (next) => {
              const res = await post('/edit', { kind: 'deliverable', field: 'description', session: got.session, seq: got.seq, blockIndex: got.blockIndex, newText: next });
              if (res.ok) showNow(descEl || row, next);
              toast(res.ok ? '已改写卡片说明（seq ' + res.seq + '），页面已更新' : '失败：' + (res.error || '未知'), !res.ok);
            });
          });
          row.appendChild(btn);
        }
      } catch (err) {
        try { console.warn('[dsh-msg-edit] 注入失败', err); } catch (_) {}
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
