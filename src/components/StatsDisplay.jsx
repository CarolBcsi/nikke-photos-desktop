export const growthColumns = [
  { key: 'stars', label: '星级' },
  { key: 'fav', label: '收藏品' },
  { key: 'skills', label: '技能等级' },
  { key: 'affection', label: '好感度' },
  { key: 'gear', label: '装备' },
]

const storageKey = 'nikke-photos:stats-hidden-columns-v1'

export function loadHiddenColumns() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey))
    if (Array.isArray(saved)) return saved
  } catch (error) {
    console.warn('无法读取统计显示设置', error)
  }
  return []
}

export default function StatsDisplay({ hidden, onChange, onError }) {
  function toggle(key) {
    const next = hidden.includes(key) ? hidden.filter(item => item !== key) : [...hidden, key]
    onChange(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      onError('本次设置已生效，但未能保存到本机。')
    }
  }
  return <div className="st-display" role="group" aria-label="显示列">
    <span>显示列</span>
    {growthColumns.map(({ key, label }) => (
      <label key={key}>
        <input type="checkbox" checked={!hidden.includes(key)} onChange={() => toggle(key)} />
        {label}
      </label>
    ))}
  </div>
}
