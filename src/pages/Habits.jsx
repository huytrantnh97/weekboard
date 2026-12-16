import { useMemo, useState } from 'react'
import { addDays, format, getISODay } from 'date-fns'
import { DAY_LABEL, iso } from '../lib/dates'
import StuffForm from '../components/StuffForm'
import { BackIcon, PlusIcon } from '../components/Icons'

/** Habit có rơi vào ngày d không — cùng quy tắc với lưới tuần và widget. */
export function occursOn(hb, d) {
  const k = iso(d)
  if (hb.repeat_from && k < hb.repeat_from) return false
  if (hb.repeat_until && k > hb.repeat_until) return false
  if (hb.freq === 'weekly') return (hb.by_weekday || []).includes(getISODay(d))
  if (hb.freq === 'monthly') {
    const dom = d.getDate()
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
    return (hb.by_monthday || []).some((n) => n === dom || (n === 32 && dom === last))
  }
  return false
}

const dm = (s) => (s ? `${+s.slice(8, 10)}/${+s.slice(5, 7)}/${s.slice(0, 4)}` : '')
const durText = (m) => (m < 60 ? `${m} phút` : m % 60 ? `${Math.floor(m / 60)}g${String(m % 60).padStart(2, '0')}` : `${m / 60} giờ`)

/** Mô tả quy tắc lặp bằng chữ: "Mỗi ngày", "T2, T4, T6", "Ngày 5, cuối tháng"… */
function ruleText(hb) {
  if (hb.freq === 'weekly') {
    const days = [...(hb.by_weekday || [])].sort((a, b) => a - b)
    if (days.length === 7) return 'Mỗi ngày'
    if (days.length === 0) return 'Hằng tuần · chưa chọn thứ'
    if (days.join() === '1,2,3,4,5') return 'Các ngày trong tuần (T2–T6)'
    if (days.join() === '6,7') return 'Cuối tuần'
    return `Hằng tuần · ${days.map((d) => DAY_LABEL[d]).join(', ')}`
  }
  if (hb.freq === 'monthly') {
    const days = [...(hb.by_monthday || [])].sort((a, b) => a - b)
    if (days.length === 0) return 'Hằng tháng · chưa chọn ngày'
    return `Hằng tháng · ${days.map((n) => (n === 32 ? 'cuối tháng' : `ngày ${n}`)).join(', ')}`
  }
  return 'Lặp lại'
}

/**
 * Tab "Habits": mọi việc lặp lại. Bấm vào một habit để sửa quy tắc lặp;
 * chấm theo ngày của tuần này để đánh dấu đã làm.
 */
export default function Habits({ habits, logs, weekStart, today, topics, meId,
                                 onToggle, onChanged, onBack }) {
  const [editing, setEditing] = useState(undefined)   // undefined = đóng, null = thêm mới

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart])
  const done = useMemo(() => new Set(logs.map((l) => `${l.habit_id}|${l.occurrence_date}`)), [logs])
  const todayIso = iso(today)

  const byTime = (a, b) =>
    (a.start_time ?? '99').localeCompare(b.start_time ?? '99') || a.title.localeCompare(b.title, 'vi')
  const active = habits.filter((hb) => !hb.repeat_until || hb.repeat_until >= todayIso).sort(byTime)
  const ended = habits.filter((hb) => hb.repeat_until && hb.repeat_until < todayIso).sort(byTime)

  const close = () => setEditing(undefined)
  const afterWrite = () => { close(); onChanged?.() }

  return (
    <div className="app">
      <style>{CSS}</style>
      <header style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div className="eyebrow">Tuần {format(days[0], 'd/M')} – {format(days[6], 'd/M/yyyy')}</div>
          <h1>Habits</h1>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <button className="btn icon-btn" onClick={() => setEditing(null)}
                  title="Thêm habit" aria-label="Thêm habit"><PlusIcon /></button>
          <button className="btn ghost icon-btn" onClick={onBack}
                  title="Quay lại" aria-label="Quay lại"><BackIcon /></button>
        </div>
      </header>

      {habits.length === 0 && (
        <div className="empty" style={{ marginTop: 16 }}>Chưa có habit nào. Bấm + để thêm.</div>
      )}

      {active.length > 0 && (
        <div className="hb-list">
          {active.map((hb) => (
            <HabitCard key={hb.id} hb={hb} days={days} done={done} todayIso={todayIso}
                       topic={topics.find((t) => t.id === hb.topic_id)}
                       onOpen={() => setEditing(hb)} onToggle={onToggle} />
          ))}
        </div>
      )}

      {ended.length > 0 && (
        <>
          <div className="eyebrow" style={{ marginTop: 24 }}>Đã kết thúc · {ended.length}</div>
          <div className="hb-list" style={{ opacity: 0.6 }}>
            {ended.map((hb) => (
              <HabitCard key={hb.id} hb={hb} days={days} done={done} todayIso={todayIso}
                         topic={topics.find((t) => t.id === hb.topic_id)}
                         onOpen={() => setEditing(hb)} onToggle={onToggle} />
            ))}
          </div>
        </>
      )}

      {editing !== undefined && (
        <div className="modal-bg" onClick={close}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <StuffForm item={editing} topics={topics} meId={meId} defaultType="habit"
                       onSaved={afterWrite} onDeleted={afterWrite} onCancel={close} />
          </div>
        </div>
      )}
    </div>
  )
}

function HabitCard({ hb, days, done, todayIso, topic, onOpen, onToggle }) {
  const scheduled = days.filter((d) => occursOn(hb, d))
  const doneCount = scheduled.filter((d) => done.has(`${hb.id}|${iso(d)}`)).length
  const meta = [
    hb.start_time?.slice(0, 5),
    hb.start_time && durText(Number(hb.duration_min) > 0 ? Number(hb.duration_min) : 30),
    hb.repeat_from && `từ ${dm(hb.repeat_from)}`,
    hb.repeat_until && `đến ${dm(hb.repeat_until)}`,
  ].filter(Boolean).join(' · ')

  return (
    <div className="hb-card" role="button" tabIndex={0} onClick={onOpen}
         onKeyDown={(e) => { if (e.key === 'Enter') onOpen() }}>
      <div className="hb-main">
        <div className="hb-title">{hb.title}</div>
        <div className="hb-rule">{ruleText(hb)}</div>
        {meta && <div className="card-meta">{meta}</div>}
        {topic && <span className="hb-tag">{topic.title}</span>}
      </div>

      <div className="hb-week" onClick={(e) => e.stopPropagation()}>
        <div className="hb-count">
          {scheduled.length > 0 ? `${doneCount}/${scheduled.length} tuần này` : 'Không có lịch tuần này'}
        </div>
        <div className="hb-dots">
          {days.map((d) => {
            const k = iso(d)
            const on = occursOn(hb, d)
            const isDone = done.has(`${hb.id}|${k}`)
            const future = k > todayIso
            const missed = on && !isDone && k < todayIso
            return (
              <button key={k} type="button"
                      className={['hb-dot', on ? 'on' : '', isDone ? 'done' : '', missed ? 'missed' : '',
                                  k === todayIso ? 'today' : ''].join(' ')}
                      disabled={!on || future}
                      title={`${DAY_LABEL[getISODay(d)]} ${format(d, 'd/M')}${on ? (isDone ? ' · đã làm' : future ? '' : ' · chưa làm') : ' · không có lịch'}`}
                      onClick={() => onToggle({ ...hb, occurrence_date: k }, !isDone)}>
                <span>{DAY_LABEL[getISODay(d)]}</span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

// Dùng biến màu của theme nên tự đổi theo nền sáng/tối.
const CSS = `
.hb-list{margin-top:16px;display:grid;gap:10px}
.hb-card{display:flex;gap:14px;align-items:center;flex-wrap:wrap;padding:14px;border:1px solid var(--rule);border-radius:12px;background:var(--surface);color:var(--ink);cursor:pointer}
.hb-main{flex:1;min-width:180px;display:grid;gap:3px;justify-items:start}
.hb-title{font-weight:600}
.hb-rule{font-size:13px;color:var(--accent,var(--pine,#2f6b56));font-weight:600}
.hb-tag{font-size:11px;padding:2px 8px;border-radius:99px;background:var(--rule-soft);margin-top:2px}
.hb-week{display:grid;gap:6px;justify-items:end;cursor:default}
.hb-count{font-size:12px;opacity:.65}
.hb-dots{display:flex;gap:4px}
.hb-dot{width:30px;height:30px;border-radius:50%;border:1px dashed var(--rule);background:transparent;color:var(--ink);font:inherit;font-size:10px;padding:0;display:grid;place-items:center;opacity:.35}
.hb-dot.on{border-style:solid;opacity:1;cursor:pointer}
.hb-dot.on:disabled{cursor:default}
.hb-dot.done{background:var(--accent,var(--pine,#2f6b56));border-color:var(--accent,var(--pine,#2f6b56));color:#fff}
.hb-dot.missed{border-color:var(--danger);color:var(--danger)}
.hb-dot.today{box-shadow:0 0 0 2px color-mix(in srgb,var(--accent,var(--pine,#2f6b56)) 35%,transparent)}
@media (max-width:520px){.hb-week{justify-items:start;width:100%}}
`
