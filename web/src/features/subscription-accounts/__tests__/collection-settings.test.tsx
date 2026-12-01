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
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { CpaCollectionAlerts } from '../components/alert-banner'
import { InstanceDialog } from '../components/instance-dialog'
import type { CpaInstance } from '../types'

const instance: CpaInstance = {
  id: 1,
  name: 'Fixture CPA',
  base_url: 'http://127.0.0.1:8318',
  has_secret: true,
  secret: '****',
  last_test_at: 0,
  last_test_ok: false,
  last_test_msg: '',
  usage_collect_enabled: false,
  channel_ids: '',
  usage_last_poll_at: 0,
  usage_last_record_at: 0,
  usage_last_error: '',
  usage_remote_state: 0,
  created_at: 0,
  updated_at: 0,
}
function dialog(editing?: CpaInstance) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <InstanceDialog open onOpenChange={() => {}} instance={editing} />
    </QueryClientProvider>
  )
}
describe('usage collection settings', () => {
  it('enables collection by default for a new connection', () => {
    dialog()
    expect(screen.getByRole('switch', { name: 'Collect usage' })).toBeChecked()
  })
  it('preserves an existing connection explicitly switched off', () => {
    dialog(instance)
    expect(
      screen.getByRole('switch', { name: 'Collect usage' })
    ).not.toBeChecked()
  })
})

it('shows a disabled-collection warning with a settings action and hides it after enabling', () => {
  const configure = vi.fn()
  const { rerender } = render(
    <CpaCollectionAlerts
      instances={[
        instance,
        {
          ...instance,
          id: 2,
          name: 'Enabled CPA',
          usage_collect_enabled: true,
        },
      ]}
      onConfigure={configure}
    />
  )
  expect(screen.getAllByRole('alert')).toHaveLength(1)
  expect(screen.getByRole('alert')).toHaveTextContent('Fixture CPA')
  fireEvent.click(screen.getByRole('button', { name: 'Collection settings' }))
  expect(configure).toHaveBeenCalledWith(instance)
  rerender(
    <CpaCollectionAlerts
      instances={[{ ...instance, usage_collect_enabled: true }]}
      onConfigure={configure}
    />
  )
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
