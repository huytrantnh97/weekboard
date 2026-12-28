/**
 * Bộ nhớ đệm dữ liệu trong phiên làm việc (mất khi tải lại trang).
 * Mở lại một trang đã xem thì hiện ngay dữ liệu lần trước, đồng thời tải
 * bản mới ở nền — không còn cảnh trang trống rồi mới đổ dữ liệu vào.
 */
const store = new Map()

export const peek = (key) => store.get(key)
export const put = (key, value) => { store.set(key, value); return value }
