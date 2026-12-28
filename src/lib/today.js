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

/** Thời lượng mặc định (phút) khi stuff chưa có duration_min. */
export const DEFAULT_DURATION = 30

export const durationOf = (i) => Number(i?.duration_min) > 0 ? Number(i.duration_min) : DEFAULT_DURATION

/**
 * Phân loại việc của hôm nay. Session kéo dài từ start_time tới
 * start_time + duration_min (mặc định 30 phút).
 *
 * _state:
 *   done      đã xong
 *   upcoming  chưa tới giờ
 *   current   đang diễn ra
 *   late      đã hết thời gian mà chưa xong  → thành bong bóng
 *   open      không đặt giờ, chưa xong
 */
export function classify(items, nowMin) {
  const timed = items
    .filter((i) => i.start_time)
    .map((i) => {
      const s = toMin(i.start_time)
      const e = s + durationOf(i)
      const state = i.done ? 'done'
        : nowMin < s ? 'upcoming'
        : nowMin < e ? 'current'
        : 'late'
      return { ...i, _s: s, _e: e, _state: state }
    })
    .sort((a, b) => a._s - b._s)

  const untimed = items
    .filter((i) => !i.start_time)
    .map((i) => ({ ...i, _state: i.done ? 'done' : 'open' }))

  return { timed, untimed }
}

/**
 * Xếp các session chồng giờ thành nhiều làn song song (giống lịch Google).
 * Trả về { [key]: { lane, lanes } }.
 */
export function layoutLanes(items) {
  const sorted = [...items].sort((a, b) => a._s - b._s || b._e - a._e)
  const out = {}
  let cluster = []
  let clusterEnd = -1
  let laneEnds = []
  const flush = () => {
    for (const it of cluster) out[it.key].lanes = laneEnds.length
    cluster = []; laneEnds = []; clusterEnd = -1
  }
  for (const it of sorted) {
    if (cluster.length && it._s >= clusterEnd) flush()
    let lane = laneEnds.findIndex((e) => e <= it._s)
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(it._e) } else laneEnds[lane] = it._e
    out[it.key] = { lane, lanes: 1 }
    cluster.push(it)
    clusterEnd = Math.max(clusterEnd, it._e)
  }
  if (cluster.length) flush()
  return out
}

export const floor15 = (m) => Math.floor(m / 15) * 15
export const ceil15 = (m) => Math.ceil(m / 15) * 15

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
 *   slot@2026-12-30@1415   ngày đó lúc 14:15 (timeline của một ngày bất kỳ)
 *   slot@1415              hôm nay lúc 14:15 (dạng cũ)
 *   slot@none              hôm nay, bỏ giờ
 *   yyyy-MM-dd             ô ngày (agenda tuần)
 * time === undefined nghĩa là giữ nguyên giờ cũ.
 */
export function parseDrop(overId, todayIso) {
  const s = String(overId)
  if (s.startsWith('slot@')) {
    const parts = s.slice(5).split('@')
    const date = parts.length === 2 ? parts[0] : todayIso
    const v = parts[parts.length - 1]
    return { date, time: v === 'none' ? null : `${v.slice(0, 2)}:${v.slice(2, 4)}` }
  }
  return { date: s, time: undefined }
}
