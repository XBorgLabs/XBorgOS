import { useEffect } from 'react'
import { LIVE_SEASON } from '../vault/perks'
import PackFile from './PackFile'
import PackOpening from './PackOpening'
import { MODES, setMock, useMock } from './mock'

// MOCK, not built. The full screen versions, and the bar that switches between
// them. `onQuiet` opens the Vault, where the quiet one lives.

export default function PackMock({ onQuiet }: { onQuiet: () => void }) {
  const mock = useMock()
  const quiet = mock?.mode === 'quiet' && mock.open
  useEffect(() => {
    if (quiet) onQuiet()
  }, [quiet, mock?.n])
  if (!mock) return null
  return (
    <>
      {mock.open ? null : <PackFile />}
      {mock.open && mock.mode !== 'quiet' ? (
        <PackOpening key={mock.n} mode={mock.mode} best={mock.contents === 'real' ? 'legendary' : null} season={LIVE_SEASON.number} onClose={() => setMock({ open: false, kept: mock.contents === 'real' })} />
      ) : null}
      <div className="pk-bar" role="group" aria-label="Mock controls">
        <span className="pk-bar-tag">Mock, not built</span>
        <span className="pk-bar-set">
          {MODES.map((m) => (
            <button key={m.id} type="button" aria-pressed={mock.mode === m.id} onClick={() => setMock({ mode: m.id, open: true })}>
              {m.name}
            </button>
          ))}
        </span>
        <span className="pk-bar-set">
          {(['boosts', 'real'] as const).map((c) => (
            <button key={c} type="button" aria-pressed={mock.contents === c} onClick={() => setMock({ contents: c, open: true })}>
              {c === 'real' ? 'Legendary' : 'Random'}
            </button>
          ))}
        </span>
        <span className="pk-bar-set">
          <button type="button" onClick={() => setMock({ open: true })}>
            Again
          </button>
        </span>
        <span className="pk-bar-set">
          {([3, 'Day 3', 18, 'Day 18', 29, 'Season ends'] as const).flatMap((d, i, all) =>
            typeof d === 'number' ? [
              <button key={d} type="button" aria-pressed={!mock.open && mock.day === d} onClick={() => setMock({ open: false, day: d })}>
                {all[i + 1]}
              </button>,
            ] : [],
          )}
        </span>
      </div>
    </>
  )
}
