import { useEffect, useState } from 'react'
import { getBackendHealth, type HealthResponse } from '../shared/api/health'

type ConnectionState =
  | { kind: 'checking' }
  | { kind: 'connected'; health: HealthResponse }
  | { kind: 'unavailable'; message: string }

function App() {
  const [connection, setConnection] = useState<ConnectionState>({ kind: 'checking' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function checkBackend() {
      setConnection({ kind: 'checking' })

      try {
        const health = await getBackendHealth(controller.signal)
        if (health.status === 'UP') {
          setConnection({ kind: 'connected', health })
        } else {
          setConnection({
            kind: 'unavailable',
            message: `Backend reported an unexpected status: ${health.status}.`,
          })
        }
      } catch (error) {
        if (controller.signal.aborted) {
          return
        }

        setConnection({
          kind: 'unavailable',
          message: error instanceof Error ? error.message : 'Could not reach the backend.',
        })
      }
    }

    void checkBackend()
    return () => controller.abort()
  }, [attempt])

  return (
    <main className="page">
      <div className="page__content">
        <header className="masthead">
          <div className="masthead__mark" aria-hidden="true">
            A
          </div>
          <div>
            <p className="eyebrow">Career-readiness platform</p>
            <h1>ApplyWise</h1>
          </div>
        </header>

        <section className="status-card" aria-labelledby="foundation-heading">
          <p className="eyebrow">Step 1 · Project foundation</p>
          <h2 id="foundation-heading">Frontend-to-backend connection</h2>
          <p className="lede">
            This screen checks that the React app can reach the Spring Boot health endpoint
            through the Vite development proxy.
          </p>

          <div
            className={`connection connection--${connection.kind}`}
            role="status"
            aria-live="polite"
          >
            <span className="connection__dot" aria-hidden="true" />
            <div>
              {connection.kind === 'checking' && (
                <>
                  <strong>Checking backend…</strong>
                  <span>Requesting /api/health</span>
                </>
              )}
              {connection.kind === 'connected' && (
                <>
                  <strong>Backend connected</strong>
                  <span>
                    {connection.health.service} reported {connection.health.status}
                  </span>
                </>
              )}
              {connection.kind === 'unavailable' && (
                <>
                  <strong>Backend unavailable</strong>
                  <span>{connection.message}</span>
                </>
              )}
            </div>
          </div>

          {connection.kind === 'unavailable' && (
            <button
              className="retry-button"
              type="button"
              onClick={() => setAttempt((value) => value + 1)}
            >
              Try again
            </button>
          )}

          <p className="scope-note">
            This milestone contains no accounts, AI integration, resume processing, or business
            features.
          </p>
        </section>
      </div>
    </main>
  )
}

export default App
