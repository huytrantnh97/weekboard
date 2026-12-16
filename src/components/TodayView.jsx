import { useEffect, useMemo, useRef, useState } from 'react'
import { useDraggable, useDroppable } from '@dnd-kit/core'
import { format, getISODay } from 'date-fns'
import { DAY_LABEL, iso } from '../lib/dates'
import {
  classify, layoutLanes, durationOf, hhmm, initials, pad, floor15, ceil15,
} from '../lib/today'
import { PlusIcon } from './Icons'
import JournalModal from './JournalModal'

const ICON = { task: '', event: '◆', habit: '↻' }
const MAX_BUBBLES = 6
const HOUR_PX = 64                 // chiều cao 1 giờ trên timeline
const PX = HOUR_PX / 60            // px cho mỗi phút
const GUTTER = 48                  // cột nhãn giờ bên trái
const DURATIONS = [15, 30, 45, 60, 90, 120]

const STATE_LABEL = {
  current: 'Đang diễn ra',
  upcoming: 'Sắp tới',
  late: 'Đã qua giờ',
  overdue: 'Quá hạn',
  done: 'Đã xong',
  open: 'Không đặt giờ',
}

/** Giờ hiện tại, tự cập nhật mỗi 30 giây để session tự chuyển trạng thái. */
function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000)
    return () => clearInterval(id)
  }, [])
  return now
}

/** true khi màn hình đủ rộng để hiện 2 cột (khớp với @media trong CSS). */
function useWide() {
  const q = '(min-width: 760px)'
  const [wide, setWide] = useState(() => typeof window === 'undefined' || window.matchMedia(q).matches)
  useEffect(() => {
    const mq = window.matchMedia(q)
    const on = () => setWide(mq.matches)
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [])
  return wide
}

const durText = (m) => (m < 60 ? `${m} phút` : m % 60 ? `${Math.floor(m / 60)}g${pad(m % 60)}` : `${m / 60} giờ`)

/**
 * Màn hình chính "Hôm nay":
 *   Cột 1 — timeline các session hôm nay (cao theo thời lượng). Kéo trên
 *           chỗ trống để tạo session mới. Góc trên bên phải: bong bóng việc đã
 *           qua giờ chưa xong (kéo thả để dời lịch), nút lịch tuần, nút thêm.
 *   Cột 2 — ghi chú của session đang chọn (mặc định: session đang diễn ra).
 *
 * Kéo thả session/bong bóng dùng DndContext của Dashboard.
 */
export default function TodayView({
  today, items, overdue = [], weekView,
  onToggle, onEdit, onAdd, onCreate, onSaveNote, onSetDuration,
  journalByDate = {}, onJournalChange,
}) {
  const now = useNow()
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const [weekOpen, setWeekOpen] = useState(false)
  const [selKey, setSelKey] = useState(null)
  const [showAllBubbles, setShowAllBubbles] = useState(false)
  const [journalOpen, setJournalOpen] = useState(false)
  // Màn hình hẹp (điện thoại dọc): không có cột ghi chú bên cạnh, bấm vào
  // session/vòng tròn thì ghi chú trượt lên từ dưới.
  const wide = useWide()
  const [sheetOpen, setSheetOpen] = useState(false)
  const pick = (key) => { setSelKey(key); if (!wide) setSheetOpen(true) }

  const { timed, untimed } = useMemo(() => classify(items, nowMin), [items, nowMin])

  // Bong bóng = việc cần xếp vào timeline:
  //   đỏ  — hết thời lượng mà chưa xong (mọi loại), hoặc quá hạn từ ngày trước
  //   xanh — việc hôm nay chưa đặt giờ
  const onTimeline = timed.filter((i) => i._state !== 'late')
  const bubbles = [
    ...timed.filter((i) => i._state === 'late'),
    ...overdue.map((s) => ({ ...s, key: `od-${s.id}`, _state: 'overdue' })),
    ...untimed.filter((i) => !i.done),
  ]

  const current = onTimeline.find((i) => i._state === 'current')
  const next = onTimeline.find((i) => i._state === 'upcoming')
  const all = [...onTimeline, ...bubbles]
  const selected = (selKey && all.find((i) => i.key === selKey)) || current || null

  // Khung giờ hiển thị: tối thiểu 7:00–23:00, nới theo session và giờ hiện tại
  const startH = Math.min(7, Math.floor(nowMin / 60), ...onTimeline.map((i) => Math.floor(i._s / 60)))
  const endH = Math.min(24, Math.max(23, Math.ceil((nowMin + 60) / 60),
    ...onTimeline.map((i) => Math.ceil(i._e / 60))))

  const journalButton = (
    <button type="button" className="btn ghost" onClick={() => setJournalOpen(true)}>
      Nhật ký hôm nay{journalByDate[iso(today)] ? ' •' : ''}
    </button>
  )

  const shownBubbles = showAllBubbles ? bubbles : bubbles.slice(0, MAX_BUBBLES)
  const hiddenCount = bubbles.length - shownBubbles.length

  return (
    <div id="today-view" className={`tv-grid ${weekOpen ? 'week' : ''}`}>
      <style>{CSS}</style>

      <section className="tv-col">
        <div className="tv-head">
          <div>
            <div className="eyebrow">{DAY_LABEL[getISODay(today)]} · {format(today, 'd/M')}</div>
            <h2 style={{ margin: 0 }}>{weekOpen ? 'Lịch cả tuần' : 'Hôm nay'}</h2>
          </div>

          <div className="tv-tools">
            {bubbles.length > 0 && (
              <div className="tv-bubbles" aria-label="Việc đã qua giờ chưa xong">
                {shownBubbles.map((b, i) => (
                  <Bubble key={b.key} item={b} index={i}
                          selected={!weekOpen && selected?.key === b.key}
                          onSelect={() => { setWeekOpen(false); pick(b.key) }} />
                ))}
                {hiddenCount > 0 && (
                  <button type="button" className="tv-bubble more"
                          title="Hiện tất cả" onClick={() => setShowAllBubbles(true)}>
                    +{hiddenCount}
                  </button>
                )}
              </div>
            )}
            <button type="button" className={`btn icon-btn ${weekOpen ? 'primary' : 'ghost'}`}
                    title={weekOpen ? 'Về timeline hôm nay' : 'Xem lịch cả tuần'}
                    aria-label={weekOpen ? 'Về timeline hôm nay' : 'Xem lịch cả tuần'}
                    onClick={() => setWeekOpen((v) => !v)}>
              <CalendarIcon />
            </button>
            {!wide && (
              <button type="button" className="btn ghost icon-btn" title="Nhật ký hôm nay"
                      aria-label="Nhật ký hôm nay" onClick={() => setJournalOpen(true)}>
                <JournalIcon />
              </button>
            )}
            <button type="button" className="btn icon-btn" title="Thêm session"
                    aria-label="Thêm session" onClick={onAdd}>
              <PlusIcon />
            </button>
          </div>
        </div>

        {weekOpen ? weekView : (
            <TimeGrid startH={startH} endH={endH} nowMin={nowMin}
                      sessions={onTimeline} selKey={selected?.key}
                      onSelect={pick} onToggle={onToggle} onEdit={onEdit}
                      onCreate={onCreate} />
        )}
      </section>

      {!weekOpen && wide && (
        <section className="tv-col tv-notes">
          {selected ? (
            <NotePanel key={selected.key} item={selected}
                       isCurrent={selected.key === current?.key}
                       onToggle={onToggle} onEdit={onEdit} onSave={onSaveNote}
                       onSetDuration={onSetDuration} headerRight={journalButton} />
          ) : (
            <div className="tv-placeholder">
              <div className="tv-panel-head">
                <h2 style={{ margin: 0, flex: 1 }}>Không có session nào đang diễn ra</h2>
                {journalButton}
              </div>
              {next && (
                <button type="button" className="btn" onClick={() => setSelKey(next.key)}>
                  Tiếp theo · {next.start_time.slice(0, 5)} {next.title}
                </button>
              )}
              <p className="card-meta" style={{ margin: 0 }}>
                Bấm vào một session hoặc vòng tròn để xem và ghi chú.
              </p>
            </div>
          )}
        </section>
      )}

      {!wide && sheetOpen && selected && (
        <div className="tv-sheet-bg" onClick={() => setSheetOpen(false)}>
          <div className="tv-sheet" role="dialog" aria-label={selected.title}
               onClick={(e) => e.stopPropagation()}>
            <NotePanel key={selected.key} item={selected}
                       isCurrent={selected.key === current?.key}
                       onToggle={onToggle} onSave={onSaveNote} onSetDuration={onSetDuration}
                       onEdit={(it) => { setSheetOpen(false); onEdit(it) }}
                       headerRight={(
                         <button type="button" className="btn ghost" aria-label="Đóng"
                                 onClick={() => setSheetOpen(false)}>Đóng</button>
                       )} />
          </div>
        </div>
      )}

      {journalOpen && (
        <JournalModal
          date={today}
          initialContent={journalByDate[iso(today)] ?? ''}
          onClose={() => setJournalOpen(false)}
          onSaved={() => onJournalChange?.()}
        />
      )}
    </div>
  )
}

/* ------------------------------- TIME GRID ------------------------------ */

/**
 * Lưới giờ: session đặt tuyệt đối theo giờ bắt đầu, cao theo thời lượng.
 * Mỗi 15 phút là một chỗ thả (slot@HHMM) cho kéo thả session/bong bóng.
 * Kéo trên chỗ trống (chuột: kéo ngay; cảm ứng: giữ ~0,35s rồi kéo) để
 * vẽ một session mới; bấm/chạm nhanh = session 30 phút tại đó.
 */
function TimeGrid({ startH, endH, nowMin, sessions, selKey, onSelect, onToggle, onEdit, onCreate }) {
  const scrollRef = useRef(null)
  const gridRef = useRef(null)
  const press = useRef(null)          // thao tác đang diễn ra trên lưới
  const [draft, setDraft] = useState(null)   // { a, b, phase: 'drag' | 'name' }

  const base = startH * 60
  const total = (endH - startH) * 60
  const y = (m) => (m - base) * PX
  const minAt = (clientY) => {
    const r = gridRef.current.getBoundingClientRect()
    return Math.max(base, Math.min(base + total, base + (clientY - r.top) / PX))
  }

  // Mở trang: cuộn timeline tới quanh giờ hiện tại
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = Math.max(0, y(nowMin) - 90)
  }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  // Khi đang vẽ bằng cảm ứng: chặn cuộn trang (cần listener passive:false)
  useEffect(() => {
    const el = gridRef.current
    if (!el) return
    const block = (e) => { if (press.current?.drawing) e.preventDefault() }
    el.addEventListener('touchmove', block, { passive: false })
    return () => el.removeEventListener('touchmove', block)
  }, [])

  const startDraw = (m) => {
    press.current.drawing = true
    setDraft({ a: floor15(m), b: floor15(m) + 15, phase: 'drag' })
  }

  const onPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return
    if (e.target.closest('.tv-block, .tv-quick')) return
    // Đang đặt tên một session mới mà chạm ra ngoài → huỷ, không tạo thêm
    if (draft?.phase === 'name') { setDraft(null); return }
    const m = minAt(e.clientY)
    press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, m, drawing: false, timer: null }
    if (e.pointerType === 'mouse') {
      e.currentTarget.setPointerCapture(e.pointerId)
      startDraw(m)
    } else {
      press.current.timer = setTimeout(() => {
        if (!press.current) return
        startDraw(press.current.m)
        navigator.vibrate?.(10)
      }, 350)
    }
  }

  const onPointerMove = (e) => {
    const p = press.current
    if (!p || p.id !== e.pointerId) return
    if (!p.drawing) {
      // Ngón tay di chuyển trước khi giữ đủ lâu → người dùng đang cuộn
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) {
        clearTimeout(p.timer); press.current = null
      }
      return
    }
    const m = minAt(e.clientY)
    const a = floor15(Math.min(p.m, m))
    const b = Math.max(a + 15, ceil15(Math.max(p.m, m)))
    setDraft({ a, b, phase: 'drag' })
  }

  const onPointerUp = (e) => {
    const p = press.current
    if (!p || p.id !== e.pointerId) return
    clearTimeout(p.timer)
    press.current = null
    const moved = Math.abs(e.clientY - p.y) > 6
    setDraft((d) => {
      // Bấm/chạm nhanh (không kéo) → session mặc định 30 phút
      if (!d || !moved) return { a: floor15(p.m), b: floor15(p.m) + 30, phase: 'name' }
      return { ...d, phase: 'name' }
    })
  }

  const onPointerCancel = () => {
    if (press.current) clearTimeout(press.current.timer)
    if (press.current?.drawing) setDraft(null)
    press.current = null
  }

  const lanes = layoutLanes(sessions)
  const hours = []
  for (let hr = startH; hr < endH; hr++) hours.push(hr)
  const slots = []
  for (let m = base; m < base + total; m += 15) slots.push(m)

  return (
    <div ref={scrollRef} className="tv-scroll">
      <div ref={gridRef} className="tv-tgrid" style={{ height: total * PX }}
           onPointerDown={onPointerDown} onPointerMove={onPointerMove}
           onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}
           onContextMenu={(e) => e.preventDefault()}>

        {slots.map((m) => <SlotStrip key={m} min={m} top={y(m)} />)}

        {hours.map((hr) => (
          <div key={hr} className={`tv-hourline ${hr * 60 + 60 <= nowMin ? 'past' : ''}`}
               style={{ top: y(hr * 60) }}>
            <span>{pad(hr)}:00</span>
          </div>
        ))}

        {nowMin >= base && nowMin <= base + total && (
          <div className="tv-now" style={{ top: y(nowMin) }}><span>{hhmm(nowMin)}</span></div>
        )}

        {sessions.map((it) => (
          <Block key={it.key} item={it} top={y(it._s)} lane={lanes[it.key]}
                 selected={selKey === it.key} onSelect={onSelect}
                 onToggle={onToggle} onEdit={onEdit} />
        ))}

        {draft && (
          <QuickCreate draft={draft} top={y(draft.a)} height={(draft.b - draft.a) * PX}
                       onCancel={() => setDraft(null)}
                       onSubmit={async (title) => {
                         await onCreate({ title, start: draft.a, duration: draft.b - draft.a })
                         setDraft(null)
                       }} />
        )}
      </div>
    </div>
  )
}

function SlotStrip({ min, top }) {
  const { setNodeRef, isOver } = useDroppable({ id: `slot@${hhmm(min).replace(':', '')}` })
  return (
    <div ref={setNodeRef} className={`tv-strip ${isOver ? 'over' : ''}`}
         style={{ top, height: 15 * PX }}>
      {isOver && <span>{hhmm(min)}</span>}
    </div>
  )
}

function Block({ item, top, lane = { lane: 0, lanes: 1 }, selected, onSelect, onToggle, onEdit }) {
  const canDrag = item.type !== 'habit' && !item.done
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `tl:${item.id}`, disabled: !canDrag,
  })
  const dur = durationOf(item)
  const h = Math.max(22, dur * PX - 2)
  const w = `(100% - ${GUTTER + 4}px) / ${lane.lanes}`
  return (
    <div ref={setNodeRef} role="button" tabIndex={0}
         className={['tv-block', item._state, selected ? 'sel' : '', canDrag ? 'grab' : ''].join(' ')}
         style={{
           top, height: h,
           left: `calc(${GUTTER}px + ${w} * ${lane.lane})`,
           width: `calc(${w} - 3px)`,
           opacity: isDragging ? 0.35 : 1,
         }}
         title={`${item.start_time.slice(0, 5)}–${hhmm(item._e % 1440)} · ${item.title}`}
         onClick={() => onSelect(item.key)}
         onDoubleClick={() => onEdit(item)}
         onKeyDown={(e) => { if (e.key === 'Enter') onSelect(item.key) }}
         {...(canDrag ? { ...listeners, ...attributes } : {})}>
      <button type="button" className="tick" data-on={String(!!item.done)}
              aria-label={item.done ? 'Bỏ đánh dấu hoàn thành' : 'Đánh dấu hoàn thành'}
              onPointerDown={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); onToggle(item, !item.done) }} />
      <div className="tv-block-text">
        <div className="tv-title">
          {ICON[item.type] && <span aria-hidden className="tv-icon">{ICON[item.type]}</span>}
          {item.title}
        </div>
        {h >= 40 && (
          <div className="tv-sub">{item.start_time.slice(0, 5)}–{hhmm(item._e % 1440)}</div>
        )}
      </div>
      {item._state === 'current' && <span className="tv-badge">Đang diễn ra</span>}
    </div>
  )
}

function QuickCreate({ draft, top, height, onSubmit, onCancel }) {
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const naming = draft.phase === 'name'
  const submit = async (e) => {
    e.preventDefault()
    if (!title.trim() || busy) return
    setBusy(true)
    try { await onSubmit(title.trim()) } finally { setBusy(false) }
  }
  return (
    <>
      <div className="tv-ghost" style={{ top, height: Math.max(height, 14) }}>
        {hhmm(draft.a)}–{hhmm(draft.b)} · {durText(draft.b - draft.a)}
      </div>
      {naming && (
        <form className="tv-quick" style={{ top: top + Math.max(height, 14) + 4 }}
              onSubmit={submit}>
          <input className="field" autoFocus placeholder="Tên session…"
                 value={title} onChange={(e) => setTitle(e.target.value)}
                 onKeyDown={(e) => { if (e.key === 'Escape') onCancel() }} />
          <button type="submit" className="btn primary" disabled={busy || !title.trim()}
                  aria-label="Tạo session">✓</button>
          <button type="button" className="btn ghost" onClick={onCancel} aria-label="Huỷ">×</button>
        </form>
      )}
    </>
  )
}

/* -------------------------------- BUBBLE -------------------------------- */

function Bubble({ item, index, selected, onSelect }) {
  // Habit lỡ giờ không dời lịch được → bong bóng chỉ bấm để xem / đánh dấu xong
  const canDrag = item.type !== 'habit'
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `bb:${item.id}`, disabled: !canDrag,
  })
  const when = item._state === 'overdue' ? 'Quá hạn'
    : item._state === 'open' ? 'Hôm nay · chưa đặt giờ'
    : `Hôm nay ${item.start_time?.slice(0, 5) ?? ''} · đã qua giờ`
  return (
    <button ref={setNodeRef} type="button"
            className={[
              'tv-bubble',
              item._state === 'late' ? 'today' : '',
              item._state === 'open' ? 'untimed' : '',
              item.type === 'habit' ? 'habit' : '',
              selected ? 'sel' : '',
            ].join(' ')}
            style={{ animationDelay: `${(index % 5) * 0.4}s`, opacity: isDragging ? 0.3 : 1 }}
            title={`${item.title} · ${when}`} aria-label={`${item.title} · ${when}`}
            onClick={onSelect}
            {...(canDrag ? { ...listeners, ...attributes } : {})}>
      {initials(item.title)}
    </button>
  )
}

/* ------------------------------ NOTE PANEL ------------------------------ */

function NotePanel({ item, isCurrent, onToggle, onEdit, onSave, onSetDuration, headerRight }) {
  const [text, setText] = useState(item.note ?? '')
  const [status, setStatus] = useState('')       // '' | dirty | saving | saved | error
  const saved = useRef(item.note ?? '')
  const latest = useRef(text)
  const timer = useRef(null)
  const area = useRef(null)

  const save = async (v) => {
    if (v === saved.current) { setStatus((s) => (s === 'dirty' ? '' : s)); return }
    setStatus('saving')
    try {
      await onSave(item, v)
      saved.current = v
      setStatus('saved')
    } catch (e) {
      console.warn(e)
      setStatus('error')
    }
  }

  const change = (v) => {
    setText(v)
    latest.current = v
    setStatus('dirty')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => save(v), 900)
  }

  // Chuyển sang session khác khi chưa kịp tự lưu → lưu nốt
  useEffect(() => () => {
    clearTimeout(timer.current)
    if (latest.current !== saved.current) onSave(item, latest.current).catch(console.warn)
  }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  const addUpdate = () => {
    const n = new Date()
    const stamp = `${pad(n.getHours())}:${pad(n.getMinutes())} — `
    const v = text.trim() ? `${text.replace(/\s+$/, '')}\n${stamp}` : stamp
    change(v)
    requestAnimationFrame(() => {
      const el = area.current
      if (el) { el.focus(); el.setSelectionRange(v.length, v.length) }
    })
  }

  const state = item._state
  const dur = durationOf(item)
  const range = item.start_time
    ? `${item.start_time.slice(0, 5)}–${hhmm((item._e ?? 0) % 1440)}`
    : null
  const meta = [range, isCurrent ? STATE_LABEL.current : STATE_LABEL[state]]
    .filter(Boolean).join(' · ')
  const todayIso = iso(new Date())
  const deadlineLate = item.deadline && !item.done && item.deadline < todayIso
  const deadlineSoon = item.deadline && !item.done && item.deadline === todayIso

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div className="tv-panel-head">
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ margin: 0 }}>
            {ICON[item.type] && <span aria-hidden className="tv-icon">{ICON[item.type]}</span>}
            {item.title}
          </h2>
          <div className="card-meta"
               style={state === 'late' || state === 'overdue'
                 ? { color: 'var(--danger)', fontWeight: 600 } : undefined}>
            {meta}
          </div>
          {item.deadline && (
            <div className="card-meta"
                 style={deadlineLate || deadlineSoon ? { color: 'var(--danger)', fontWeight: 600 } : undefined}>
              {deadlineLate ? 'Trễ deadline' : 'Deadline'} {+item.deadline.slice(8, 10)}/{+item.deadline.slice(5, 7)}
              {deadlineSoon ? ' · hôm nay' : ''}
            </div>
          )}
        </div>
        {headerRight}
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button type="button" className={`btn ${item.done ? '' : 'primary'}`}
                onClick={() => onToggle(item, !item.done)}>
          {item.done ? 'Bỏ đánh dấu xong' : 'Đánh dấu xong'}
        </button>
        <button type="button" className="btn ghost" onClick={() => onEdit(item)}>
          {state === 'late' || state === 'overdue' ? 'Sửa / dời lịch' : 'Sửa'}
        </button>
        {item.link && (
          <a className="btn ghost" href={item.link} target="_blank" rel="noopener noreferrer"
             title={item.link}>Mở link ↗</a>
        )}
      </div>

      <div className="tv-durs">
        <span className="eyebrow" style={{ marginRight: 4 }}>Thời lượng</span>
        {DURATIONS.map((m) => (
          <button key={m} type="button" className={`tv-chip ${m === dur ? 'on' : ''}`}
                  onClick={() => m !== dur && onSetDuration?.(item, m)}>
            {durText(m)}
          </button>
        ))}
      </div>

      <textarea ref={area} className="field tv-note" rows={10}
                placeholder="Đang làm tới đâu, vướng gì, bước tiếp theo…"
                value={text}
                onChange={(e) => change(e.target.value)}
                onBlur={() => { clearTimeout(timer.current); save(latest.current) }} />

      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" className="btn ghost" onClick={addUpdate}>+ Cập nhật kèm giờ</button>
        <span className="card-meta" style={{ marginLeft: 'auto' }}>
          {status === 'saving' ? 'Đang lưu…'
            : status === 'saved' ? 'Đã lưu'
            : status === 'error' ? <span style={{ color: 'var(--danger)' }}>Lưu lỗi — thử lại</span>
            : ''}
        </span>
      </div>
      {item.type === 'habit' && (
        <span className="card-meta">Ghi chú và thời lượng dùng chung cho mọi lần của habit này.</span>
      )}
    </div>
  )
}

function JournalIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
         strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z" />
      <path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3M9 7h6M9 11h6" />
    </svg>
  )
}

function CalendarIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
         strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3.5" y="5" width="17" height="15" rx="2" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  )
}

/* --------------------------------- CSS ---------------------------------- */
// Dùng biến màu của theme (sáng/tối) nên tự đổi theo nền đêm.

const CSS = `
.tv-grid{--tv-accent:var(--accent,var(--pine,#2f6b56));display:grid;gap:16px;margin-top:10px;grid-template-columns:minmax(0,1fr)}
@media (min-width:760px){.tv-grid:not(.week){grid-template-columns:minmax(0,1.15fr) minmax(0,1fr)}}
.tv-col{background:var(--surface);border:1px solid var(--rule);border-radius:12px;padding:14px;min-width:0}
.tv-notes{align-self:start}
@media (min-width:760px){.tv-notes{position:sticky;top:12px}}
.tv-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px}
.tv-tools{margin-left:auto;display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.tv-bubbles{display:flex;gap:6px;flex-wrap:wrap;align-items:center;justify-content:flex-end;padding:4px 2px}
.tv-bubble{width:38px;height:38px;border-radius:50%;border:2px solid var(--danger);background:var(--surface);color:var(--danger);font-family:inherit;font-weight:700;font-size:12px;letter-spacing:.02em;display:grid;place-items:center;padding:0;cursor:grab;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;box-shadow:0 6px 14px rgba(0,0,0,.14);animation:tv-float 3.2s ease-in-out infinite}
.tv-bubble.today{border-style:dashed}
.tv-bubble.habit{cursor:pointer;border-radius:12px}
.tv-bubble.untimed{border-color:var(--tv-accent);color:var(--tv-accent)}
.tv-bubble.untimed.sel{background:var(--tv-accent);color:#fff}
.tv-bubble.sel{background:var(--danger);color:#fff}
.tv-bubble.more{border-color:var(--rule);color:var(--ink);cursor:pointer;animation:none}
@keyframes tv-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
@media (prefers-reduced-motion:reduce){.tv-bubble{animation:none}}
.tv-scroll{max-height:68vh;overflow-y:auto;overscroll-behavior:contain;border-radius:8px}
.tv-tgrid{position:relative;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;cursor:crosshair}
.tv-strip{position:absolute;left:${GUTTER}px;right:0;border-radius:4px;pointer-events:none}
.tv-strip.over{background:color-mix(in srgb,var(--tv-accent) 18%,transparent)}
.tv-strip span{font-size:10px;font-weight:700;color:var(--tv-accent);padding-left:4px}
.tv-hourline{position:absolute;left:0;right:0;border-top:1px solid var(--rule-soft);pointer-events:none}
.tv-hourline span{position:absolute;left:0;top:2px;font-size:11px;opacity:.65;font-variant-numeric:tabular-nums}
.tv-hourline.past span{opacity:.3}
.tv-now{position:absolute;left:${GUTTER - 6}px;right:0;height:0;border-top:2px solid var(--danger);z-index:3;pointer-events:none}
.tv-now span{position:absolute;left:-${GUTTER - 4}px;top:-8px;font-size:10px;font-weight:700;color:var(--danger);background:var(--surface);padding:0 3px;border-radius:4px}
.tv-block{position:absolute;display:flex;align-items:flex-start;gap:6px;padding:3px 6px;border:1px solid var(--rule);border-left:3px solid var(--tv-accent);border-radius:6px;background:var(--surface);color:var(--ink);cursor:pointer;overflow:hidden;z-index:2;box-sizing:border-box;-webkit-touch-callout:none}
.tv-block.grab{touch-action:manipulation}
.tv-block .tick{flex:0 0 auto;transform:scale(.8);transform-origin:left center;margin-top:1px}
.tv-block.current{box-shadow:0 0 0 2px color-mix(in srgb,var(--tv-accent) 30%,transparent)}
.tv-block.done{opacity:.55}
.tv-block.done .tv-title{text-decoration:line-through}
.tv-block.sel{outline:2px solid var(--tv-accent);outline-offset:1px;z-index:4}
.tv-block-text{flex:1;min-width:0}
.tv-block .tv-title{font-size:13px;line-height:1.3}
.tv-sub{font-size:11px;opacity:.6;font-variant-numeric:tabular-nums}
.tv-ghost{position:absolute;left:${GUTTER}px;right:0;border:2px dashed var(--tv-accent);border-radius:6px;background:color-mix(in srgb,var(--tv-accent) 14%,transparent);font-size:11px;font-weight:700;color:var(--tv-accent);padding:2px 6px;z-index:5;pointer-events:none;box-sizing:border-box}
.tv-quick{position:absolute;left:${GUTTER}px;right:0;display:flex;gap:6px;z-index:6;background:var(--surface);padding:6px;border:1px solid var(--rule);border-radius:8px;box-shadow:0 8px 20px rgba(0,0,0,.16);cursor:auto}
.tv-quick .field{flex:1;min-width:0}
.tv-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tv-icon{margin-right:5px;opacity:.55;font-size:.85em}
.tv-badge{font-size:10px;font-weight:700;padding:2px 7px;border-radius:99px;background:var(--tv-accent);color:#fff;flex:0 0 auto}
.tv-placeholder{display:grid;gap:10px;justify-items:start}
.tv-placeholder .tv-panel-head{width:100%}
.tv-panel-head{display:flex;align-items:flex-start;gap:10px}
.tv-panel-head>.btn{flex:0 0 auto}
.tv-sheet-bg{position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:50;display:flex;align-items:flex-end}
.tv-sheet{width:100%;max-height:86vh;overflow-y:auto;background:var(--surface);color:var(--ink);border-radius:16px 16px 0 0;padding:16px 16px calc(16px + env(safe-area-inset-bottom));box-shadow:0 -10px 30px rgba(0,0,0,.25);animation:tv-up .2s ease-out}
@keyframes tv-up{from{transform:translateY(40px);opacity:.4}to{transform:none;opacity:1}}
@media (prefers-reduced-motion:reduce){.tv-sheet{animation:none}}
.tv-durs{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.tv-chip{font:inherit;font-size:12px;padding:3px 10px;border-radius:99px;border:1px solid var(--rule);background:transparent;color:var(--ink);cursor:pointer}
.tv-chip.on{background:var(--tv-accent);border-color:var(--tv-accent);color:#fff}
.tv-note{min-height:200px;resize:vertical;line-height:1.5}
`
