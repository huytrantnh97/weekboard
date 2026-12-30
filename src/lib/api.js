import { createClient } from '@supabase/supabase-js'
import { iso } from './dates'

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
)

const ok = ({ data, error }) => { if (error) throw error; return data }

/* ----------------------------- STUFF ----------------------------- */

export const listStuff = () =>
  supabase.from('stuff').select('*')
    .neq('status', 'cancelled')
    .order('position', { ascending: true })
    .then(ok)

export const createStuff = (payload) =>
  supabase.from('stuff').insert(normalise(payload)).select().single().then(ok)

export const updateStuff = (id, patch) =>
  supabase.from('stuff').update(patch).eq('id', id).select().single().then(ok)

export const deleteStuff = (id) =>
  supabase.from('stuff').delete().eq('id', id).then(ok)

export const setDone = (id, done) =>
  updateStuff(id, { status: done ? 'done' : 'open' })

/** Kéo thả: gán stuff vào một ngày, đặt cuối danh sách ngày đó. */
export const moveToDay = (id, date, position) =>
  updateStuff(id, { planned_date: date ? iso(date) : null, position })

/** Đúng các cột có thật trong bảng stuff. Mọi field khác của form bị loại bỏ. */
const STUFF_COLUMNS = [
  'topic_id', 'parent_id', 'type', 'title', 'note', 'link', 'status',
  'date_mode', 'start_date', 'end_date', 'start_time', 'duration_min', 'deadline', 'planned_date', 'position',
  'freq', 'by_weekday', 'by_monthday', 'repeat_from', 'repeat_until',
]

/**
 * Chuẩn hoá dữ liệu form → đúng ràng buộc của DB.
 * date_mode: 'none' | 'single' | 'range' | 'month'
 */
export function normalise(f) {
  const out = { ...f }

  if (f.type === 'habit') {
    out.date_mode = 'none'
    out.start_date = out.end_date = null
    out.repeat_from ||= iso(new Date())
  } else if (f.date_mode === 'single') {
    out.end_date = f.start_date
  } else if (f.date_mode === 'month' && f.month) {
    const [y, m] = f.month.split('-').map(Number)   // input type="month" → '2026-09'
    out.start_date = iso(new Date(y, m - 1, 1))
    out.end_date = iso(new Date(y, m, 0))
  } else if (f.date_mode === 'none') {
    out.start_date = out.end_date = null
  }

  // Chỉ giữ lại các cột có thật, và bỏ chuỗi rỗng (Postgres cần null)
  const clean = {}
  for (const k of STUFF_COLUMNS) {
    if (out[k] === undefined) continue
    clean[k] = out[k] === '' ? null : out[k]
  }
  return clean
}

/* -------------------------------- VIỆC CON -------------------------------- */

/** Việc con của một việc mẹ (chỉ một cấp). */
export const listChildren = (parentId) =>
  supabase.from('stuff').select('*').eq('parent_id', parentId)
    .neq('status', 'cancelled').order('position', { ascending: true }).then(ok)

/** Tạo việc con từ việc mẹ — kế thừa Goal của việc mẹ. */
export const createChild = (parent, title) =>
  createStuff({
    type: 'task', title, parent_id: parent.id, topic_id: parent.topic_id ?? null,
    date_mode: 'none', position: Date.now(),
  })

/* ------------------------- LINK STUFF ↔ RESOURCE ------------------------ */

/** Resource đã gắn với một stuff. */
export const listLinkedResources = async (stuffId) => {
  const rows = await supabase.from('stuff_resources')
    .select('resource_id').eq('stuff_id', stuffId).then(ok)
  if (rows.length === 0) return []
  return supabase.from('resources').select('*')
    .in('id', rows.map((r) => r.resource_id)).then(ok)
}

export const linkResource = (stuffId, resourceId) =>
  supabase.from('stuff_resources')
    .upsert({ stuff_id: stuffId, resource_id: resourceId },
            { onConflict: 'stuff_id,resource_id' }).then(ok)

/**
 * Báo Telegram cho người vừa được chia sẻ. Gọi sau khi chia sẻ thành công.
 * Lỗi ở đây KHÔNG được làm hỏng việc chia sẻ — xem cách gọi trong ShareBox.
 */
export const notifyShare = async (kind, id, email) => {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new Error('Chưa đăng nhập')

  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/notify-share`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ kind, id, email }),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export const unlinkResource = (stuffId, resourceId) =>
  supabase.from('stuff_resources').delete()
    .eq('stuff_id', stuffId).eq('resource_id', resourceId).then(ok)

/* ------------------------------ GOALS ------------------------------ */
// Bảng "topics" trong database chính là bảng GOALS (giữ tên cũ cho tương thích).
// Mỗi goal có area: health | career | finance | belongings | relationship.

export const listTopics = () =>
  supabase.from('topics').select('*').eq('status', 'open')
    .order('position').then(ok)

export const createTopic = (title, area = null) =>
  supabase.from('topics')
    .insert({ title, area, position: Date.now() }).select().single().then(ok)

export const updateTopic = (id, patch) =>
  supabase.from('topics').update(patch).eq('id', id).select().single().then(ok)

export const archiveTopic = (id) =>
  updateTopic(id, { status: 'archived' })

/** Xoá hẳn. Stuff thuộc topic không mất — topic_id chỉ bị gỡ về null. */
export const deleteTopic = (id) =>
  supabase.from('topics').delete().eq('id', id).then(ok)

export const listArchivedTopics = () =>
  supabase.from('topics').select('*').eq('status', 'archived')
    .order('created_at', { ascending: false }).then(ok)

export const restoreTopic = (id) => updateTopic(id, { status: 'open' })

/* ------------------------------ ĐÃ XONG (stuff) ------------------------- */

export const listDoneStuff = () =>
  supabase.from('stuff').select('*').eq('status', 'done')
    .order('completed_at', { ascending: false }).then(ok)

/* -------------------------------- CHIA SẺ -------------------------------- */

export const listShares = (stuffId) =>
  supabase.from('stuff_shares').select('*').eq('stuff_id', stuffId).then(ok)

/** email đã được chuẩn hoá (toEmail) từ phía component gọi hàm này. */
export const shareStuff = (stuffId, email) =>
  supabase.rpc('share_stuff', { p_stuff_id: stuffId, p_email: email }).then(ok)

/** Email của các user khác, để chọn nhanh khi chia sẻ (cần chạy list_users.sql). */
export const listShareTargets = () =>
  supabase.rpc('list_share_targets').then(ok).then((rows) => rows.map((r) => r.email))

export const unshareStuff = (stuffId, email) =>
  supabase.from('stuff_shares').delete()
    .eq('stuff_id', stuffId).eq('shared_with_email', email).then(ok)

/* -------------------------------- SEARCH --------------------------------- */

/**
 * PostgREST dùng dấu phẩy và ngoặc làm cú pháp trong .or(), nên phải loại
 * chúng khỏi từ khoá người dùng gõ, nếu không câu truy vấn sẽ vỡ.
 */
const safeTerm = (q) => q.trim().replace(/[,()*\\]/g, ' ').trim()

/** Tìm trên mọi loại dữ liệu cùng lúc. Trả về object đã gom nhóm. */
export async function searchAll(query) {
  const q = safeTerm(query)
  if (q.length < 2) return { stuff: [], journal: [], resources: [], reflections: [], topics: [] }
  const like = `%${q}%`

  const [stuff, journal, resources, reflections, topics, tagHits] = await Promise.all([
    supabase.from('stuff').select('*')
      .or(`title.ilike.${like},note.ilike.${like},link.ilike.${like}`)
      .limit(40).then(ok),
    supabase.from('journal_entries').select('*')
      .ilike('content', like).order('entry_date', { ascending: false }).limit(20).then(ok),
    supabase.from('resources').select('*')
      .or(`title.ilike.${like},note.ilike.${like},url.ilike.${like}`)
      .limit(20).then(ok),
    supabase.from('reflections').select('*')
      .ilike('content', like).order('week_start', { ascending: false }).limit(10).then(ok),
    supabase.from('topics').select('*')
      .or(`title.ilike.${like},note.ilike.${like}`).limit(10).then(ok),
    // Resource gắn Topic có tên khớp từ khoá
    supabase.from('resource_tags').select('id, name').ilike('name', like).limit(10)
      .then(ok).catch(() => []),
  ])

  let byTopic = []
  if (tagHits.length) {
    const links = await supabase.from('resource_tag_links').select('resource_id, tag_id')
      .in('tag_id', tagHits.map((t) => t.id)).then(ok).catch(() => [])
    const ids = [...new Set(links.map((l) => l.resource_id))].filter((id) => !resources.some((r) => r.id === id))
    if (ids.length) {
      const nameOf = Object.fromEntries(tagHits.map((t) => [t.id, t.name]))
      const viaOf = Object.fromEntries(links.map((l) => [l.resource_id, nameOf[l.tag_id]]))
      byTopic = (await supabase.from('resources').select('*').in('id', ids.slice(0, 20)).then(ok))
        .map((r) => ({ ...r, _viaTopic: viaOf[r.id] }))
    }
  }
  return { stuff, journal, resources: [...resources, ...byTopic], reflections, topics }
}

/* ------------------------------- REFLECT --------------------------------- */

export const listReflections = () =>
  supabase.from('reflections').select('*')
    .order('week_start', { ascending: true }).then(ok)

/** Xoá theo danh sách week_start ('yyyy-MM-dd'). */
export const deleteReflections = (weekStarts) =>
  supabase.from('reflections').delete().in('week_start', weekStarts).then(ok)

/** null = chưa có báo cáo cho tuần này. */
export const getReflection = (weekStartIso) =>
  supabase.from('reflections').select('*')
    .eq('week_start', weekStartIso).maybeSingle().then(ok)

/* -------------------------------- RESOURCES ------------------------------ */

export const listResources = () =>
  supabase.from('resources').select('*')
    .order('position', { ascending: false }).then(ok)

export const createResource = (payload) =>
  supabase.from('resources')
    .insert({ ...payload, position: Date.now() }).select().single().then(ok)

export const updateResource = (id, patch) =>
  supabase.from('resources').update(patch).eq('id', id).select().single().then(ok)

export const deleteResource = (id) =>
  supabase.from('resources').delete().eq('id', id).then(ok)

/* ---------------------- TOPICS CỦA RESOURCE (nhãn lọc) -------------------- */

export const listResourceTags = () =>
  supabase.from('resource_tags').select('*').order('name').then(ok)

/** Tạo topic mới; trùng tên (không phân biệt hoa thường) thì trả về topic có sẵn. */
export async function ensureResourceTag(name) {
  const n = name.trim()
  const all = await listResourceTags()
  const found = all.find((t) => t.name.toLowerCase() === n.toLowerCase())
  if (found) return found
  return supabase.from('resource_tags').insert({ name: n }).select().single().then(ok)
}

export const deleteResourceTag = (id) =>
  supabase.from('resource_tags').delete().eq('id', id).then(ok)

/** Mọi cặp resource ↔ topic của người đang đăng nhập. */
export const listResourceTagLinks = () =>
  supabase.from('resource_tag_links').select('resource_id, tag_id').then(ok)

/** Đặt lại toàn bộ topic của một resource. */
export async function setResourceTags(resourceId, tagIds) {
  await supabase.from('resource_tag_links').delete().eq('resource_id', resourceId).then(ok)
  if (!tagIds.length) return
  await supabase.from('resource_tag_links')
    .insert(tagIds.map((tag_id) => ({ resource_id: resourceId, tag_id }))).then(ok)
}

export const listResourceShares = (resourceId) =>
  supabase.from('resource_shares').select('*')
    .eq('resource_id', resourceId).then(ok)

export const shareResource = (resourceId, email) =>
  supabase.rpc('share_resource',
    { p_resource_id: resourceId, p_email: email }).then(ok)

export const unshareResource = (resourceId, email) =>
  supabase.from('resource_shares').delete()
    .eq('resource_id', resourceId).eq('shared_with_email', email).then(ok)

/* ------------------------------ USER SETTINGS ---------------------------- */

export const getSettings = () =>
  supabase.from('user_settings').select('*').maybeSingle().then(ok)

export const saveSettings = (patch) =>
  supabase.from('user_settings')
    .upsert(patch, { onConflict: 'user_id' }).select().single().then(ok)

/* ------------------------------ DAILY JOURNAL ---------------------------- */

export const listJournal = (fromIso, toIso) =>
  supabase.from('journal_entries').select('*')
    .gte('entry_date', fromIso).lte('entry_date', toIso).then(ok)

/** Xoá theo danh sách entry_date ('yyyy-MM-dd'). */
export const deleteJournalEntries = (dates) =>
  supabase.from('journal_entries').delete().in('entry_date', dates).then(ok)

/** Chỉ lấy các ngày ĐÃ QUA (không gồm hôm nay). */
export const listJournalBefore = (beforeIso) =>
  supabase.from('journal_entries').select('*')
    .lt('entry_date', beforeIso).order('entry_date', { ascending: true }).then(ok)

export const listAllJournalUpTo = (toIso) =>
  supabase.from('journal_entries').select('*')
    .lte('entry_date', toIso).order('entry_date', { ascending: true }).then(ok)

/** Nội dung rỗng → xoá hẳn dòng ghi chú của ngày đó thay vì để lại dòng trống. */
export const saveJournal = (entryDateIso, content) => {
  const text = content.trim()
  return text
    ? supabase.from('journal_entries')
        .upsert({ entry_date: entryDateIso, content: text }, { onConflict: 'user_id,entry_date' })
        .select().single().then(ok)
    : supabase.from('journal_entries').delete().eq('entry_date', entryDateIso).then(ok)
}

/**
 * Gọi Edge Function để tạo báo cáo ngay cho CHÍNH người đang đăng nhập
 * (không đợi tới 20h Chủ nhật). Ném lỗi nếu thiếu cấu hình/API key.
 */
export const triggerReflect = async () => {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new Error('Chưa đăng nhập')

  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/weekly-reflect`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
    },
    body: '{}',
  })
  if (!res.ok) {
    const body = await res.text()
    let msg = body
    try { msg = JSON.parse(body).error ?? body } catch { /* giữ nguyên text */ }
    throw new Error(msg)
  }
  return res.json()
}

/* --------------------------- HABIT LOGS -------------------------- */

export const listHabitLogs = (from, to) =>
  supabase.from('habit_logs').select('*')
    .gte('occurrence_date', iso(from))
    .lte('occurrence_date', iso(to))
    .then(ok)

export const toggleHabitLog = (habitId, date, on) =>
  on
    ? supabase.from('habit_logs')
        .upsert({ habit_id: habitId, occurrence_date: date },
                { onConflict: 'habit_id,occurrence_date' }).then(ok)
    : supabase.from('habit_logs').delete()
        .eq('habit_id', habitId).eq('occurrence_date', date).then(ok)

/* --------------------------- WEEK PLANS -------------------------- */

export const isWeekPlanned = async (weekStart) => {
  const { data } = await supabase.from('week_plans').select('week_start')
    .eq('week_start', iso(weekStart)).maybeSingle()
  return !!data
}

export const markWeekPlanned = (weekStart) =>
  supabase.from('week_plans')
    .upsert({ week_start: iso(weekStart) }, { onConflict: 'user_id,week_start' })
    .then(ok)
