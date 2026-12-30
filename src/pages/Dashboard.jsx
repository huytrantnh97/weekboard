import { useEffect, useMemo, useState } from 'react'
import { format } from 'date-fns'
import { DndContext, MouseSensor, TouchSensor, useSensor, useSensors,
         DragOverlay, pointerWithin, rectIntersection } from '@dnd-kit/core'
import {
  listStuff, listTopics, listHabitLogs, setDone, toggleHabitLog, isWeekPlanned,
  createStuff, listJournal, updateStuff,
} from '../lib/api'
import {
  horizons, buildWeek, bucketOf, isOverdue, sortStuff, iso, reflectWeek,
} from '../lib/dates'
import TodayView from '../components/TodayView'
import { stripDragId, parseDrop, hhmm } from '../lib/today'
import { peek, put } from '../lib/cache'
import StuffCard, { isLateToday } from '../components/StuffCard'
import GroupedItems from '../components/GroupedItems'
import Goals from '../components/Goals'
import StuffForm from '../components/StuffForm'
import ReflectModal from '../components/ReflectModal'
import SearchModal from '../components/SearchModal'
import {
  SearchIcon,
} from '../components/Icons'
import SettingsMenu from '../components/SettingsMenu'
import Habits from './Habits'

// Thứ tự khai báo ở đây chính là thứ tự hiển thị trên màn hình
const TITLES = {
  no_date:    'No date',
  next_week:  'Next week',
  in_a_month: 'In a month',
  later:      'In more than a month',
}

/**
 * active:     trang đang hiện (App giữ Dashboard luôn sống, chỉ ẩn khi sang tab khác).
 * refreshKey: đổi giá trị = tải lại dữ liệu ở nền (kéo xuống để làm mới).
 */
export default function Dashboard({ onOpenPlanning, onOpenDone, onOpenResources, onSignOut, meId,
                                    active = true, refreshKey = 0 }) {
  // Dữ liệu lần trước (nếu cùng tuần) — hiện ngay, tải bản mới ở nền
  const [snap] = useState(() => {
    const c = peek('dashboard')
    return c && c.week === iso(horizons().thisStart) ? c : null
  })
  const [editing, setEditing] = useState(undefined)   // undefined = đóng, null = thêm mới
  const [newDate, setNewDate] = useState(null)        // ngày điền sẵn khi thêm mới
  const [reflectOpen, setReflectOpen] = useState(false)
  // Tính lúc mở modal, không phải lúc dựng trang — nếu app mở suốt cả ngày
  // Chủ nhật thì mốc 20:00 vẫn được nhận đúng.
  const [reflectAt, setReflectAt] = useState(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [stuff, setStuff] = useState(snap?.stuff ?? [])
  const [topics, setTopics] = useState(snap?.topics ?? [])
  const [logs, setLogs] = useState(snap?.logs ?? [])
  const [planned, setPlanned] = useState(snap?.planned ?? true)
  const [journal, setJournal] = useState(snap?.journal ?? {})
  const [dragging, setDragging] = useState(null)
  const [habitsOpen, setHabitsOpen] = useState(false)
  const [loaded, setLoaded] = useState(!!snap)
  const [startupOpen, setStartupOpen] = useState(false)
  const h = useMemo(() => horizons(), [])

  const load = async () => {
    const [s, t, l, p, j] = await Promise.all([
      listStuff(), listTopics(),
      listHabitLogs(h.thisStart, h.nextEnd),
      isWeekPlanned(h.nextStart),
      listJournal(iso(h.thisStart), iso(h.thisEnd)),
    ])
    const jr = Object.fromEntries(j.map((e) => [e.entry_date, e.content]))
    setStuff(s); setTopics(t); setLogs(l); setPlanned(p); setLoaded(true)
    setJournal(jr)
    put('dashboard', { week: iso(h.thisStart), stuff: s, topics: t, logs: l, planned: p, journal: jr })
  }
  // Tải khi mở, khi quay lại từ tab khác, và khi kéo xuống để làm mới — luôn ở nền,
  // dữ liệu cũ vẫn hiện trong lúc chờ nên không bị nháy.
  useEffect(() => { if (active) load() }, [active, refreshKey])  // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Việc con (parent_id) chỉ tạo từ việc mẹ.
   *  - all:   mọi stuff, việc mẹ có thêm _kids = { done, total }, việc con có _parentTitle
   *  - roots: chỉ việc gốc — dùng cho các mục No date / Next week… và Goals
   * Việc con CÓ ngày vẫn hiện trên lịch (là việc thật cần làm); chưa có ngày thì
   * chỉ nằm trong việc mẹ.
   */
  const all = useMemo(() => {
    const kids = {}
    const title = {}
    for (const s of stuff) {
      title[s.id] = s.title
      if (s.parent_id) {
        const k = (kids[s.parent_id] ??= { done: 0, total: 0 })
        k.total++
        if (s.status === 'done') k.done++
      }
    }
    return stuff.map((s) => (kids[s.id] || s.parent_id
      ? { ...s, ...(kids[s.id] ? { _kids: kids[s.id] } : {}), ...(s.parent_id ? { _parentTitle: title[s.parent_id] } : {}) }
      : s))
  }, [stuff])
  const roots = useMemo(() => all.filter((s) => !s.parent_id), [all])

  const week = useMemo(() => buildWeek(h.thisStart, all, logs), [all, logs, h])
  const topicsById = useMemo(() => Object.fromEntries(topics.map((t) => [t.id, t])), [topics])

  // Các nhóm còn lại: bỏ habit (habit chỉ hiện trong lưới tuần) và bỏ việc đã xong
  const groups = useMemo(() => {
    const g = { next_week: [], in_a_month: [], later: [], no_date: [] }
    for (const s of roots) {
      if (s.type === 'habit' || s.status === 'done') continue
      const b = bucketOf(s, h)
      if (g[b]) g[b].push(s)
    }
    for (const k of Object.keys(g)) g[k] = sortStuff(g[k], h)
    return g
  }, [roots, h])

  const overdue = useMemo(
    () => sortStuff(all.filter((s) => s.type !== 'habit' && isOverdue(s, h)), h),
    [all, h])

  /**
   * Việc thuộc về tuần này nhưng CHƯA được xếp vào ngày cụ thể — thường do
   * quên lập kế hoạch hôm Chủ nhật. Trước đây nhóm 'this_week' không có chỗ
   * hiển thị nên những việc này biến mất khỏi màn hình.
   * Việc quá hạn đã có mục riêng nên không lặp lại ở đây.
   */
  const unscheduled = useMemo(
    () => sortStuff(roots.filter((s) =>
      s.type !== 'habit' && s.status === 'open' && !s.planned_date
      && bucketOf(s, h) === 'this_week' && !isOverdue(s, h)), h),
    [roots, h])

  // Stuff hôm nay đã qua giờ mà chưa xong (hiện đỏ trong lưới tuần)
  const lateToday = useMemo(() => {
    const now = new Date()
    return (week.find((d) => d.key === iso(h.today))?.items ?? [])
      .filter((it) => isLateToday(it, now)).length
  }, [week, h])

  /**
   * Nhắc xử lý khi vừa mở app: việc quá hạn + việc chưa có ngày (+ việc hôm nay
   * đã qua giờ). Mỗi phiên chỉ hiện một lần — kéo-để-làm-mới remount Dashboard
   * nên cờ phải nằm ở sessionStorage chứ không phải state.
   */
  useEffect(() => {
    if (!loaded) return
    if (overdue.length + groups.no_date.length + lateToday === 0) return
    let seen = false
    try { seen = sessionStorage.getItem('wb_startup_seen') === '1' } catch { /* bỏ qua */ }
    if (seen) return
    try { sessionStorage.setItem('wb_startup_seen', '1') } catch { /* bỏ qua */ }
    setStartupOpen(true)
  }, [loaded])  // eslint-disable-line react-hooks/exhaustive-deps

  const jumpTo = (id) => {
    setStartupOpen(false)
    setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }

  const toggle = async (item, on) => {
    if (item.type === 'habit') await toggleHabitLog(item.id, item.occurrence_date, on)
    else await setDone(item.id, on)
    load()
  }

  /** Mở form sửa. Habit trong lưới tuần → sửa quy tắc lặp của habit gốc. */
  const openEditor = (item) => setEditing(all.find((s) => s.id === item.id) ?? item)

  /** Nút + ở cột timeline: thêm session, điền sẵn ngày hôm nay. */
  const openNew = (dateKey) => { setNewDate(dateKey || iso(h.today)); setEditing(null) }

  /** Lưu ghi chú session (cột 2). Cập nhật tại chỗ, không tải lại cả trang. */
  const saveNote = async (item, note) => {
    const value = note.trim() ? note : null
    await updateStuff(item.id, { note: value })
    setStuff((prev) => prev.map((s) => (s.id === item.id ? { ...s, note: value } : s)))
  }

  /** Đổi thời lượng (phút) của session. */
  const setDuration = async (item, minutes) => {
    setStuff((prev) => prev.map((s) => (s.id === item.id ? { ...s, duration_min: minutes } : s)))
    await updateStuff(item.id, { duration_min: minutes })
  }

  /** Kéo trên timeline (của ngày đang xem) để tạo session mới. */
  const createSession = async ({ title, start, duration, date }) => {
    await createStuff({
      type: 'task', title, date_mode: 'single', start_date: date || iso(h.today),
      start_time: hhmm(start), duration_min: duration,
    })
    load()
  }

  const closeEditor = () => { setEditing(undefined); setNewDate(null) }
  const afterWrite = () => { closeEditor(); load() }

  // Chuột: rê 6px mới là kéo (bấm vẫn là click).
  // Cảm ứng: giữ 0,25s rồi kéo — để vuốt vẫn cuộn trang bình thường.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  )

  // Thả theo vị trí ngón tay/con trỏ (chính xác tới từng khung 15 phút);
  // nếu không trúng chỗ nào thì xét phần giao nhau như trước.
  const collision = (args) => {
    const hit = pointerWithin(args)
    return hit.length ? hit : rectIntersection(args)
  }

  /**
   * Kéo một việc vào ô ngày (lưới tuần, "Ngày mai") hoặc khung giờ trên
   * timeline hôm nay = dời hẳn nó sang đó.
   * Không chỉ đặt planned_date: với việc có ngày cụ thể hoặc đã quá hạn,
   * start/end vẫn nằm ở chỗ cũ thì nó sẽ tiếp tục bị tính là quá hạn.
   * id kéo có thể mang tiền tố (tl:, bb:) — xem lib/today.js.
   */
  const onDragEnd = async ({ active, over }) => {
    setDragging(null)
    if (!over) return
    const item = stuff.find((s) => s.id === stripDragId(active.id))
    if (!item || item.type === 'habit') return

    const { date: d, time } = parseDrop(over.id, iso(h.today))
    const sameTime = time === undefined
      || (item.start_time?.slice(0, 5) ?? null) === time
    if (d === item.planned_date && sameTime) return

    const patch = { planned_date: d, position: Date.now() }
    if (time !== undefined) patch.start_time = time
    if (item.date_mode === 'single') {
      patch.start_date = d; patch.end_date = d
    } else if (item.date_mode === 'range' || item.date_mode === 'month') {
      // Nới khoảng cho chứa ngày mới, nếu không trigger của DB sẽ từ chối
      if (item.start_date > d) patch.start_date = d
      if (item.end_date < d) patch.end_date = d
    }

    setStuff((prev) => prev.map((x) =>
      x.id === item.id ? { ...x, ...patch } : x))
    await updateStuff(item.id, patch)
    load()
  }

  const isSunday = new Date().getDay() === 0

  // Tab Habits: thay cả màn hình chính, quay lại thì tải lại dữ liệu
  if (habitsOpen) {
    return (
      <Habits habits={roots.filter((s) => s.type === 'habit')}
              logs={logs} weekStart={h.thisStart} today={h.today}
              topics={topics} meId={meId}
              onToggle={toggle} onChanged={load}
              onBack={() => { setHabitsOpen(false); load() }} />
    )
  }

  return (
    <div className="app">
      {/* Thanh trên cùng tối giản, dính khi cuộn: ☰ menu gom mọi lối đi phụ · 🔍 tìm kiếm */}
      <header className="wb-top">
        <SettingsMenu onSignOut={onSignOut}
                      onOpenPlanning={onOpenPlanning}
                      planAlert={!planned && isSunday}
                      onOpenHabits={() => setHabitsOpen(true)}
                      onOpenDone={onOpenDone}
                      onOpenResources={onOpenResources}
                      onOpenReflect={() => { setReflectAt(reflectWeek()); setReflectOpen(true) }} />
        <span className="eyebrow" style={{ marginLeft: 4 }}>
          Tuần {format(h.thisStart, 'd/M')} – {format(h.thisEnd, 'd/M')}
        </span>
        <button type="button" className="tv-iconbtn" title="Tìm kiếm" aria-label="Tìm kiếm"
                onClick={() => setSearchOpen(true)}>
          <SearchIcon />
        </button>
      </header>

      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        onDragStart={({ active }) =>
          setDragging(stuff.find((s) => s.id === stripDragId(active.id)))}
        onDragEnd={onDragEnd}
      >
        <TodayView
          days={week}
          todayKey={iso(h.today)}
          overdue={overdue}
          onToggle={toggle}
          onEdit={openEditor}
          onAdd={openNew}
          onCreate={createSession}
          onSaveNote={saveNote}
          onSetDuration={setDuration}
          journalByDate={journal}
          onJournalChange={load}
          onChanged={load}
          onOpenStuff={openEditor}
          goalsById={topicsById} />

      {unscheduled.length > 0 && (
        <Section title="Chưa sắp lịch" count={unscheduled.length}
                 hint="thuộc tuần này, chưa xếp vào ngày nào">
          <GroupedItems items={unscheduled} topicsById={topicsById} collapsible draggable
                        onToggle={toggle} onOpen={openEditor} />
        </Section>
      )}

      {Object.entries(TITLES).map(([key, title]) => (
        <Section key={key} id={`sec-${key}`} title={title} count={loaded ? groups[key].length : '…'}
                 hint={key === 'next_week'
                   ? `${format(h.nextStart, 'd/M')} – ${format(h.nextEnd, 'd/M')}`
                   : key === 'in_a_month'
                     ? `đến ${format(h.monthEnd, 'd/M/yyyy')}`
                     : ''}>
          {!loaded
            ? <Skeleton rows={2} />
            : groups[key].length === 0
            ? <div className="empty">Chưa có gì.</div>
            : <GroupedItems items={groups[key]} topicsById={topicsById} collapsible draggable
                            onToggle={toggle} onOpen={openEditor} />}
        </Section>
      ))}

        <DragOverlay>
          {dragging && <StuffCard item={dragging} />}
        </DragOverlay>
      </DndContext>

      {/* Bảng "topics" trong database = GOALS; mỗi goal thuộc 1 trong 5 Area */}
      <Section title="Goals to Brainstorm" count={topics.length}>
        <Goals goals={topics} stuff={roots} onChanged={load} onOpenStuff={openEditor} />
      </Section>

      {editing !== undefined && (
        <div className="modal-bg" onClick={closeEditor}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <StuffForm key={editing?.id ?? 'new'} item={editing} topics={topics} meId={meId}
                       onOpenStuff={openEditor} onChanged={load}
                       defaultDate={editing === null ? newDate : null}
                       onSaved={afterWrite} onDeleted={afterWrite} onCancel={closeEditor} />
          </div>
        </div>
      )}

      {startupOpen && (
        <div className="modal-bg" onClick={() => setStartupOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}
               style={{ display: 'grid', gap: 12 }}>
            <h2>Có việc cần xử lý</h2>
            <p className="card-meta" style={{ margin: 0 }}>
              Dành chút thời gian xếp lịch lại hoặc ưu tiên làm ngay nhé.
            </p>
            {lateToday > 0 && (
              <div style={{ color: 'var(--danger)', fontWeight: 600 }}>
                {lateToday} việc hôm nay đã qua giờ
              </div>
            )}
            {overdue.length > 0 && (
              <button type="button" className="btn" style={{ justifyContent: 'space-between', display: 'flex' }}
                      onClick={() => jumpTo('today-view')}>
                <span style={{ color: 'var(--danger)' }}>Quá hạn (vòng tròn đỏ)</span><b>{overdue.length}</b>
              </button>
            )}
            {groups.no_date.length > 0 && (
              <button type="button" className="btn" style={{ justifyContent: 'space-between', display: 'flex' }}
                      onClick={() => jumpTo('sec-no_date')}>
                <span>Chưa có ngày</span><b>{groups.no_date.length}</b>
              </button>
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn primary"
                      onClick={() => { setStartupOpen(false); onOpenPlanning?.() }}>
                Lập kế hoạch
              </button>
              <button type="button" className="btn ghost" style={{ marginLeft: 'auto' }}
                      onClick={() => setStartupOpen(false)}>Để sau</button>
            </div>
          </div>
        </div>
      )}

      {reflectOpen && reflectAt && (
        // Trước 20:00 CN: xem tuần đã kết thúc. Từ 20:00 CN: tuần vừa được
        // tổng kết xong. Xem lib/dates.js → reflectWeek().
        <ReflectModal weekStart={reflectAt.weekStart}
                      label={reflectAt.current ? 'tuần này' : 'tuần trước'}
                      canGenerate={reflectAt.current}
                      onClose={() => setReflectOpen(false)} />
      )}

      {searchOpen && (
        <SearchModal onClose={() => setSearchOpen(false)}
                     onOpenStuff={(item) => setEditing(item)} />
      )}
    </div>
  )
}





/** Khung xám mờ trong lúc tải lần đầu — thay cho chữ "Chưa có gì" bị nháy sai. */
function Skeleton({ rows = 2 }) {
  return Array.from({ length: rows }, (_, i) => (
    <div key={i} className="skel" style={{ height: 44, width: i ? '70%' : '100%' }} />
  ))
}

function Section({ id, title, count, hint, children }) {
  return (
    <section className="section" id={id}>
      <div className="section-head">
        <h2>{title}</h2>
        {hint && <span className="eyebrow">{hint}</span>}
        <span className="count">{count}</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
        {children}
      </div>
    </section>
  )
}
