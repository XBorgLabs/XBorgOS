import type { ReactNode } from 'react'
import { LIVE_SEASON } from '../vault/perks'
import PackOpening from './PackOpening'
import { setMock, useMock } from './mock'

// MOCK, not built. The quiet version takes the Season tab's place while it is open.
export default function PackInline({ children }: { children: ReactNode }) {
  const mock = useMock()
  if (!mock?.open || mock.mode !== 'quiet') return children
  return <PackOpening key={mock.n} mode="quiet" best={mock.contents === 'real' ? 'legendary' : null} season={LIVE_SEASON.number} onClose={() => setMock({ open: false })} />
}
