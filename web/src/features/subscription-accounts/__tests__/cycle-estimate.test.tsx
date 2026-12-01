/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { CYCLES_QUERY_KEY } from '../api'
import { CycleSection } from '../components/cycle-section'
import type { CpaCycleRow } from '../types'

function renderCycle(overrides: Partial<CpaCycleRow> = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  client.setQueryData(CYCLES_QUERY_KEY, {
    min_percent: 20,
    accounts: [
      {
        instance_id: 1,
        name: 'fixture-account',
        windows: [
          {
            window: 'seven_day',
            cycles: [
              {
                id: 1,
                start_ts: 1796000000,
                end_ts: 1796604800,
                open: true,
                end_reason: '',
                plan_type: 'plan_max20',
                tokens: 7000,
                cache_read_tokens: 500000,
                used_percent: 7,
                percent_at: 1796001000,
                percent_source: 'chat',
                hit_limit: false,
                estimated_full: null,
                change_percent: null,
                backfilled: false,
                ...overrides,
              },
            ],
          },
        ],
      },
    ],
  })
  return render(
    <QueryClientProvider client={client}>
      <CycleSection />
    </QueryClientProvider>
  )
}

describe('cycle capacity estimates', () => {
  it('shows a provisional estimate below 20% without flagging a quota drop', () => {
    renderCycle()
    expect(screen.getByText('≈ 100,000')).toBeVisible()
    expect(screen.getByText('Reference only · used < 20%')).toBeVisible()
    fireEvent.click(screen.getByRole('switch'))
    expect(screen.getByText('No account matches the filters')).toBeVisible()
  })

  it('keeps the server estimate and comparison threshold for sufficiently used periods', () => {
    renderCycle({ used_percent: 25, estimated_full: 28000 })
    expect(screen.getByText('≈ 28,000')).toBeVisible()
    expect(
      screen.queryByText('Reference only · used < 20%')
    ).not.toBeInTheDocument()
  })

  it.each([0, null, -1, Number.NaN])(
    'does not invent capacity from invalid percentage %s',
    (used_percent) => {
      renderCycle({ used_percent })
      expect(screen.queryByText(/^≈ /)).not.toBeInTheDocument()
    }
  )

  it('does not invent an estimate when collected tokens are missing', () => {
    renderCycle({ tokens: 0 })
    expect(screen.queryByText(/^≈ /)).not.toBeInTheDocument()
    expect(screen.getByText('Not enough usage data to estimate')).toBeVisible()
  })
})
