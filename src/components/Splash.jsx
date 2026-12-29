import { useMemo } from 'react'

const DAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

// Vài câu nhắc ngắn, đổi ngẫu nhiên mỗi lần mở
const LINES = [
  'Một tuần tốt bắt đầu từ việc nhỏ nhất hôm nay.',
  'Làm ít hơn, nhưng làm cho xong.',
  'Việc quan trọng trước, việc gấp sau.',
  'Lên kế hoạch là để bớt lo, không phải để kín lịch.',
  'Mỗi ô đã tick là một lời hứa đã giữ.',
  'Chậm mà đều vẫn hơn nhanh rồi bỏ.',
  'Hôm nay chỉ cần tốt hơn hôm qua một chút.',
]

function greeting(h) {
  if (h < 5) return 'Khuya rồi'
  if (h < 11) return 'Chào buổi sáng'
  if (h < 14) return 'Chào buổi trưa'
  if (h < 18) return 'Chào buổi chiều'
  return 'Chào buổi tối'
}

/**
 * Màn hình chờ lúc mở app: 7 ô (7 ngày trong tuần) lần lượt sáng lên,
 * ô hôm nay màu đỏ và nhịp nhẹ; dưới là tên app, lời chào và một câu nhắc.
 */
export default function Splash() {
  const now = new Date()
  const todayIdx = (now.getDay() + 6) % 7            // 0 = Thứ 2
  const line = useMemo(() => LINES[Math.floor(Math.random() * LINES.length)], [])

  return (
    <div className="sp" role="status" aria-label="Đang mở WeekBoard">
      <style>{CSS}</style>
      <div className="sp-week" aria-hidden>
        {DAYS.map((d, i) => (
          <div key={d} className={`sp-day ${i === todayIdx ? 'today' : ''} ${i < todayIdx ? 'past' : ''}`}
               style={{ animationDelay: `${i * 90}ms` }}>
            <span>{d}</span>
          </div>
        ))}
      </div>
      <div className="sp-word">Week<span>Board</span></div>
      <div className="sp-hello">{greeting(now.getHours())} 👋</div>
      <div className="sp-line">{line}</div>
    </div>
  )
}

const CSS = `
.sp{position:fixed;inset:0;z-index:100;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;background:var(--paper,#f4f5f3);color:var(--ink,#1b1d1c);text-align:center;font-family:var(--font,system-ui)}
.sp-week{display:flex;gap:8px;margin-bottom:10px}
.sp-day{width:34px;height:44px;border-radius:10px;background:var(--rule-soft,rgba(0,0,0,.06));display:grid;place-items:end center;padding-bottom:6px;box-sizing:border-box;opacity:0;transform:translateY(10px) scale(.9);animation:sp-in .45s cubic-bezier(.2,.8,.2,1.2) forwards}
.sp-day span{font-size:10px;font-weight:700;opacity:.45}
.sp-day.past{background:color-mix(in srgb,var(--pine,#2f6b56) 22%,transparent)}
.sp-day.past span{opacity:.7}
.sp-day.today{background:var(--danger,#e5534b);color:#fff;animation:sp-in .45s cubic-bezier(.2,.8,.2,1.2) forwards,sp-beat 1.4s ease-in-out .9s infinite}
.sp-day.today span{opacity:1}
.sp-word{font-size:30px;font-weight:800;letter-spacing:-.03em;opacity:0;animation:sp-fade .5s ease .55s forwards}
.sp-word span{opacity:.4}
.sp-hello{font-size:15px;font-weight:600;opacity:0;animation:sp-fade .5s ease .75s forwards}
.sp-line{max-width:280px;font-size:13px;line-height:1.5;opacity:0;animation:sp-fade-dim .5s ease .9s forwards}
@keyframes sp-in{to{opacity:1;transform:none}}
@keyframes sp-beat{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}
@keyframes sp-fade{to{opacity:1}}
@keyframes sp-fade-dim{to{opacity:.55}}
@media (prefers-reduced-motion:reduce){.sp *{animation:none!important;opacity:1!important;transform:none!important}.sp-line{opacity:.55!important}}
`
