import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Engine } from '../../src/main/services/engine'
import { MockSource, mockSystem } from '../../src/main/services/mock'
import { parseJoinOutput } from '../../src/main/services/parse'
import type { AppState } from '../../src/shared/types'

describe('parseJoinOutput', () => {
  it('treats silence as success and turns networksetup errors into plain words', () => {
    expect(parseJoinOutput('')).toBeNull()
    expect(parseJoinOutput('Could not find network Cafe.')).toMatch(/not found/)
    expect(parseJoinOutput('Failed to join network Cafe.\nError: -3905  The operation couldn’t be completed.')).toMatch(/Wrong password/)
    expect(parseJoinOutput('Error: something else')).toMatch(/could not join/)
  })
})

describe('Engine.connect', () => {
  const dirs: string[] = []
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })))

  function make() {
    const dataDir = mkdtempSync(join(tmpdir(), 'wifi-radar-'))
    dirs.push(dataDir)
    const source = new MockSource()
    const engine = new Engine({ source, system: mockSystem(source), dataDir })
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
    expect(engine.state.join).toEqual({ ssid: 'Cafe Guest', running: false, error: null })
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

  it('rejects invalid input before touching Wi-Fi', async () => {
    const engine = make()
    await engine.connect('Home', 'short')
    expect(engine.state.join.error).toMatch(/8 to 63/)
    await engine.connect('', null)
    expect(engine.state.join.error).toMatch(/name/)
  })
})
