import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { getTheme, applyTheme } from '../lib/theme'
import { LogoutIcon, PlanIcon, CheckIcon, LibraryIcon, ReflectIcon } from './Icons'

/**
 * Nút ☰ duy nhất gom mọi lối đi phụ: Lập kế hoạch tuần sau, Habits, Đã xong,
 * Resource, Reflect, đổi nền và đăng xuất.
 *   - Màn hình rộng: menu thả xuống.
 *   - Điện thoại: tấm trượt lên từ dưới, nút to, trong tầm ngón cái.
 * planAlert: hôm nay Chủ nhật mà chưa lập kế hoạch → chấm đỏ trên nút ☰.
 */
export default function SettingsMenu({
  onSignOut, onOpenPlanning, onOpenHabits, onOpenDone, onOpenResources, onOpenReflect,
  planAlert = false,
}) {
  const [open, setOpen] = useState(false)
  const [theme, setTheme] = useState(getTheme)
  const [wide, setWide] = useState(() => typeof window === 'undefined'
    || window.matchMedia('(min-width: 760px)').matches)
  const boxRef = useRef(null)

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 760px)')
    const on = () => setWide(mq.matches)
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [])

  // Menu thả xuống: đóng khi chạm ra ngoài hoặc nhấn Esc
  useEffect(() => {
    if (!open) return
    const onDown = (e) => {
      if (wide && !boxRef.current?.contains(e.target)) setOpen(false)
    }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, wide])

  const run = (fn) => () => { setOpen(false); fn?.() }
  const signOut = () => {
    setOpen(false)
    if (confirm('Đăng xuất khỏi WeekBoard?')) onSignOut?.()
  }

  const items = [
    onOpenPlanning && { icon: <PlanIcon />, label: 'Lập kế hoạch tuần sau', fn: onOpenPlanning, alert: planAlert },
    onOpenHabits && { icon: <HabitIcon />, label: 'Habits', fn: onOpenHabits },
    onOpenDone && { icon: <CheckIcon />, label: 'Đã xong', fn: onOpenDone },
    onOpenResources && { icon: <LibraryIcon />, label: 'Resource', fn: onOpenResources },
    onOpenReflect && { icon: <ReflectIcon />, label: 'Reflect tuần', fn: onOpenReflect },
  ].filter(Boolean)

  const body = (
    <div className="sm-body">
      {items.map((it) => (
        <button key={it.label} type="button" className="sm-item" onClick={run(it.fn)}>
          <span className="sm-ic">{it.icon}</span>
          <span>{it.label}</span>
          {it.alert && <span className="sm-badge">Chưa lập</span>}
        </button>
      ))}

      <div className="sm-sep" />
      <div className="eyebrow" style={{ margin: '2px 4px 6px' }}>Nền</div>
      <div style={{ display: 'flex', gap: 6 }}>
        <button type="button" className={`btn ${theme === 'light' ? 'primary' : ''}`}
                style={{ flex: 1, minHeight: 44 }} onClick={() => setTheme(applyTheme('light'))}>
          Sáng
        </button>
        <button type="button" className={`btn ${theme === 'night' ? 'primary' : ''}`}
                style={{ flex: 1, minHeight: 44 }} onClick={() => setTheme(applyTheme('night'))}>
          Đêm sao
        </button>
      </div>

      <div className="sm-sep" />
      <button type="button" className="sm-item danger" onClick={signOut}>
        <span className="sm-ic"><LogoutIcon /></span>
        <span>Đăng xuất</span>
      </button>
    </div>
  )

  return (
    <span ref={boxRef} style={{ position: 'relative', display: 'inline-flex' }}>
      <style>{CSS}</style>
      <button type="button" className="tv-iconbtn" title="Menu" aria-label="Menu"
              aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <MenuIcon />
        {planAlert && <i className="sm-dot" />}
      </button>

      {open && wide && <div role="menu" className="sm-drop">{body}</div>}

      {/* Gắn thẳng vào <body>: nếu nằm trong thanh trên cùng, trình duyệt điện thoại
          sẽ "nhốt" tấm menu trong thanh đó và không bấm được */}
      {open && !wide && createPortal(
        <div className="sm-sheet-bg" onClick={() => setOpen(false)}>
          <style>{CSS}</style>
          <div role="menu" className="sm-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sm-grabber" />
            {body}
          </div>
        </div>,
        document.body,
      )}
    </span>
  )
}

function MenuIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
         strokeWidth="2" strokeLinecap="round">
      <path d="M4 8h16M4 16h10" />
    </svg>
  )
}

function HabitIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
         strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" />
      <path d="M4 3.5V8h4.5" />
      <path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" />
      <path d="M20 20.5V16h-4.5" />
    </svg>
  )
}

// Dùng biến màu của theme nên tự đổi theo nền sáng/tối.
const CSS = `
.tv-iconbtn{position:relative;width:44px;height:44px;border-radius:12px;border:none;background:transparent;color:var(--ink);display:grid;place-items:center;cursor:pointer}
.sm-dot{position:absolute;top:9px;right:8px;width:8px;height:8px;border-radius:50%;background:var(--danger,#e5534b);box-shadow:0 0 0 2px var(--paper,#fff)}
.sm-drop{position:absolute;top:calc(100% + 6px);left:0;z-index:60;min-width:250px;padding:8px;background:var(--paper,var(--surface));color:var(--ink);border:1px solid var(--rule);border-radius:16px;box-shadow:0 14px 36px rgba(0,0,0,.18)}
.sm-sheet-bg{position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.35);display:flex;align-items:flex-end}
.sm-sheet{width:100%;background:var(--paper,var(--surface));color:var(--ink);border-radius:20px 20px 0 0;padding:8px 14px calc(16px + env(safe-area-inset-bottom));box-shadow:0 -10px 30px rgba(0,0,0,.25);animation:sm-up .22s ease-out}
.sm-grabber{width:40px;height:5px;border-radius:3px;background:var(--rule);margin:0 auto 10px}
@keyframes sm-up{from{transform:translateY(40px);opacity:.4}to{transform:none;opacity:1}}
.sm-body{display:grid;gap:2px}
.sm-item{font:inherit;font-size:15px;display:flex;align-items:center;gap:12px;width:100%;min-height:48px;padding:0 10px;border:none;border-radius:12px;background:none;color:var(--ink);cursor:pointer;text-align:left}
.sm-item:hover,.sm-item:active{background:var(--rule-soft)}
.sm-item.danger{color:var(--danger,#e5534b)}
.sm-ic{width:22px;display:grid;place-items:center;opacity:.8}
.sm-badge{margin-left:auto;font-size:11px;font-weight:700;color:#fff;background:var(--danger,#e5534b);padding:2px 8px;border-radius:99px}
.sm-sep{height:1px;background:var(--rule-soft);margin:6px 4px}
@media (prefers-reduced-motion:reduce){.sm-sheet{animation:none}}
`
