/**
 * Logic thuần cho màn hình "Hôm nay" (timeline + bong bóng việc trễ).
 * Tách riêng khỏi component để dễ kiểm thử.
 */

export const toMin = (t) => {
  if (!t) return null
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

export const pad = (n) => String(n).padStart(2, '0')
export const hhmm = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`

/** Session cuối ngày (không có session nào sau nó) được tính kéo dài bao lâu. */
export const LAST_SESSION_MIN = 60

/**
 * Phân loại việc của hôm nay.
 * App không lưu giờ kết thúc, nên một session được coi là kéo dài
 * tới khi session kế tiếp bắt đầu (session cuối: LAST_SESSION_MIN phút).
 *
 * _state:
 *   done      đã xong
 *   upcoming  chưa tới giờ
 *   current   đang diễn ra
 *   late      đã hết thời gian mà chưa xong
 *   open      không đặt giờ, chưa xong
 */
export function classify(items, nowMin) {
  const timed = items
    .filter((i) => i.start_time)
    .map((i) => ({ ...i, _s: toMin(i.start_time) }))
    .sort((a, b) => a._s - b._s)

  for (const i of timed) {
    const next = timed.find((x) => x._s > i._s)
    i._e = next ? next._s : i._s + LAST_SESSION_MIN
    i._state = i.done ? 'done'
      : nowMin < i._s ? 'upcoming'
      : nowMin < i._e ? 'current'
      : 'late'
  }

  const untimed = items
    .filter((i) => !i.start_time)
    .map((i) => ({ ...i, _state: i.done ? 'done' : 'open' }))

  return { timed, untimed }
}

/** Chữ hiện trong bong bóng: chữ cái đầu của 2 từ đầu. */
export function initials(title = '') {
  const words = title.trim().split(/\s+/).filter(Boolean)
  const first = (w) => Array.from(w)[0] ?? ''
  if (words.length === 0) return '?'
  if (words.length === 1) return Array.from(words[0]).slice(0, 2).join('').toUpperCase()
  return (first(words[0]) + first(words[1])).toUpperCase()
}

/**
 * id kéo thả có tiền tố để không trùng nhau giữa các nơi cùng hiện một việc:
 *   tl:<id>  thẻ trên timeline   bb:<id>  bong bóng
 * id của stuff là UUID (không có dấu ":") nên tách an toàn.
 */
export function stripDragId(id) {
  const s = String(id)
  const i = s.indexOf(':')
  return i >= 0 ? s.slice(i + 1) : s
}

/**
 * Chỗ thả → ngày/giờ mới.
 *   slot@1400   hôm nay lúc 14:00
 *   slot@none   hôm nay, bỏ giờ
 *   yyyy-MM-dd  ô ngày (lưới tuần, "Ngày mai")
 * time === undefined nghĩa là giữ nguyên giờ cũ.
 */
export function parseDrop(overId, todayIso) {
  const s = String(overId)
  if (s.startsWith('slot@')) {
    const v = s.slice(5)
    return { date: todayIso, time: v === 'none' ? null : `${v.slice(0, 2)}:${v.slice(2, 4)}` }
  }
  return { date: s, time: undefined }
}
