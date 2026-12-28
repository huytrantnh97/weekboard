import { useEffect, useRef, useState } from 'react'

const TRIGGER = 72      // kéo quá bao nhiêu px thì làm mới
const MAX = 110         // vòng tròn chỉ trượt xuống tối đa chừng này

/**
 * Kéo xuống ở ĐẦU trang để làm mới.
 *
 * Viết lại để không tranh cuộn với trang:
 *  - Mọi listener đều "passive" → trình duyệt cuộn ngay, không phải chờ JavaScript.
 *  - Không dịch chuyển (transform) nội dung trang — chỉ một vòng tròn nhỏ trượt
 *    xuống. Dịch nội dung vừa làm giật, vừa làm hỏng các lớp position:fixed
 *    (menu, tấm ghi chú, nút + nổi).
 *  - Chỉ bắt đầu khi trang đang ở đúng đỉnh, ngón tay đặt ngoài các tấm/hộp thoại
 *    và ngoài khung có cuộn riêng, và vuốt rõ ràng theo chiều dọc xuống dưới.
 */
export default function PullToRefresh({ onRefresh, children }) {
  const [pull, setPull] = useState(0)
  const [busy, setBusy] = useState(false)
  const start = useRef(null)
  const pullRef = useRef(0)
  const busyRef = useRef(false)

  useEffect(() => {
    const onStart = (e) => {
      if (busyRef.current || e.touches.length !== 1) return
      if (window.scrollY > 0) return
      const t = e.target
      if (t?.closest?.('.tv-sheet, .sm-sheet, .modal, [role="dialog"], .tv-scroll, textarea, input, select')) return
      if (document.body.style.overflow === 'hidden') return   // đang mở toàn màn hình (nhật ký…)
      start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    }
    const onMove = (e) => {
      const s = start.current
      if (!s) return
      const dy = e.touches[0].clientY - s.y
      const dx = e.touches[0].clientX - s.x
      // Vuốt ngang (đổi ngày) hoặc vuốt lên → không phải kéo làm mới
      if (dy <= 0 || Math.abs(dx) > dy || window.scrollY > 0) {
        start.current = null
        if (pullRef.current) { pullRef.current = 0; setPull(0) }
        return
      }
      const v = Math.min(MAX, dy * 0.5)
      pullRef.current = v
      setPull(v)
    }
    const onEnd = async () => {
      const v = pullRef.current
      start.current = null
      pullRef.current = 0
      if (v >= TRIGGER * 0.5 + 20 && !busyRef.current) {
        busyRef.current = true
        setBusy(true)
        setPull(48)
        try { await onRefresh?.() } finally {
          busyRef.current = false
          setBusy(false)
          setPull(0)
        }
      } else {
        setPull(0)
      }
    }

    const opts = { passive: true }
    window.addEventListener('touchstart', onStart, opts)
    window.addEventListener('touchmove', onMove, opts)
    window.addEventListener('touchend', onEnd, opts)
    window.addEventListener('touchcancel', onEnd, opts)
    return () => {
      window.removeEventListener('touchstart', onStart, opts)
      window.removeEventListener('touchmove', onMove, opts)
      window.removeEventListener('touchend', onEnd, opts)
      window.removeEventListener('touchcancel', onEnd, opts)
    }
  }, [onRefresh])

  const ready = pull >= TRIGGER * 0.5 + 20
  return (
    <>
      <style>{CSS}</style>
      <div className="ptr" aria-hidden={!busy}
           style={{
             transform: `translate(-50%, ${pull - 52}px)`,
             opacity: pull > 4 || busy ? 1 : 0,
             transition: start.current ? 'none' : 'transform .2s ease, opacity .2s ease',
           }}>
        <span className={`ptr-ring ${busy ? 'spin' : ''}`}
              style={busy ? undefined : { transform: `rotate(${pull * 3}deg)`, opacity: ready ? 1 : 0.5 }} />
      </div>
      {children}
    </>
  )
}

const CSS = `
.ptr{position:fixed;top:calc(env(safe-area-inset-top) + 4px);left:50%;z-index:90;width:40px;height:40px;border-radius:50%;background:var(--paper,#fff);box-shadow:0 4px 14px rgba(0,0,0,.18);display:grid;place-items:center;pointer-events:none}
.ptr-ring{width:20px;height:20px;border-radius:50%;border:2.5px solid var(--rule,#ccc);border-top-color:var(--danger,#e5534b)}
.ptr-ring.spin{animation:ptr-spin .7s linear infinite}
@keyframes ptr-spin{to{transform:rotate(360deg)}}
html,body{overscroll-behavior-y:none}
`
