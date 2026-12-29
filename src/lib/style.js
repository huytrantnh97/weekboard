/**
 * Style thống nhất cho toàn app: một font, một thang cỡ chữ, một kiểu bo góc,
 * một kích thước nút / ô nhập. Nạp một lần trong App.jsx.
 *
 * Giống theme.js: CSS được nhét vào <head> từ đây để không phải sửa index.css.
 * Selector dùng "html body …" để đè lên style cũ trong index.css.
 */

const FONT_URL = 'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap'

const CSS = `
:root {
  --font: 'Be Vietnam Pro', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  --r-sm: 10px;
  --r-md: 14px;
  --r-lg: 20px;
  --fs-xs: 11px;
  --fs-sm: 13px;
  --fs-md: 15px;
  --fs-lg: 18px;
  --fs-xl: 28px;
}

html body {
  font-family: var(--font);
  font-size: var(--fs-md);
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  -webkit-text-size-adjust: 100%;
  -webkit-tap-highlight-color: transparent;
}
html body button,
html body input,
html body select,
html body textarea { font-family: inherit; }

/* Thang chữ */
html body h1 { font-size: var(--fs-xl); font-weight: 700; letter-spacing: -0.02em; line-height: 1.15; margin: 0; }
html body h2 { font-size: var(--fs-lg); font-weight: 600; letter-spacing: -0.01em; line-height: 1.3; margin: 0; }
html body .eyebrow { font-size: var(--fs-xs); font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.6; }
html body .card-meta { font-size: var(--fs-sm); line-height: 1.4; }
html body .empty { font-size: var(--fs-sm); opacity: 0.5; }

/* Nút: cùng chiều cao, bo góc, độ đậm */
html body .btn {
  font-size: 14px; font-weight: 500;
  min-height: 40px; padding: 8px 14px;
  border-radius: var(--r-sm);
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  line-height: 1.2;
}
html body .btn.icon-btn { min-width: 40px; padding: 8px; }
html body .btn.sm { min-height: 32px; }

/* Ô nhập: cùng kiểu; điện thoại dùng 16px để iPhone không tự phóng to */
html body .field {
  font-size: var(--fs-md);
  border-radius: var(--r-sm);
  min-height: 42px;
  padding: 9px 12px;
  box-sizing: border-box;
}
html body textarea.field { min-height: 0; line-height: 1.5; }
@media (max-width: 759px) { html body .field { font-size: 16px; } }

/* Bề mặt */
html body .card,
html body .panel,
html body .pool,
html body .day { border-radius: var(--r-md); }
html body .modal { border-radius: var(--r-lg); }

/* Mục trên trang chính */
html body .section { margin-top: 28px; }
html body .section-head { display: flex; align-items: baseline; gap: 10px; }
html body .section-head .count { font-size: var(--fs-sm); opacity: 0.45; font-variant-numeric: tabular-nums; }

/* Chip chia sẻ / chip chung */
html body .share-chip {
  display: inline-flex; align-items: center; gap: 6px;
  font-size: var(--fs-sm); padding: 4px 6px 4px 12px; min-height: 32px;
  border-radius: 99px; background: var(--rule-soft);
}
html body .share-chip button {
  width: 24px; height: 24px; border-radius: 50%; border: none;
  background: transparent; color: inherit; cursor: pointer; font-size: 15px;
}

/* Viền focus rõ ràng khi dùng bàn phím */
html body :focus-visible { outline: 2px solid var(--pine, #2f6b56); outline-offset: 2px; }
`

let done = false

export function applyStyle() {
  if (done || typeof document === 'undefined') return
  done = true
  for (const href of ['https://fonts.googleapis.com', 'https://fonts.gstatic.com']) {
    const l = document.createElement('link')
    l.rel = 'preconnect'; l.href = href
    if (href.includes('gstatic')) l.crossOrigin = ''
    document.head.appendChild(l)
  }
  const font = document.createElement('link')
  font.rel = 'stylesheet'; font.href = FONT_URL
  document.head.appendChild(font)
  const el = document.createElement('style')
  el.id = 'weekboard-style'
  el.textContent = CSS
  document.head.appendChild(el)
}

applyStyle()
