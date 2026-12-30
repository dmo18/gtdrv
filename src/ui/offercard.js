// A small card for a video offered at the moment of need (D 2026-12-30:
// "Save your run" after a wreck, a free fill-up when the tank runs dry;
// systems/needoffers.js decides when). One card at a time, top center, clear
// of the driving controls. Tapping the main button is the player's own ask
// for the video; the system holds the game still while it plays. Made only
// when there is a document; text goes through textContent.
const CSS = `
.rw-need { position: fixed; left: 50%; top: calc(118px + env(safe-area-inset-top, 0px)); transform: translateX(-50%); z-index: 31; box-sizing: border-box;
  width: min(360px, calc(100vw - 32px)); padding: 10px 12px; border-radius: 16px; background: rgba(15,19,26,0.94);
  box-shadow: inset 0 0 0 1px rgba(255,255,255,0.12), 0 12px 30px rgba(0,0,0,0.45); color: #f3f5f8; text-align: center;
  font-family: "Outfit", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; pointer-events: auto; touch-action: manipulation; }
.rw-need b { display: block; font-size: 17px; font-weight: 800; line-height: 22px; color: #ffd23f; }
.rw-need span { display: block; font-size: 14px; line-height: 18px; color: rgba(243,245,248,0.85); margin-bottom: 8px; }
.rw-need div { display: flex; gap: 8px; justify-content: center; }
.rw-need button { min-height: 48px; min-width: 48px; padding: 0 14px; border-radius: 12px; border: 0; font: inherit; font-size: 15px; font-weight: 800; cursor: pointer; touch-action: manipulation; }
.rw-need .rw-need-go { flex: 1 1 auto; background: linear-gradient(180deg, #ffe072, #ffd23f); color: #1a1330; }
.rw-need .rw-need-go:disabled { opacity: 0.6; }
.rw-need .rw-need-no { background: rgba(255,255,255,0.1); color: #f3f5f8; box-shadow: inset 0 0 0 1px rgba(255,255,255,0.14); }
@media (max-height: 300px) { .rw-need { top: calc(92px + env(safe-area-inset-top, 0px)); padding: 6px 10px; } .rw-need span { margin-bottom: 4px; } }
`;

/** handlers: onWatch() (the main button), onClose() (the X). */
export function createOfferCard(doc, handlers) {
  if (!doc || !doc.createElement || !doc.body) return null;
  let el = null, go = null, line = null;
  const stop = (b, fn) => {
    b.type = 'button';
    b.addEventListener('pointerdown', (e) => e.stopPropagation()); // never a camera drag or a steer underneath
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
  };
  return {
    isOpen: () => !!el,
    /** o: { role, title, text, button } */
    show(o) {
      this.hide();
      if (!doc.getElementById('rw-need-style')) {
        const st = doc.createElement('style');
        st.id = 'rw-need-style';
        st.textContent = CSS;
        doc.head.appendChild(st);
      }
      el = doc.createElement('div');
      el.className = 'rw-need';
      el.dataset.role = o.role;
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-label', o.title);
      const h = doc.createElement('b');
      h.textContent = o.title;
      line = doc.createElement('span');
      line.textContent = o.text;
      const row = doc.createElement('div');
      go = doc.createElement('button');
      go.className = 'rw-need-go';
      go.dataset.role = 'need-watch';
      go.textContent = o.button;
      const no = doc.createElement('button');
      no.className = 'rw-need-no';
      no.dataset.role = 'need-close';
      no.textContent = '✕';
      no.setAttribute('aria-label', 'No thanks');
      stop(go, () => { if (!go.disabled) handlers.onWatch(); });
      stop(no, () => handlers.onClose());
      row.appendChild(go);
      row.appendChild(no);
      el.appendChild(h);
      el.appendChild(line);
      el.appendChild(row);
      doc.body.appendChild(el);
    },
    /** While the video loads or plays, and after one that gave nothing. */
    busy(text, disabled) {
      if (!el) return;
      if (text) line.textContent = text;
      go.disabled = !!disabled;
    },
    hide() {
      if (el) el.remove();
      el = null;
    },
  };
}
