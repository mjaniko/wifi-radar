import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Engine } from '../../src/main/services/engine'
import { MockSource, mockSystem } from '../../src/main/services/mock'
import { parseJoinError } from '../../src/main/services/parse'
import type { AppState } from '../../src/shared/types'

describe('parseJoinError', () => {
  it('explains scanner join errors in plain words', () => {
    expect(parseJoinError('JOIN|0|0|not-found', 'Cafe')).toEqual({ message: 'Cafe isn’t in range right now.', needsPassword: false })
    expect(parseJoinError('JOIN|0|1|no-saved-password', 'Home').needsPassword).toBe(true)
    expect(parseJoinError('JOIN|-3924|1|Invalid PMK', 'Home').message).toMatch(/Wrong password/)
    expect(parseJoinError('JOIN|-3930|1|Not permitted', 'Home').message).toMatch(/administrator/)
    expect(parseJoinError('JOIN|-3999|0|Odd failure', 'Home').message).toBe('Couldn’t join Home: Odd failure (macOS error -3999).')
    expect(parseJoinError('Wi-Fi helper timed out on join', 'Home').message).toMatch(/timed out/)
  })
})

describe('Engine.connect', () => {
  const dirs: string[] = []
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })))

  function make() {
    const dataDir = mkdtempSync(join(tmpdir(), 'wifi-radar-'))
    dirs.push(dataDir)
    const source = new MockSource()
    const engine = new Engine({ source, system: mockSystem(), dataDir })
    return engine
  }
  const ready = (e: Engine) =>
    new Promise<void>((resolve) => {
      const check = (s: AppState) => s.connection && (e.off('state', check), resolve())
      e.on('state', check)
    })

  it('joins, then confirms the connection really switched', async () => {
    const engine = make()
    engine.start()
    await ready(engine)
    await engine.connect('Cafe Guest', null)
    engine.stop()
    expect(engine.state.join).toEqual({ ssid: 'Cafe Guest', running: false, error: null, needsPassword: false })
    expect(engine.state.connection?.ssid).toBe('Cafe Guest')
  }, 15_000)

  it('reports a wrong password and keeps the current connection', async () => {
    const engine = make()
    engine.start()
    await ready(engine)
    await engine.connect('Home', 'wrongpassword')
    engine.stop()
    expect(engine.state.join.error).toMatch(/Wrong password/)
    expect(engine.state.connection?.ssid).toBe('Home-5G')
  }, 15_000)

  it('asks for a password when a new secured network has none saved', async () => {
    const engine = make()
    engine.start()
    await ready(engine)
    await engine.connect('DIRECT-42-Printer', null)
    engine.stop()
    expect(engine.state.join).toMatchObject({ needsPassword: true, error: expect.stringMatching(/Type it below/) })
  }, 15_000)

  it('rejects invalid input before touching Wi-Fi', async () => {
    const engine = make()
    await engine.connect('Home', 'short')
    expect(engine.state.join.error).toMatch(/8 to 63/)
    await engine.connect('', null)
    expect(engine.state.join.error).toMatch(/name/)
  })
})
