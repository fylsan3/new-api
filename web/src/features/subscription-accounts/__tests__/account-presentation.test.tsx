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
import { CpaSyncAlerts } from '../components/alert-banner'
import type { CpaAccount, CpaInstance } from '../types'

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

it('shows expiry and retry dates for a container account', () => {
  render(
    <AccountDetails
      account={{
        instance_id: 1,
        name: 'a',
        is_claude: true,
        updated_at: 0,
        credential: {
          source: 'container',
          access_token_expires_at: '2026-12-02T12:00:00Z',
          next_refresh: '2026-12-02T11:00:00Z',
        },
      }}
      instanceName='Fixture CPA'
      usage={null}
      stats={null}
      collecting={false}
    />
  )
  expect(screen.getByText('Access token expires at')).toBeVisible()
  expect(screen.getByText('Next token refresh retry')).toBeVisible()
})
it('shows a sync failure and removes the warning after recovery', () => {
  const instance: CpaInstance = {
    id: 1,
    name: 'Fixture CPA',
    base_url: 'http://127.0.0.1',
    has_secret: true,
    secret: '',
    last_test_at: 1,
    last_test_ok: true,
    last_test_msg: '',
    usage_collect_enabled: false,
    channel_ids: '',
    usage_last_poll_at: 0,
    usage_last_record_at: 0,
    usage_last_error: '',
    usage_remote_state: 0,
    created_at: 0,
    updated_at: 0,
    credential_sync: {
      attempted_at: 2,
      succeeded_at: 1,
      error: 'fixture connection failed',
    },
  }
  const { rerender } = render(<CpaSyncAlerts instances={[instance]} />)
  expect(screen.getByRole('alert')).toHaveTextContent(
    'fixture connection failed'
  )
  expect(
    screen.getByText(
      'Showing saved account data; current availability is not confirmed.'
    )
  ).toBeVisible()
  rerender(
    <CpaSyncAlerts
      instances={[
        { ...instance, credential_sync: { attempted_at: 3, succeeded_at: 3 } },
      ]}
    />
  )
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
