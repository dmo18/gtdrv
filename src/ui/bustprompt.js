// The Busted prompt (4 stars and up, core/heat.js BAIL_POINTS): pay the
// police off, go to jail (the old reset), or keep fighting. A small panel
// over the paused game, the travel prompt's look. Made only when there is a
// document; text goes through textContent.
// The Pulled over prompt (1 and 2 stars, core/heat.js "The stop") is the same
// panel with its own three answers: stay, talk, drive off.
const CSS = `
.rw-bp { position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%); z-index: 72; box-sizing: border-box; width: min(600px, calc(100vw - 32px));
  padding: 14px 14px 14px; border-radius: 18px; background: rgba(15,19,26,0.95); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.12), 0 16px 40px rgba(0,0,0,0.5);
  color: #f3f5f8; font-family: "Outfit", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; text-align: center; }
.rw-bp h2 { margin: 0 0 2px; font-size: 24px; font-weight: 800; line-height: 30px; color: #ff6f61; letter-spacing: 0.02em; }
.rw-bp p { margin: 0 0 12px; font-size: 15px; line-height: 20px; color: rgba(243,245,248,0.8); }
.rw-bp div { display: flex; gap: 10px; justify-content: center; }
.rw-bp button { flex: 1 1 0; min-width: 0; min-height: 64px; padding: 6px 8px; font: inherit; font-size: 17px; font-weight: 700; line-height: 20px; border-radius: 14px; border: 0; cursor: pointer; touch-action: manipulation; }
.rw-bp button small { display: block; font-size: 12px; font-weight: 600; opacity: 0.8; margin-top: 2px; }
.rw-bp .rw-bp-pay { background: linear-gradient(180deg, #f28d55, #FF8A2B); color: #1c0f07; box-shadow: inset 0 1px 0 rgba(255,255,255,0.25); }
.rw-bp .rw-bp-pay:disabled { background: rgba(255,255,255,0.06); color: rgba(243,245,248,0.45); cursor: default; box-shadow: inset 0 0 0 1px rgba(255,255,255,0.1); }
.rw-bp .rw-bp-jail { background: rgba(255,255,255,0.1); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.14); color: #f3f5f8; }
.rw-bp .rw-bp-fight { background: linear-gradient(180deg, #3fd6cf, #1bb5ae); color: #06221f; box-shadow: inset 0 1px 0 rgba(255,255,255,0.25); }
@media (max-width: 700px) { .rw-bp button { font-size: 15px; padding: 6px 4px; } }
.rw-bp .rw-bp-law { background: linear-gradient(180deg, #ffe072, #ffd23f); color: #1a1330; box-shadow: inset 0 1px 0 rgba(255,255,255,0.3); }
.rw-bp button:focus-visible { outline: 2px solid #ffd2b5; outline-offset: 2px; }
`;

function button(doc, cls, role, label, sub) {
  const b = doc.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.dataset.role = role;
  b.textContent = label;
  const s = doc.createElement('small');
  s.textContent = sub;
  b.appendChild(s);
  return b;
}

// A three-button panel. spec(...args) returns { label, title, text, buttons: [{ cls, role, choice, label, sub, disabled }] }.
function createPanel(doc, onChoose, promptRole, spec) {
  if (!doc || !doc.createElement || !doc.body) return null;
  let el = null;
  const pick = (c) => {
    if (!el) return;
    el.remove();
    el = null;
    if (onChoose) onChoose(c);
  };
  return {
    isOpen: () => !!el,
    show(...args) {
      if (el) return;
      if (!doc.getElementById('rw-bp-style')) {
        const st = doc.createElement('style');
        st.id = 'rw-bp-style';
        st.textContent = CSS;
        doc.head.appendChild(st);
      }
      const sp = spec(...args);
      el = doc.createElement('div');
      el.className = 'rw-bp';
      el.dataset.role = promptRole;
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-label', sp.label);
      const h = doc.createElement('h2');
      h.textContent = sp.title;
      const p = doc.createElement('p');
      p.textContent = sp.text;
      const row = doc.createElement('div');
      for (const b of sp.buttons) {
        const btn = button(doc, b.cls, b.role, b.label, b.sub);
        btn.disabled = !!b.disabled;
        btn.addEventListener('click', () => { if (!btn.disabled) pick(b.choice); });
        row.appendChild(btn);
      }
      el.append(h, p, row);
      doc.body.appendChild(el);
    },
    // Closes it with a choice made elsewhere (no callback).
    hide() {
      if (el) el.remove();
      el = null;
    },
  };
}

// onChoose(choice): 'pay' | 'jail' | 'fight' | 'video' (the lawyer: one optional video clears the stars, offered only when show() is told so).
// show(bail, money, video = false, note = ''): points it costs; the player's balance; offer the lawyer; a line in place of the usual one.
export function createBustPrompt(doc, onChoose) {
  return createPanel(doc, onChoose, 'bust-prompt', (bail, money, video = false, note = '') => {
    const can = money >= bail;
    const buttons = [
      { cls: 'rw-bp-pay', role: 'bust-pay', choice: 'pay', label: 'Pay ' + bail + ' points', sub: can ? 'Stars cleared, carry on' : 'Not enough points', disabled: !can },
      { cls: 'rw-bp-jail', role: 'bust-jail', choice: 'jail', label: 'Go to jail', sub: 'Free, but you start over' },
      { cls: 'rw-bp-fight', role: 'bust-fight', choice: 'fight', label: 'Keep fighting', sub: 'Stars stay, break free' },
    ];
    if (video) buttons.splice(1, 0, { cls: 'rw-bp-law', role: 'bust-video', choice: 'video', label: 'Call a lawyer', sub: 'Video: stars cleared free' });
    return {
      label: 'Busted', title: 'BUSTED!',
      text: note || 'The police have you cornered. You have ' + Math.max(0, Math.floor(money)) + ' points.',
      buttons,
    };
  });
}

// The lines of the Pulled over prompt (pure: tested in node). fine: what
// staying costs now (0: a warning); onFoot: stopped on foot.
export function stopSpec(fine, money, onFoot) {
  return {
    label: 'Pulled over', title: 'PULLED OVER',
    text: 'The police want a word. You have ' + Math.max(0, Math.floor(money)) + ' points.',
    buttons: [
      { cls: 'rw-bp-pay', role: 'stop-stay', choice: 'stay', label: fine > 0 ? 'Take the ticket' : 'Stay put', sub: fine > 0 ? fine + ' points, stars cleared' : 'A warning this time' },
      { cls: 'rw-bp-jail', role: 'stop-talk', choice: 'talk', label: 'Talk your way out', sub: fine > 0 ? 'Free if it works, double if not' : 'Free if it works, a ticket if not' },
      { cls: 'rw-bp-fight', role: 'stop-run', choice: 'run', label: onFoot ? 'Run for it' : 'Drive off', sub: 'They give chase' },
    ],
  };
}

// onChoose(choice): 'stay' | 'talk' | 'run'. show(fine, money, onFoot).
export function createStopPrompt(doc, onChoose) {
  return createPanel(doc, onChoose, 'stop-prompt', stopSpec);
}
