import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDraggable, useDroppable } from '@dnd-kit/core'
import { format, getISODay } from 'date-fns'
import { DAY_LABEL, iso } from '../lib/dates'
import {
  classify, layoutLanes, durationOf, hhmm, initials, pad, floor15, ceil15,
} from '../lib/today'
import { PlusIcon } from './Icons'
import JournalModal from './JournalModal'
import { listLinkedResources } from '../lib/api'
import { areaOf } from '../lib/areas'
import Subtasks, { ProgressRing } from './Subtasks'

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

const durText = (m) => (m < 60 ? `${m} phút` : m % 60 ? `${Math.floor(m / 60)} giờ ${m % 60}` : `${m / 60} giờ`)
const inText = (m) => (m < 1 ? 'ngay bây giờ' : m < 60 ? `${m} phút` : `${Math.floor(m / 60)} giờ${m % 60 ? ` ${m % 60} phút` : ''}`)
const rangeOf = (it) => `${it.start_time.slice(0, 5)} – ${hhmm(it._e % 1440)}`

const VIEW_KEY = 'wb-view'
const readView = () => { try { return localStorage.getItem(VIEW_KEY) === 'week' ? 'week' : 'day' } catch { return 'day' } }
const saveView = (v) => { try { localStorage.setItem(VIEW_KEY, v) } catch { /* bỏ qua */ } }

/**
 * Màn hình chính, hai chế độ xem (bấm biểu tượng lịch để chuyển):
 *   Tuần — agenda các ngày còn lại của tuần: chữ thứ to, việc + giờ, vạch đỏ
 *          "bắt đầu sau…" cho việc sắp tới. Chạm một ngày để mở timeline ngày đó.
 *   Ngày — timeline theo giờ của một ngày (cao theo thời lượng), dải chọn ngày,
 *          vuốt ngang để đổi ngày, kéo trên chỗ trống để tạo session.
 * Góc trên bên phải: bong bóng việc trễ/chưa đặt giờ (kéo thả để xếp lịch).
 * Màn hình rộng có thêm cột ghi chú; điện thoại thì ghi chú trượt lên từ dưới.
 * Kéo thả dùng DndContext của Dashboard.
 */
export default function TodayView({
  days, todayKey, overdue = [],
  onToggle, onEdit, onAdd, onCreate, onSaveNote, onSetDuration,
  journalByDate = {}, onJournalChange, goalsById = {}, onChanged, onOpenStuff,
}) {
  const now = useNow()
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const wide = useWide()
  const [mode, setModeRaw] = useState(readView)
  const [dayKey, setDayKey] = useState(todayKey)
  const [selKey, setSelKey] = useState(null)
  const [showAllBubbles, setShowAllBubbles] = useState(false)
  const [showPast, setShowPast] = useState(false)
  const [journalKey, setJournalKey] = useState(null)
  const [sheetOpen, setSheetOpen] = useState(false)

  const setMode = (m) => { setModeRaw(m); saveView(m) }
  const pick = (key) => { setSelKey(key); if (!wide) setSheetOpen(true) }
  const openDay = (key) => { setDayKey(key); setMode('day') }

  // "Bây giờ" của từng ngày: hôm nay = giờ thật; ngày đã qua = cuối ngày; ngày tới = đầu ngày
  const byDay = useMemo(() => Object.fromEntries(days.map((d) => [
    d.key, classify(d.items, d.key === todayKey ? nowMin : d.key < todayKey ? 100000 : -1),
  ])), [days, todayKey, nowMin])

  const todayC = byDay[todayKey] ?? { timed: [], untimed: [] }
  // Hôm nay: việc hết thời lượng mà chưa xong rời timeline, thành bong bóng
  const sessionsOf = (key) => {
    const c = byDay[key]
    if (!c) return []
    return key === todayKey ? c.timed.filter((i) => i._state !== 'late') : c.timed
  }

  // Bong bóng: đỏ = trễ giờ hôm nay / quá hạn; xanh = hôm nay chưa đặt giờ
  const bubbles = [
    ...todayC.timed.filter((i) => i._state === 'late'),
    ...overdue.map((s) => ({ ...s, key: `od-${s.id}`, _state: 'overdue' })),
    ...todayC.untimed.filter((i) => !i.done),
  ]

  const todaySessions = sessionsOf(todayKey)
  const current = todaySessions.find((i) => i._state === 'current')
  const next = todaySessions.find((i) => i._state === 'upcoming')
  const all = [...Object.values(byDay).flatMap((c) => [...c.timed, ...c.untimed]), ...bubbles]
  const selected = (selKey && all.find((i) => i.key === selKey)) || current || null

  const day = days.find((d) => d.key === dayKey) ?? days.find((d) => d.key === todayKey) ?? days[0]
  const go = (delta) => {
    const i = days.findIndex((d) => d.key === day.key) + delta
    if (i >= 0 && i < days.length) setDayKey(days[i].key)
  }

  const shownBubbles = showAllBubbles ? bubbles : bubbles.slice(0, MAX_BUBBLES)
  const hiddenCount = bubbles.length - shownBubbles.length
  const notesDay = mode === 'day' ? day.key : todayKey
  const journalBtn = (key, label) => (
    <button type="button" className="btn ghost tv-journal-btn" onClick={() => setJournalKey(key)}>
      {label}{journalByDate[key] ? ' •' : ''}
    </button>
  )
  const journalDate = journalKey && days.find((d) => d.key === journalKey)?.date

  return (
    <div id="today-view" className="tv-grid">
      <style>{CSS}</style>

      <section className="tv-main">
        <div className="tv-titlebar">
          <h1 className="tv-big">
            {mode === 'week'
              ? <>This <span>Week</span></>
              : <>{DAY_LABEL[getISODay(day.date)]}, <span>{format(day.date, 'd/M')}</span></>}
          </h1>
          <div className="tv-tools">
            {bubbles.length > 0 && (
              <div className="tv-bubbles" aria-label="Việc cần xếp lịch">
                {shownBubbles.map((b, i) => (
                  <Bubble key={b.key} item={b} index={i}
                          selected={selected?.key === b.key} onSelect={() => pick(b.key)} />
                ))}
                {hiddenCount > 0 && (
                  <button type="button" className="tv-bubble more"
                          title="Hiện tất cả" onClick={() => setShowAllBubbles(true)}>
                    +{hiddenCount}
                  </button>
                )}
              </div>
            )}
            {mode === 'day' && !wide && (
              <button type="button" className="tv-iconbtn" aria-label="Nhật ký ngày này"
                      title="Nhật ký ngày này" onClick={() => setJournalKey(day.key)}>
                <JournalIcon />
                {journalByDate[day.key] && <i className="tv-dot" />}
              </button>
            )}
            <button type="button" className={`tv-iconbtn ${mode === 'week' ? 'on' : ''}`}
                    title={mode === 'week' ? 'Xem theo ngày' : 'Xem cả tuần'}
                    aria-label={mode === 'week' ? 'Xem theo ngày' : 'Xem cả tuần'}
                    onClick={() => (mode === 'week' ? openDay(todayKey) : setMode('week'))}>
              <CalendarIcon />
            </button>
          </div>
        </div>

        {mode === 'week' ? (
          <WeekAgenda days={days} todayKey={todayKey} byDay={byDay} nowMin={nowMin}
                      next={next} selKey={selected?.key} onSelect={pick} onOpenDay={openDay}
                      journalByDate={journalByDate} onJournal={setJournalKey}
                      showPast={showPast} setShowPast={setShowPast} />
        ) : (
          <DayView day={day} days={days} todayKey={todayKey} nowMin={nowMin}
                   sessions={sessionsOf(day.key)}
                   untimed={day.key === todayKey ? [] : (byDay[day.key]?.untimed ?? [])}
                   next={day.key === todayKey ? next : null}
                   selKey={selected?.key} onSelect={pick} onToggle={onToggle} onEdit={onEdit}
                   onCreate={(x) => onCreate({ ...x, date: day.key })}
                   onPickDay={setDayKey} onSwipe={go} compact={!wide} />
        )}
      </section>

      {wide && (
        <section className="tv-col tv-notes">
          {selected ? (
            <NotePanel key={selected.key} item={selected}
                       isCurrent={selected.key === current?.key}
                       onToggle={onToggle} onEdit={onEdit} onSave={onSaveNote}
                       onSetDuration={onSetDuration} goal={goalsById[selected.topic_id]}
                       onChanged={onChanged} onOpenStuff={onOpenStuff}
                       headerRight={journalBtn(notesDay, notesDay === todayKey ? 'Nhật ký hôm nay' : 'Nhật ký')} />
          ) : (
            <div className="tv-placeholder">
              <div className="tv-panel-head">
                <h2 style={{ margin: 0, flex: 1 }}>Không có session nào đang diễn ra</h2>
                {journalBtn(notesDay, notesDay === todayKey ? 'Nhật ký hôm nay' : 'Nhật ký')}
              </div>
              {next && (
                <button type="button" className="btn" onClick={() => setSelKey(next.key)}>
                  Tiếp theo · {next.start_time.slice(0, 5)} {next.title}
                </button>
              )}
              <p className="card-meta" style={{ margin: 0 }}>
                Bấm vào một việc hoặc vòng tròn để xem và ghi chú.
              </p>
            </div>
          )}
        </section>
      )}

      {!wide && sheetOpen && selected && createPortal(
        <div className="tv-sheet-bg" onClick={() => setSheetOpen(false)}>
          <style>{CSS}</style>
          <div className="tv-sheet" role="dialog" aria-label={selected.title}
               onClick={(e) => e.stopPropagation()}>
            <div className="tv-grabber" />
            <NotePanel key={selected.key} item={selected}
                       isCurrent={selected.key === current?.key}
                       onToggle={onToggle} onSave={onSaveNote} onSetDuration={onSetDuration}
                       goal={goalsById[selected.topic_id]}
                       onChanged={onChanged}
                       onOpenStuff={(it) => { setSheetOpen(false); onOpenStuff?.(it) }}
                       onEdit={(it) => { setSheetOpen(false); onEdit(it) }}
                       headerRight={(
                         <button type="button" className="btn ghost" aria-label="Đóng"
                                 onClick={() => setSheetOpen(false)}>Đóng</button>
                       )} />
          </div>
        </div>,
        document.body,
      )}

      {!sheetOpen && createPortal(
        <button type="button" className="tv-fab" aria-label="Thêm việc mới" title="Thêm việc mới"
                onClick={() => onAdd(mode === 'day' ? day.key : todayKey)}>
          <style>{CSS}</style>
          <PlusIcon />
        </button>,
        document.body,
      )}

      {journalDate && (
        <JournalModal
          date={journalDate}
          initialContent={journalByDate[journalKey] ?? ''}
          onClose={() => setJournalKey(null)}
          onSaved={() => onJournalChange?.()}
        />
      )}
    </div>
  )
}

/* -------------------------------- TUẦN ---------------------------------- */

function WeekAgenda({ days, todayKey, byDay, nowMin, next, selKey, onSelect, onOpenDay,
                      journalByDate, onJournal, showPast, setShowPast }) {
  const pastCount = days.filter((d) => d.key < todayKey).length
  const shown = showPast ? days : days.filter((d) => d.key >= todayKey)
  return (
    <div className="wa">
      {pastCount > 0 && (
        <button type="button" className="tv-link" onClick={() => setShowPast((v) => !v)}>
          {showPast ? 'Ẩn ngày đã qua' : `Hiện ${pastCount} ngày đã qua`}
        </button>
      )}
      {shown.map((d) => {
        const c = byDay[d.key] ?? { timed: [], untimed: [] }
        const isToday = d.key === todayKey
        // Hôm nay: việc trễ và việc chưa đặt giờ đã nằm ở bong bóng, không lặp lại
        const timed = isToday ? c.timed.filter((i) => i._state !== 'late') : c.timed
        const items = isToday ? timed : [...timed, ...c.untimed]
        return (
          <AgendaDay key={d.key} day={d} isToday={isToday} past={d.key < todayKey}
                     items={items} nowMin={nowMin} next={isToday ? next : null}
                     selKey={selKey} onSelect={onSelect} onOpen={() => onOpenDay(d.key)}
                     hasJournal={!!journalByDate[d.key]} onJournal={() => onJournal(d.key)} />
        )
      })}
    </div>
  )
}

function AgendaDay({ day, isToday, past, items, nowMin, next, selKey, onSelect, onOpen,
                     hasJournal, onJournal }) {
  // Cả khối ngày là chỗ thả: kéo bong bóng / việc vào đây để dời sang ngày này
  const { setNodeRef, isOver } = useDroppable({ id: day.key })
  return (
    <div ref={setNodeRef} className={`wa-day ${isOver ? 'over' : ''} ${past ? 'past' : ''}`}>
      <button type="button" className="wa-date" onClick={onOpen}
              aria-label={`Mở timeline ${DAY_LABEL[getISODay(day.date)]} ${format(day.date, 'd/M')}`}>
        <span className="wa-dow">{DAY_LABEL[getISODay(day.date)]}</span>
        <span className="wa-num">{format(day.date, 'd')}<small>/{format(day.date, 'M')}</small></span>
        {isToday && <span className="wa-today">Hôm nay</span>}
      </button>

      <div className="wa-items">
        {items.length === 0 && (
          <button type="button" className="wa-empty" onClick={onOpen}>Trống · chạm để mở ngày</button>
        )}
        {items.map((it) => (
          <AgendaItem key={it.key} item={it} selected={selKey === it.key} onSelect={onSelect}
                      isNext={next?.key === it.key} nowMin={nowMin} />
        ))}
      </div>

      <button type="button" className={`wa-journal ${hasJournal ? 'has' : ''}`}
              aria-label="Nhật ký ngày này" title="Nhật ký ngày này" onClick={onJournal}>
        <JournalIcon />
      </button>
    </div>
  )
}

function AgendaItem({ item, selected, onSelect, isNext, nowMin }) {
  const canDrag = item.type !== 'habit' && !item.done
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `wk:${item.id}`, disabled: !canDrag,
  })
  return (
    <div ref={setNodeRef} role="button" tabIndex={0}
         className={['wa-item', item._state, isNext ? 'next' : '', selected ? 'sel' : ''].join(' ')}
         style={{ opacity: isDragging ? 0.35 : 1 }}
         onClick={() => onSelect(item.key)}
         onKeyDown={(e) => { if (e.key === 'Enter') onSelect(item.key) }}
         {...(canDrag ? { ...listeners, ...attributes } : {})}>
      <div className="wa-t">
        {ICON[item.type] && <span aria-hidden className="tv-icon">{ICON[item.type]}</span>}
        {item.title}
        {item._kids && <> <ProgressRing kids={item._kids} size={14} /></>}
      </div>
      {item.parent_id && item._parentTitle && <div className="wa-parent">↳ {item._parentTitle}</div>}
      {item.start_time && <div className="wa-time">{rangeOf(item)}</div>}
      {item._state === 'current' && <div className="wa-note now">Đang diễn ra</div>}
      {isNext && <div className="wa-note">Bắt đầu sau {inText(item._s - nowMin)}</div>}
    </div>
  )
}

/* -------------------------------- NGÀY ---------------------------------- */

function DayView({ day, days, todayKey, nowMin, sessions, untimed, next, selKey,
                   onSelect, onToggle, onEdit, onCreate, onPickDay, onSwipe, compact }) {
  const isToday = day.key === todayKey
  const touch = useRef(null)

  // Vuốt ngang nhanh trên timeline = sang ngày trước / sau
  const onTouchStart = (e) => {
    const t = e.touches[0]
    touch.current = { x: t.clientX, y: t.clientY, at: Date.now() }
  }
  const onTouchEnd = (e) => {
    const s = touch.current
    touch.current = null
    if (!s) return
    const t = e.changedTouches[0]
    const dx = t.clientX - s.x
    const dy = t.clientY - s.y
    if (Date.now() - s.at < 600 && Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) onSwipe(dx < 0 ? 1 : -1)
  }

  // Điện thoại: timeline cuộn cùng trang (không có khung cuộn lồng) nên bắt đầu
  // gần giờ hiện tại / việc đầu tiên để khỏi phải vuốt qua cả buổi sáng trống.
  const startH = compact
    ? Math.max(0, Math.min(isToday ? Math.floor(nowMin / 60) - 1 : 8, ...sessions.map((i) => Math.floor(i._s / 60))))
    : Math.min(7, ...(isToday ? [Math.floor(nowMin / 60)] : []), ...sessions.map((i) => Math.floor(i._s / 60)))
  const endH = Math.min(24, Math.max(23, ...(isToday ? [Math.ceil((nowMin + 60) / 60)] : []),
    ...sessions.map((i) => Math.ceil(i._e / 60))))

  return (
    <div onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div className="tv-strip-days" role="tablist" aria-label="Chọn ngày">
        {days.map((d) => (
          <button key={d.key} type="button" role="tab" aria-selected={d.key === day.key}
                  className={['tv-pill', d.key === day.key ? 'on' : '', d.key === todayKey ? 'today' : '',
                              d.key < todayKey ? 'past' : ''].join(' ')}
                  onClick={() => onPickDay(d.key)}>
            <span>{DAY_LABEL[getISODay(d.date)]}</span>
            <b>{format(d.date, 'd')}</b>
          </button>
        ))}
      </div>

      <TimeGrid key={day.key} dayKey={day.key} isToday={isToday}
                startH={startH} endH={endH} nowMin={nowMin} next={next}
                sessions={sessions} selKey={selKey}
                onSelect={onSelect} onToggle={onToggle} onEdit={onEdit} onCreate={onCreate} />

      {untimed.length > 0 && (
        <div className="tv-untimed">
          <div className="eyebrow">Chưa đặt giờ</div>
          {untimed.map((it) => (
            <AgendaItem key={it.key} item={it} selected={selKey === it.key}
                        onSelect={onSelect} isNext={false} nowMin={nowMin} />
          ))}
        </div>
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
function TimeGrid({ dayKey, isToday, startH, endH, nowMin, next, sessions, selKey,
                   onSelect, onToggle, onEdit, onCreate }) {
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

  // Mở: hôm nay → cuộn tới giờ hiện tại; ngày khác → tới việc đầu tiên (hoặc 8:00).
  // Chỉ có tác dụng trên màn hình rộng (điện thoại không có khung cuộn riêng).
  useEffect(() => {
    const el = scrollRef.current
    const focus = isToday ? nowMin : (sessions[0]?._s ?? 8 * 60)
    if (el && el.scrollHeight > el.clientHeight) el.scrollTop = Math.max(0, y(focus) - 90)
  }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  // Không gắn listener touchmove kiểu "chặn cuộn" nữa: nó bắt trình duyệt chờ
  // JavaScript ở MỖI lần vuốt → cuộn giật. Trên cảm ứng: chạm vào chỗ trống để
  // tạo session (chọn thời lượng trong ô nhập); kéo để vẽ chỉ dùng chuột.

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
    press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, m, drawing: false }
    if (e.pointerType === 'mouse') {
      e.currentTarget.setPointerCapture(e.pointerId)
      startDraw(m)
    }
  }

  const onPointerMove = (e) => {
    const p = press.current
    if (!p || p.id !== e.pointerId) return
    if (!p.drawing) {
      // Ngón tay di chuyển → người dùng đang cuộn / vuốt, không phải chạm
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) press.current = null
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
    press.current = null
    const moved = Math.abs(e.clientY - p.y) > 6
    setDraft((d) => {
      // Bấm/chạm nhanh (không kéo) → session mặc định 30 phút
      if (!d || !moved) return { a: floor15(p.m), b: floor15(p.m) + 30, phase: 'name' }
      return { ...d, phase: 'name' }
    })
  }

  const onPointerCancel = () => {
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

        {slots.map((m) => <SlotStrip key={m} dayKey={dayKey} min={m} top={y(m)} />)}

        {hours.map((hr) => (
          <div key={hr} className={`tv-hourline ${hr * 60 + 60 <= nowMin ? 'past' : ''}`}
               style={{ top: y(hr * 60) }}>
            <span>{pad(hr)}:00</span>
          </div>
        ))}

        {isToday && nowMin >= base && nowMin <= base + total && (
          <div className="tv-now" style={{ top: y(nowMin) }}>
            <span className="tv-now-time">{hhmm(nowMin)}</span>
            {next && <span className="tv-now-next">Tiếp theo sau {inText(next._s - nowMin)}</span>}
          </div>
        )}

        {sessions.map((it) => (
          <Block key={it.key} item={it} top={y(it._s)} lane={lanes[it.key]}
                 selected={selKey === it.key} onSelect={onSelect}
                 onToggle={onToggle} onEdit={onEdit} />
        ))}

        {draft && (
          <QuickCreate draft={draft} top={y(draft.a)} height={(draft.b - draft.a) * PX}
                       onDuration={(m) => setDraft((d) => ({ ...d, b: d.a + m }))}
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

function SlotStrip({ dayKey, min, top }) {
  const { setNodeRef, isOver } = useDroppable({ id: `slot@${dayKey}@${hhmm(min).replace(':', '')}` })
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
         className={['tv-block', item.type, item._state, selected ? 'sel' : '', canDrag ? 'grab' : ''].join(' ')}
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
          {item._kids && <> <ProgressRing kids={item._kids} size={13} /></>}
        </div>
        {h >= 40 && (
          <div className="tv-sub">
            {rangeOf(item)}<b className="tv-dur">{durText(dur)}</b>
          </div>
        )}
      </div>
      {item._state === 'current' && h >= 40 && <span className="tv-badge">Đang diễn ra</span>}
    </div>
  )
}

function QuickCreate({ draft, top, height, onSubmit, onCancel, onDuration }) {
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
        {hhmm(draft.a)} – {hhmm(draft.b)} · {durText(draft.b - draft.a)}
      </div>
      {naming && (
        <form className="tv-quick" style={{ top: top + Math.max(height, 14) + 4 }}
              onSubmit={submit}>
          <div className="tv-quick-row">
            <input className="field" autoFocus placeholder="Tên session…"
                   value={title} onChange={(e) => setTitle(e.target.value)}
                   onKeyDown={(e) => { if (e.key === 'Escape') onCancel() }} />
            <button type="submit" className="btn primary" disabled={busy || !title.trim()}
                    aria-label="Tạo session">✓</button>
            <button type="button" className="btn ghost" onClick={onCancel} aria-label="Huỷ">×</button>
          </div>
          <div className="tv-durs">
            {[15, 30, 60, 90].map((m) => (
              <button key={m} type="button" className={`tv-chip ${draft.b - draft.a === m ? 'on' : ''}`}
                      onClick={() => onDuration(m)}>{durText(m)}</button>
            ))}
          </div>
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
  // Bong bóng nằm ở thanh tiêu đề, không trong danh sách nào → id riêng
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

function NotePanel({ item, isCurrent, onToggle, onEdit, onSave, onSetDuration, headerRight, goal,
                     onChanged, onOpenStuff }) {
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
    ? `${item.start_time.slice(0, 5)} – ${hhmm((item._e ?? (toMinLocal(item.start_time) + dur)) % 1440)}`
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
          {item.parent_id && (
            <div className="card-meta">↳ Việc con của: {item._parentTitle ?? 'việc mẹ'}</div>
          )}
          {goal && (
            <div className="tv-goal" style={{ '--area': areaOf(goal.area)?.color ?? 'var(--rule)' }}>
              <i />{goal.title}{areaOf(goal.area) && <span> · {areaOf(goal.area).label}</span>}
            </div>
          )}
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

      <LinkedResources stuffId={item.id} />

      {/* Chia nhỏ việc mẹ thành việc con (không áp dụng cho habit và cho chính việc con) */}
      {item.type !== 'habit' && !item.parent_id && (
        <Subtasks key={item.id} parent={item} onOpen={onOpenStuff} onChanged={onChanged} />
      )}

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

/** Resource đã link với stuff — bấm để mở ngay khi đang làm việc. */
function LinkedResources({ stuffId }) {
  const [list, setList] = useState([])
  useEffect(() => {
    let alive = true
    if (stuffId) listLinkedResources(stuffId).then((r) => { if (alive) setList(r) }).catch(console.warn)
    return () => { alive = false }
  }, [stuffId])
  if (!list.length) return null
  return (
    <div className="tv-res">
      <span className="eyebrow">Resource</span>
      {list.map((r) => (r.url
        ? <a key={r.id} className="tv-res-chip" href={r.url} target="_blank" rel="noopener noreferrer">📎 {r.title} ↗</a>
        : <span key={r.id} className="tv-res-chip">📎 {r.title}</span>))}
    </div>
  )
}

function toMinLocal(t) { const [h, m] = t.split(':').map(Number); return h * 60 + m }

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
.tv-grid{--tv-accent:var(--accent,var(--pine,#2f6b56));--tv-red:var(--danger,#e5534b);display:grid;gap:20px;margin-top:4px;grid-template-columns:minmax(0,1fr)}
@media (min-width:760px){.tv-grid{grid-template-columns:minmax(0,1.2fr) minmax(0,1fr)}}
.tv-main{min-width:0}
.tv-col{background:var(--surface);border:1px solid var(--rule);border-radius:16px;padding:16px;min-width:0}
.tv-notes{align-self:start}
@media (min-width:760px){.tv-notes{position:sticky;top:64px}}

/* Tiêu đề lớn kiểu "This Week" / "T2, 28/12" */
.tv-titlebar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:4px 0 14px}
.tv-big{margin:0;font-size:clamp(28px,7vw,36px);font-weight:700;letter-spacing:-.02em;line-height:1.1}
.tv-big span{font-weight:600;opacity:.45}
.tv-tools{margin-left:auto;display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.tv-iconbtn{position:relative;width:44px;height:44px;border-radius:12px;border:none;background:transparent;color:var(--ink);display:grid;place-items:center;cursor:pointer}
.tv-iconbtn svg{width:22px;height:22px}
.tv-iconbtn.on{background:var(--rule-soft)}
.tv-iconbtn:active{background:var(--rule-soft)}
.tv-dot{position:absolute;top:9px;right:9px;width:7px;height:7px;border-radius:50%;background:var(--tv-accent)}
.tv-link{font:inherit;font-size:13px;background:none;border:none;color:var(--ink);opacity:.55;padding:6px 0;cursor:pointer;text-decoration:underline}

/* Bong bóng */
.tv-bubbles{display:flex;gap:6px;flex-wrap:wrap;align-items:center;justify-content:flex-end;padding:4px 2px}
.tv-bubble{width:40px;height:40px;border-radius:50%;border:2px solid var(--tv-red);background:var(--paper,var(--surface));color:var(--tv-red);font-family:inherit;font-weight:700;font-size:12px;letter-spacing:.02em;display:grid;place-items:center;padding:0;cursor:grab;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;box-shadow:0 4px 10px rgba(0,0,0,.12)}
/* Nhấp nhô chỉ trên máy tính — trên điện thoại hoạt ảnh liên tục làm cuộn giật */
@media (hover:hover) and (pointer:fine){.tv-bubble{animation:tv-float 3.2s ease-in-out infinite}}
.tv-bubble.today{border-style:dashed}
.tv-bubble.habit{cursor:pointer;border-radius:12px}
.tv-bubble.untimed{border-color:var(--tv-accent);color:var(--tv-accent)}
.tv-bubble.untimed.sel{background:var(--tv-accent);color:#fff}
.tv-bubble.sel{background:var(--tv-red);color:#fff}
.tv-bubble.more{border-color:var(--rule);color:var(--ink);cursor:pointer;animation:none}
@keyframes tv-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}

/* Agenda tuần */
.wa{display:grid;gap:4px}
.wa-day{display:grid;grid-template-columns:64px minmax(0,1fr) auto;gap:12px;padding:14px 4px 18px;border-radius:14px;transition:background .15s}
.wa-day+.wa-day{border-top:1px solid var(--rule-soft)}
.wa-day.over{background:color-mix(in srgb,var(--tv-accent) 12%,transparent)}
.wa-day.past{opacity:.55}
.wa-date{display:grid;justify-items:start;align-content:start;gap:2px;background:none;border:none;padding:0;color:var(--ink);cursor:pointer;font:inherit;text-align:left}
.wa-dow{font-size:28px;font-weight:600;line-height:1}
.wa-num{font-size:17px;font-weight:600}
.wa-num small{font-size:13px;opacity:.45;font-weight:500}
.wa-today{margin-top:6px;font-size:11px;font-weight:700;color:#fff;background:var(--tv-red);padding:2px 8px;border-radius:6px}
.wa-items{display:grid;gap:4px;min-width:0}
.wa-item{position:relative;padding:8px 10px;border-radius:10px;cursor:pointer;min-height:44px;box-sizing:border-box;-webkit-touch-callout:none;user-select:none;-webkit-user-select:none}
.wa-item:active,.wa-item.sel{background:var(--rule-soft)}
.wa-t{font-size:15px;font-weight:500;line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wa-parent{font-size:11px;opacity:.5;margin-top:1px}
.wa-time{font-size:12px;opacity:.55;margin-top:2px;font-variant-numeric:tabular-nums}
.wa-note{font-size:12px;font-weight:600;color:var(--tv-accent);margin-top:2px}
.wa-note.now{color:var(--tv-red)}
.wa-item.next{padding-left:40px}
.wa-item.next::before{content:'';position:absolute;left:10px;top:18px;width:22px;height:2px;background:var(--tv-red);border-radius:2px}
.wa-item.done .wa-t{text-decoration:line-through;opacity:.45}
.wa-item.late .wa-t{color:var(--tv-red)}
.wa-empty{font:inherit;font-size:13px;opacity:.4;background:none;border:none;color:var(--ink);text-align:left;padding:10px;cursor:pointer}
.wa-journal{width:36px;height:36px;border:none;background:none;color:var(--ink);opacity:.25;border-radius:10px;cursor:pointer;display:grid;place-items:center}
.wa-journal.has{opacity:.8;color:var(--tv-accent)}

/* Ngày: dải chọn ngày */
.tv-strip-days{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-bottom:12px}
.tv-pill{font:inherit;border:none;background:none;color:var(--ink);border-radius:12px;padding:6px 0;min-height:48px;display:grid;justify-items:center;gap:1px;cursor:pointer}
.tv-pill span{font-size:11px;opacity:.55}
.tv-pill b{font-size:16px}
.tv-pill.past{opacity:.45}
.tv-pill.today b{color:var(--tv-red)}
.tv-pill.on{background:var(--ink);color:var(--paper,#fff);opacity:1}
.tv-pill.on span{opacity:.75}
.tv-pill.on.today b{color:inherit}

/* Timeline */
.tv-scroll{border-radius:12px}
/* Máy tính: timeline có khung cuộn riêng. Điện thoại: cuộn cùng trang, không lồng */
@media (min-width:760px){.tv-scroll{max-height:70vh;overflow-y:auto;overscroll-behavior:contain}}
.tv-tgrid{position:relative;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;cursor:crosshair}
.tv-strip{position:absolute;left:${GUTTER}px;right:0;border-radius:4px;pointer-events:none}
.tv-strip.over{background:color-mix(in srgb,var(--tv-accent) 18%,transparent)}
.tv-strip span{font-size:10px;font-weight:700;color:var(--tv-accent);padding-left:4px}
.tv-hourline{position:absolute;left:0;right:0;pointer-events:none}
.tv-hourline::after{content:'';position:absolute;left:${GUTTER}px;right:0;top:0;border-top:1px solid var(--rule-soft)}
.tv-hourline span{position:absolute;left:0;top:-7px;font-size:12px;font-weight:600;opacity:.8;font-variant-numeric:tabular-nums}
.tv-hourline.past span{opacity:.3}
.tv-now{position:absolute;left:0;right:0;height:0;z-index:3;pointer-events:none}
.tv-now::before{content:'';position:absolute;left:${GUTTER - 10}px;right:0;top:-1px;border-top:2px solid var(--tv-red)}
.tv-now-time{position:absolute;left:0;top:-9px;font-size:12px;font-weight:800;color:var(--tv-red);background:var(--paper,var(--surface));padding:0 3px 0 0;font-variant-numeric:tabular-nums}
.tv-now-next{position:absolute;right:0;top:-20px;font-size:11px;font-weight:700;color:var(--tv-red);background:var(--paper,var(--surface));padding:0 4px;border-radius:4px}
.tv-block{position:absolute;display:flex;align-items:flex-start;gap:6px;padding:6px 8px;border:none;border-left:3px solid var(--tv-accent);border-radius:8px;background:color-mix(in srgb,var(--tv-accent) 11%,var(--surface));color:var(--ink);cursor:pointer;overflow:hidden;z-index:2;box-sizing:border-box;-webkit-touch-callout:none}
.tv-block.event{border-left-color:var(--tv-red);background:color-mix(in srgb,var(--tv-red) 10%,var(--surface))}
.tv-block.habit{border-left-color:var(--rule-strong,var(--rule));background:var(--rule-soft)}
.tv-block.grab{touch-action:manipulation}
.tv-block .tick{flex:0 0 auto;transform:scale(.8);transform-origin:left center;margin-top:1px}
.tv-block.current{box-shadow:0 0 0 2px color-mix(in srgb,var(--tv-accent) 35%,transparent)}
.tv-block.done{opacity:.5}
.tv-block.done .tv-title{text-decoration:line-through}
.tv-block.late .tv-title{color:var(--tv-red)}
.tv-block.sel{outline:2px solid var(--ink);outline-offset:1px;z-index:4}
.tv-block-text{flex:1;min-width:0}
.tv-block .tv-title{font-size:14px;font-weight:600;line-height:1.3}
.tv-sub{font-size:11px;opacity:.75;font-variant-numeric:tabular-nums;margin-top:2px}
.tv-dur{margin-left:8px;color:var(--tv-red);font-weight:700}
.tv-ghost{position:absolute;left:${GUTTER}px;right:0;border:2px dashed var(--tv-accent);border-radius:8px;background:color-mix(in srgb,var(--tv-accent) 14%,transparent);font-size:11px;font-weight:700;color:var(--tv-accent);padding:2px 6px;z-index:5;pointer-events:none;box-sizing:border-box}
.tv-quick{position:absolute;left:${GUTTER}px;right:0;display:grid;gap:8px;z-index:6;background:var(--paper,var(--surface));padding:6px;border:1px solid var(--rule);border-radius:12px;box-shadow:0 8px 20px rgba(0,0,0,.16);cursor:auto}
.tv-quick-row{display:flex;gap:6px}
.tv-quick .field{flex:1;min-width:0;font-size:16px}
.tv-quick .btn{min-width:44px;min-height:44px}
.tv-untimed{margin-top:14px;display:grid;gap:4px}
.tv-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tv-icon{margin-right:5px;opacity:.55;font-size:.85em}
.tv-badge{font-size:10px;font-weight:700;padding:2px 7px;border-radius:99px;background:var(--tv-red);color:#fff;flex:0 0 auto}

/* Ghi chú */
.tv-placeholder{display:grid;gap:10px;justify-items:start}
.tv-placeholder .tv-panel-head{width:100%}
.tv-panel-head{display:flex;align-items:flex-start;gap:10px}
.tv-panel-head>.btn{flex:0 0 auto}
.tv-sheet-bg{position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:70;display:flex;align-items:flex-end}
.tv-sheet{width:100%;max-height:88vh;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;background:var(--paper,var(--surface));color:var(--ink);border-radius:20px 20px 0 0;padding:8px 16px calc(20px + env(safe-area-inset-bottom));box-shadow:0 -10px 30px rgba(0,0,0,.25);animation:tv-up .22s ease-out}
.tv-sheet .btn{min-height:44px}
.tv-grabber{width:40px;height:5px;border-radius:3px;background:var(--rule);margin:0 auto 12px}
@keyframes tv-up{from{transform:translateY(40px);opacity:.4}to{transform:none;opacity:1}}
.tv-durs{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.tv-goal{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600;margin-top:4px}
.tv-goal i{width:8px;height:8px;border-radius:50%;background:var(--area)}
.tv-goal span{font-weight:400;opacity:.55}
.tv-res{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.tv-res-chip{font-size:13px;padding:6px 12px;border-radius:99px;background:var(--rule-soft);color:var(--ink);text-decoration:none;min-height:34px;display:inline-flex;align-items:center}
.tv-chip{font:inherit;font-size:13px;padding:6px 12px;border-radius:99px;border:1px solid var(--rule);background:transparent;color:var(--ink);cursor:pointer;min-height:36px}
.tv-chip.on{background:var(--tv-accent);border-color:var(--tv-accent);color:#fff}
.tv-note{min-height:200px;resize:vertical;line-height:1.5;font-size:16px}

/* Nút + nổi, trong tầm ngón cái */
.tv-fab{position:fixed;right:max(18px,env(safe-area-inset-right));bottom:calc(18px + env(safe-area-inset-bottom));z-index:45;width:60px;height:60px;border-radius:18px;border:none;background:var(--tv-red);color:#fff;display:grid;place-items:center;box-shadow:0 10px 24px color-mix(in srgb,var(--tv-red) 40%,transparent);cursor:pointer}
.tv-fab svg{width:26px;height:26px}
.tv-fab:active{transform:scale(.95)}

/* Thanh trên cùng của Dashboard */
/* Nền đặc, KHÔNG dùng backdrop-filter: trên điện thoại nó vừa làm cuộn giật,
   vừa "nhốt" các lớp position:fixed bên trong (menu bấm không được) */
.wb-top{position:sticky;top:0;z-index:40;display:flex;align-items:center;gap:6px;padding:calc(6px + env(safe-area-inset-top)) 0 6px;background:var(--paper,#fff);border-bottom:1px solid var(--rule-soft)}
.wb-top .tv-iconbtn:last-child{margin-left:auto}
@media (prefers-reduced-motion:reduce){.tv-bubble,.tv-sheet{animation:none}}
`
