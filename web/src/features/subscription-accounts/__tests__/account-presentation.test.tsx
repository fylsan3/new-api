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
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { TooltipProvider } from '@/components/ui/tooltip'

import { AccountCard } from '../components/account-card'
import { AccountDetails } from '../components/account-details'
import type { CpaAccount } from '../types'

function renderAccount(overrides: Partial<CpaAccount> = {}) {
  const account: CpaAccount = {
    instance_id: 1,
    name: 'fixture-account',
    is_claude: true,
    updated_at: 0,
    credential: { provider: 'claude', email: 'fixture@example.invalid' },
    ...overrides,
  }
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <AccountCard
          account={account}
          instanceName='Fixture CPA'
          usage={null}
          stats={null}
          collecting={false}
          alerts={[]}
        />
      </TooltipProvider>
    </QueryClientProvider>
  )
}

describe('subscription account presentation', () => {
  it.each([
    ['plan_max20', 'Ultra', 'Max 20x'],
    ['plan_max5', 'Max', 'Max 5x'],
  ])(
    'shows the CPA display label for legacy tier %s',
    (tier, label, oldLabel) => {
      renderAccount({ plan_type: tier })
      expect(screen.getByText(label)).toBeVisible()
      expect(screen.queryByText(oldLabel)).not.toBeInTheDocument()
    }
  )
  it('omits the direct badge when no proxy address is reported', () => {
    renderAccount()
    expect(screen.queryByText('Direct')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'SOCKS proxy' })
    ).not.toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Enabled' })).toBeEnabled()
  })
  it('keeps the proxy failure indicator when the address is missing', () => {
    renderAccount({ proxy_error: 'Proxy unreachable', proxy_fail_streak: 1 })
    expect(screen.getByRole('button', { name: 'SOCKS proxy' })).toBeVisible()
  })
  it('keeps the container indicator without guessing a direct connection', () => {
    renderAccount({ credential: { provider: 'claude', source: 'container' } })
    expect(screen.getByText('Container')).toBeVisible()
    expect(screen.queryByText('Direct')).not.toBeInTheDocument()
  })
  it('describes container-managed proxy details without claiming it is unconfigured', () => {
    render(
      <AccountDetails
        account={{
          instance_id: 1,
          name: 'fixture',
          is_claude: true,
          updated_at: 0,
          credential: { source: 'container' },
        }}
        instanceName='Fixture CPA'
        usage={null}
        stats={null}
        collecting={false}
      />
    )
    expect(
      screen.getByText(
        'Proxy managed by the account container; address fetched through CPA'
      )
    ).toBeVisible()
    expect(screen.queryByText('Not configured')).not.toBeInTheDocument()
  })
})
