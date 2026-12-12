import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Engine, SCAN_EVERY } from '../../src/main/services/engine'
import { MockSource, mockSystem } from '../../src/main/services/mock'

describe('scan budget', () => {
  const dirs: string[] = []
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })))

  it('scans often only while a scan-hungry view is on screen', () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'wifi-radar-'))
    dirs.push(dataDir)
    const e = new Engine({ source: new MockSource(), system: mockSystem(), dataDir })
    expect(e.scanInterval()).toBe(SCAN_EVERY.active)
    e.setActivity({ tab: 'speed' })
    expect(e.scanInterval()).toBe(SCAN_EVERY.visible)
    e.setActivity({ tab: 'channels' })
    expect(e.scanInterval()).toBe(SCAN_EVERY.active)
    e.setActivity({ visible: false })
    expect(e.scanInterval()).toBe(SCAN_EVERY.background)
    expect(SCAN_EVERY.active.full).toBeGreaterThanOrEqual(60_000)
  })
})
