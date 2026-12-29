/**
 * 5 Areas cố định. Mỗi Goal thuộc đúng 1 Area (cột topics.area trong database).
 */
export const AREAS = [
  { key: 'health',       label: 'Health',       vi: 'Sức khoẻ',     color: '#3FA37A' },
  { key: 'career',       label: 'Career',       vi: 'Sự nghiệp',    color: '#4C7BD9' },
  { key: 'finance',      label: 'Finance',      vi: 'Tài chính',    color: '#D9A13B' },
  { key: 'belongings',   label: 'Belongings',   vi: 'Tài sản',      color: '#9A6BD1' },
  { key: 'relationship', label: 'Relationship', vi: 'Mối quan hệ',  color: '#E0607E' },
]

export const areaOf = (key) => AREAS.find((a) => a.key === key) ?? null
