import { useRef, type KeyboardEvent } from 'react'

// The switch in a window's title bar. Arrow keys move along it.
export default function Tabs<T extends string>({ name, tabs, tab, onTab }: { name: string; tabs: { id: T; label: string }[]; tab: T; onTab: (t: T) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const id = name.toLowerCase()
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const i = (tabs.findIndex((t) => t.id === tab) + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length
    onTab(tabs[i].id)
    refs.current[i]?.focus()
  }
  return (
    <div className="vt" role="tablist" aria-label={name} onKeyDown={onKey}>
      {tabs.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => {
            refs.current[i] = el
          }}
          type="button"
          role="tab"
          id={`${id}-tab-${t.id}`}
          aria-selected={tab === t.id}
          aria-controls={`${id}-panel`}
          tabIndex={tab === t.id ? 0 : -1}
          className={`vt-tab${tab === t.id ? ' is-on' : ''}`}
          onClick={() => onTab(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}
