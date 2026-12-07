import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import App from '../App.jsx'

/**
 * Renders the whole app at a given URL path, as BrowserRouter would in production.
 * Pass a fake runtime to enable accounts (see fakeRuntime.js); without one, the app is in
 * guest-only mode exactly as when accounts are disabled.
 */
export function renderApp(path = '/budget', { runtime } = {}) {
  const account = runtime ? { enabled: true, loadRuntime: async () => runtime } : { enabled: false }
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App account={account} />
    </MemoryRouter>,
  )
}
