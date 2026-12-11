import { useEffect, useMemo, useRef, useState } from 'react'
import { useDraggable, useDroppable } from '@dnd-kit/core'
import { addDays, format, getISODay } from 'date-fns'
import { DAY_LABEL, iso } from '../lib/dates'
import { classify, hhmm, initials, pad } from '../lib/today'
import { PlusIcon } from './Icons'
import JournalModal from './JournalModal'

const ICON = { task: '', event: '◆', habit: '↻' }
const MAX_BUBBLES = 6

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

/**
 * Màn hình chính "Hôm nay":
 *   Cột 1 — timeline các session của hôm nay; góc trên bên phải có các bong bóng
 *           việc đã qua giờ (kéo thả để dời lịch), nút xem lịch tuần và nút thêm.
 *   Cột 2 — ghi chú cập nhật trạng thái của session đang chọn
 *           (mặc định: session đang diễn ra).
 *
 * Kéo thả dùng DndContext của Dashboard; component này chỉ đăng ký chỗ kéo/thả.
 */
export default function TodayView({
  today, items, overdue = [], weekView,
  onToggle, onEdit, onAdd, onSaveNote,
  journalByDate = {}, onJournalChange, dragActive = false,
}) {
  const now = useNow()
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const [weekOpen, setWeekOpen] = useState(false)
  const [selKey, setSelKey] = useState(null)
  const [showAllBubbles, setShowAllBubbles] = useState(false)
  const [journalOpen, setJournalOpen] = useState(false)

  const { timed, untimed } = useMemo(() => classify(items, nowMin), [items, nowMin])

  // Task/event đã hết thời gian mà chưa xong → rời timeline, thành bong bóng.
  // Habit lỡ giờ vẫn nằm trên timeline (habit không dời lịch được).
  const isBubble = (i) => i._state === 'late' && i.type !== 'habit'
  const onTimeline = timed.filter((i) => !isBubble(i))
  const bubbles = [
    ...timed.filter(isBubble),
    ...overdue.map((s) => ({ ...s, key: `od-${s.id}`, _state: 'overdue' })),
  ]

  const current = onTimeline.find((i) => i._state === 'current')
  const next = onTimeline.find((i) => i._state === 'upcoming')
  const all = [...onTimeline, ...untimed, ...bubbles]
  const selected = (selKey && all.find((i) => i.key === selKey)) || current || null

  // Dải giờ hiển thị: tối thiểu 7h–22h, nới ra theo session và giờ hiện tại
  const nowH = Math.floor(nowMin / 60)
  const sessH = onTimeline.map((i) => Math.floor(i._s / 60))
  const startH = Math.min(7, nowH, ...sessH)
  const endH = Math.max(22, nowH, ...sessH)
  const hours = []
  for (let hr = startH; hr <= endH; hr++) hours.push(hr)

  const shownBubbles = showAllBubbles ? bubbles : bubbles.slice(0, MAX_BUBBLES)
  const hiddenCount = bubbles.length - shownBubbles.length

  return (
    <div className={`tv-grid ${weekOpen ? 'week' : ''}`}>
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
                          onSelect={() => { setWeekOpen(false); setSelKey(b.key) }} />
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
            <button type="button" className="btn icon-btn" title="Thêm session"
                    aria-label="Thêm session" onClick={onAdd}>
              <PlusIcon />
            </button>
          </div>
        </div>

        {bubbles.length > 0 && !weekOpen && (
          <p className="tv-hint">
            Vòng tròn đỏ là việc đã qua giờ mà chưa xong. Bấm để xem, kéo vào một
            khung giờ để dời lịch.
          </p>
        )}

        {weekOpen ? weekView : (
          <>
            <div className="tv-timeline">
              {hours.map((hr) => (
                <HourSlot key={hr} hour={hr} nowMin={nowMin}
                          items={onTimeline.filter((i) => Math.floor(i._s / 60) === hr)}
                          selKey={selected?.key} onSelect={setSelKey}
                          onToggle={onToggle} onEdit={onEdit} />
              ))}
            </div>

            <Zone id="slot@none" label="Không đặt giờ" armed={dragActive}>
              {untimed.length === 0
                ? <span className="tv-empty">Thả vào đây để làm hôm nay, không đặt giờ</span>
                : untimed.map((it) => (
                  <Session key={it.key} item={it} selected={selected?.key === it.key}
                           onSelect={setSelKey} onToggle={onToggle} onEdit={onEdit} />
                ))}
            </Zone>

            <Zone id={iso(addDays(today, 1))} label="Ngày mai" armed={dragActive}>
              {dragActive && <span className="tv-empty">Thả vào đây để dời sang ngày mai</span>}
            </Zone>
          </>
        )}
      </section>

      {!weekOpen && (
        <section className="tv-col tv-notes">
          <div className="tv-head">
            <div className="eyebrow" style={{ margin: 0 }}>Ghi chú session</div>
            <button type="button" className="btn ghost" style={{ marginLeft: 'auto' }}
                    onClick={() => setJournalOpen(true)}>
              Nhật ký hôm nay{journalByDate[iso(today)] ? ' •' : ''}
            </button>
          </div>

          {selected ? (
            <NotePanel key={selected.key} item={selected}
                       isCurrent={selected.key === current?.key}
                       onToggle={onToggle} onEdit={onEdit} onSave={onSaveNote} />
          ) : (
            <div className="tv-placeholder">
              <p style={{ margin: 0 }}>Không có session nào đang diễn ra.</p>
              {next && (
                <button type="button" className="btn ghost" onClick={() => setSelKey(next.key)}>
                  Tiếp theo · {next.start_time.slice(0, 5)} {next.title}
                </button>
              )}
              <p className="card-meta" style={{ margin: 0 }}>
                Bấm vào một session bên timeline để xem và ghi chú.
              </p>
            </div>
          )}
        </section>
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

/* ------------------------------- TIMELINE ------------------------------- */

function HourSlot({ hour, items, nowMin, selKey, onSelect, onToggle, onEdit }) {
  const { setNodeRef, isOver } = useDroppable({ id: `slot@${pad(hour)}00` })
  const isNowHour = Math.floor(nowMin / 60) === hour
  const past = hour * 60 + 59 < nowMin
  return (
    <div ref={setNodeRef} className={`tv-slot ${isOver ? 'over' : ''} ${past ? 'past' : ''}`}>
      <div className="tv-hour">{pad(hour)}:00</div>
      <div className="tv-slot-body">
        {isNowHour && (
          <div className="tv-now" style={{ top: `${((nowMin % 60) / 60) * 100}%` }}>
            <span>{hhmm(nowMin)}</span>
          </div>
        )}
        {items.map((it) => (
          <Session key={it.key} item={it} selected={selKey === it.key}
                   onSelect={onSelect} onToggle={onToggle} onEdit={onEdit} />
        ))}
      </div>
    </div>
  )
}

function Session({ item, selected, onSelect, onToggle, onEdit }) {
  const canDrag = item.type !== 'habit' && !item.done
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `tl:${item.id}`, disabled: !canDrag,
  })
  const missed = item._state === 'late'   // chỉ còn habit lỡ giờ ở lại timeline
  return (
    <div ref={setNodeRef} role="button" tabIndex={0}
         className={['tv-sess', item._state, missed ? 'missed' : '', selected ? 'sel' : ''].join(' ')}
         style={{ opacity: isDragging ? 0.35 : 1 }}
         onClick={() => onSelect(item.key)}
         onDoubleClick={() => onEdit(item)}
         onKeyDown={(e) => { if (e.key === 'Enter') onSelect(item.key) }}>
      <button type="button" className="tick" data-on={String(!!item.done)}
              aria-label={item.done ? 'Bỏ đánh dấu hoàn thành' : 'Đánh dấu hoàn thành'}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); onToggle(item, !item.done) }} />
      {item.start_time && (
        // Kéo ở ô giờ để dời session sang khung giờ khác
        <span className={`tv-time ${canDrag ? 'grip' : ''}`}
              title={canDrag ? 'Kéo để dời giờ' : undefined}
              {...(canDrag ? { ...listeners, ...attributes } : {})}>
          {item.start_time.slice(0, 5)}
        </span>
      )}
      <span className="tv-title">
        {ICON[item.type] && <span aria-hidden className="tv-icon">{ICON[item.type]}</span>}
        {item.title}
      </span>
      {item._state === 'current' && <span className="tv-badge">Đang diễn ra</span>}
      {missed && <span className="tv-badge danger">Bỏ lỡ</span>}
      {!item.start_time && canDrag && (
        <span className="tv-time grip" title="Kéo vào khung giờ để đặt giờ"
              {...listeners} {...attributes}>⋮⋮</span>
      )}
    </div>
  )
}

function Zone({ id, label, armed, children }) {
  const { setNodeRef, isOver } = useDroppable({ id })
  return (
    <div ref={setNodeRef} className={`tv-zone ${armed ? 'armed' : ''} ${isOver ? 'over' : ''}`}>
      <div className="eyebrow" style={{ marginBottom: 6 }}>{label}</div>
      <div style={{ display: 'grid', gap: 6 }}>{children}</div>
    </div>
  )
}

/* -------------------------------- BUBBLE -------------------------------- */

function Bubble({ item, index, selected, onSelect }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `bb:${item.id}` })
  const when = item._state === 'overdue'
    ? 'Quá hạn'
    : `Hôm nay ${item.start_time?.slice(0, 5) ?? ''}`
  return (
    <button ref={setNodeRef} type="button"
            className={`tv-bubble ${item._state === 'late' ? 'today' : ''} ${selected ? 'sel' : ''}`}
            style={{ animationDelay: `${(index % 5) * 0.4}s`, opacity: isDragging ? 0.3 : 1 }}
            title={`${item.title} · ${when}`} aria-label={`${item.title} · ${when}`}
            onClick={onSelect}
            {...listeners} {...attributes}>
      {initials(item.title)}
    </button>
  )
}

/* ------------------------------ NOTE PANEL ------------------------------ */

function NotePanel({ item, isCurrent, onToggle, onEdit, onSave }) {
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
  const meta = [
    item.start_time?.slice(0, 5),
    isCurrent ? STATE_LABEL.current : STATE_LABEL[state],
  ].filter(Boolean).join(' · ')

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div>
        <h2 style={{ margin: 0 }}>
          {ICON[item.type] && <span aria-hidden className="tv-icon">{ICON[item.type]}</span>}
          {item.title}
        </h2>
        <div className="card-meta"
             style={state === 'late' || state === 'overdue'
               ? { color: 'var(--danger)', fontWeight: 600 } : undefined}>
          {meta}
        </div>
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

      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="eyebrow">Ghi chú / cập nhật trạng thái</span>
        <span className="card-meta" style={{ marginLeft: 'auto' }}>
          {status === 'saving' ? 'Đang lưu…'
            : status === 'saved' ? 'Đã lưu'
            : status === 'error' ? <span style={{ color: 'var(--danger)' }}>Lưu lỗi — thử lại</span>
            : ''}
        </span>
      </div>

      <textarea ref={area} className="field tv-note" rows={10}
                placeholder="Đang làm tới đâu, vướng gì, bước tiếp theo…"
                value={text}
                onChange={(e) => change(e.target.value)}
                onBlur={() => { clearTimeout(timer.current); save(latest.current) }} />

      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <button type="button" className="btn ghost" onClick={addUpdate}>+ Cập nhật kèm giờ</button>
        {item.type === 'habit' && (
          <span className="card-meta">Ghi chú dùng chung cho mọi lần của habit này.</span>
        )}
      </div>
    </div>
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
.tv-grid{--tv-accent:var(--accent,var(--pine,#2f6b56));display:grid;gap:16px;margin-top:16px;grid-template-columns:minmax(0,1fr)}
@media (min-width:760px){.tv-grid:not(.week){grid-template-columns:minmax(0,1.15fr) minmax(0,1fr)}}
.tv-col{background:var(--surface);border:1px solid var(--rule);border-radius:12px;padding:14px;min-width:0}
.tv-notes{align-self:start}
@media (min-width:760px){.tv-notes{position:sticky;top:12px}}
.tv-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.tv-tools{margin-left:auto;display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.tv-hint{font-size:12px;opacity:.65;margin:0 0 10px}
.tv-bubbles{display:flex;gap:6px;flex-wrap:wrap;align-items:center;justify-content:flex-end;padding:4px 2px}
.tv-bubble{width:38px;height:38px;border-radius:50%;border:2px solid var(--danger);background:var(--surface);color:var(--danger);font-family:inherit;font-weight:700;font-size:12px;letter-spacing:.02em;display:grid;place-items:center;padding:0;cursor:grab;touch-action:none;user-select:none;box-shadow:0 6px 14px rgba(0,0,0,.14);animation:tv-float 3.2s ease-in-out infinite}
.tv-bubble.today{border-style:dashed}
.tv-bubble.sel{background:var(--danger);color:#fff}
.tv-bubble.more{border-color:var(--rule);color:var(--ink);cursor:pointer;animation:none}
.tv-bubble:active{cursor:grabbing}
@keyframes tv-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
@media (prefers-reduced-motion:reduce){.tv-bubble{animation:none}}
.tv-timeline{display:flex;flex-direction:column}
.tv-slot{display:grid;grid-template-columns:46px minmax(0,1fr);min-height:30px;border-top:1px solid var(--rule-soft);border-radius:6px;transition:background .15s}
.tv-slot.over,.tv-zone.over{background:color-mix(in srgb,var(--tv-accent) 14%,transparent)}
.tv-slot.past .tv-hour{opacity:.35}
.tv-hour{font-size:11px;opacity:.65;padding-top:4px;font-variant-numeric:tabular-nums}
.tv-slot-body{position:relative;display:flex;flex-direction:column;gap:6px;padding:4px 0}
.tv-now{position:absolute;left:-8px;right:0;height:0;border-top:2px solid var(--danger);z-index:2;pointer-events:none}
.tv-now span{position:absolute;left:-40px;top:-8px;font-size:10px;font-weight:700;color:var(--danger);background:var(--surface);padding:0 3px;border-radius:4px}
.tv-sess{display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--rule);border-radius:8px;background:var(--surface);color:var(--ink);cursor:pointer;min-width:0;position:relative;z-index:1}
.tv-sess.current{border-color:var(--tv-accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--tv-accent) 25%,transparent)}
.tv-sess.done .tv-title{text-decoration:line-through;opacity:.5}
.tv-sess.missed{border-color:var(--danger)}
.tv-sess.missed .tv-title{color:var(--danger)}
.tv-sess.sel{outline:2px solid var(--tv-accent);outline-offset:1px}
.tv-time{font-size:12px;font-variant-numeric:tabular-nums;opacity:.75;padding:2px 4px;border-radius:4px;flex:0 0 auto}
.tv-time.grip{cursor:grab;touch-action:none;background:var(--rule-soft)}
.tv-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tv-icon{margin-right:5px;opacity:.55;font-size:.85em}
.tv-badge{font-size:10px;font-weight:700;padding:2px 7px;border-radius:99px;background:var(--tv-accent);color:#fff;flex:0 0 auto}
.tv-badge.danger{background:var(--danger)}
.tv-zone{margin-top:12px;border:1px dashed var(--rule);border-radius:8px;padding:8px 10px;transition:border-color .15s,background .15s}
.tv-zone.armed{border-color:var(--tv-accent)}
.tv-empty{font-size:12px;opacity:.55}
.tv-placeholder{display:grid;gap:10px;justify-items:start;padding:8px 0}
.tv-note{min-height:200px;resize:vertical;line-height:1.5}
`
