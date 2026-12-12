import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanHostname, DeviceTracker, isPrivateMac, parseArp, subnetHosts, type DeviceSystem, type StoredDevice } from '../../src/main/services/devices'
import { JsonFile } from '../../src/main/services/store'

const ARP = `? (192.168.100.1) at 28:5b:c:56:f4:3e on en0 ifscope [ethernet]
? (192.168.100.11) at a8:6e:84:40:ea:f on en0 ifscope [ethernet]
? (192.168.100.15) at c2:82:a1:9a:22:9e on en0 ifscope permanent [ethernet]
? (192.168.100.30) at (incomplete) on en0 ifscope [ethernet]
? (192.168.100.255) at ff:ff:ff:ff:ff:ff on en0 ifscope [ethernet]
? (224.0.0.251) at 1:0:5e:0:0:fb on en0 ifscope permanent [ethernet]
? (10.0.0.5) at 11:22:33:44:55:66 on utun3 ifscope [ethernet]`

describe('device parsing', () => {
  it('reads real devices from arp -an, padding MAC octets and skipping broadcast, multicast and other interfaces', () => {
    expect(parseArp(ARP, 'en0')).toEqual([
      { ip: '192.168.100.1', mac: '28:5b:0c:56:f4:3e' },
      { ip: '192.168.100.11', mac: 'a8:6e:84:40:ea:0f' },
      { ip: '192.168.100.15', mac: 'c2:82:a1:9a:22:9e' }
    ])
  })
  it('lists subnet hosts and refuses huge subnets', () => {
    const hosts = subnetHosts('192.168.100.15', '255.255.255.0')
    expect(hosts).toHaveLength(254)
    expect(hosts[0]).toBe('192.168.100.1')
    expect(hosts.at(-1)).toBe('192.168.100.254')
    expect(subnetHosts('10.1.2.3', '255.0.0.0')).toEqual([])
  })
  it('recognises randomised private addresses', () => {
    expect(isPrivateMac('46:9e:a6:bd:68:d7')).toBe(true)
    expect(isPrivateMac('a8:6e:84:40:ea:0f')).toBe(false)
  })
  it('shortens local hostnames and drops ones that are just the IP', () => {
    expect(cleanHostname('Mikheils-iPhone.local.', '192.168.100.5')).toBe('Mikheils-iPhone')
    expect(cleanHostname('192.168.100.5', '192.168.100.5')).toBeNull()
    expect(cleanHostname(null, '1.2.3.4')).toBeNull()
  })
})

describe('DeviceTracker', () => {
  const dirs: string[] = []
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })))
  const ctx = { iface: 'en0', ip: '192.168.100.15', netmask: '255.255.255.0', router: '192.168.100.1', bssids: new Set(['a8:6e:84:40:ea:0f']) }

  function make(arp: { text: string }, replies: Set<string>, t: { now: number }) {
    const dir = mkdtempSync(join(tmpdir(), 'devices-'))
    dirs.push(dir)
    const sys: DeviceSystem = {
      readArp: async () => arp.text,
      pingOnce: async (ip) => replies.has(ip),
      lookupHostname: async (ip) => (ip === '192.168.100.1' ? 'router.lan' : ip)
    }
    const store = new JsonFile<StoredDevice[]>(join(dir, 'devices.json'))
    return { sys, store, tracker: new DeviceTracker(sys, store, () => t.now) }
  }

  it('learns devices quietly on first run, labels roles, then announces newcomers', async () => {
    const arp = { text: ARP }
    const t = { now: 1000 }
    const { tracker, sys, store } = make(arp, new Set(['192.168.100.1']), t)
    expect(await tracker.sweep(ctx)).toEqual([])
    const list = tracker.list()
    expect(list.find((d) => d.ip === '192.168.100.1')).toMatchObject({ role: 'router', hostname: 'router', presence: 'online' })
    expect(list.find((d) => d.ip === '192.168.100.11')).toMatchObject({ role: 'access-point', presence: 'idle' })
    expect(list.find((d) => d.ip === '192.168.100.15')).toMatchObject({ role: 'this-mac', privateAddress: true })

    arp.text += '\n? (192.168.100.40) at 46:9e:a6:bd:68:d7 on en0 ifscope [ethernet]'
    t.now = 2000
    const events = await tracker.sweep(ctx)
    expect(events.map((e) => e.kind)).toEqual(['new-device'])

    tracker.rename('46:9e:a6:bd:68:d7', '  Kitchen tablet ')
    const again = new DeviceTracker(sys, store, () => 3000)
    expect(again.list().find((d) => d.mac === '46:9e:a6:bd:68:d7')).toMatchObject({ nickname: 'Kitchen tablet' })
  })

  it('marks devices missing from a later sweep as offline and can forget them', async () => {
    const arp = { text: ARP }
    const t = { now: 1000 }
    const { tracker } = make(arp, new Set(), t)
    await tracker.sweep(ctx)
    arp.text = ARP.split('\n').filter((l) => !l.includes('.11)')).join('\n')
    t.now = 2000
    await tracker.sweep(ctx)
    expect(tracker.list().find((d) => d.mac === 'a8:6e:84:40:ea:0f')?.presence).toBe('offline')
    tracker.forget('a8:6e:84:40:ea:0f')
    expect(tracker.list().some((d) => d.mac === 'a8:6e:84:40:ea:0f')).toBe(false)
  })
})

describe('DeviceTracker without a neighbour table', () => {
  const dirs2: string[] = []
  afterEach(() => dirs2.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })))
  const ctx = { iface: 'en0', ip: '192.168.100.15', netmask: '255.255.255.0', router: '192.168.100.1', bssids: new Set<string>() }

  it('lists devices that answered by IP, then upgrades them to hardware addresses keeping the nickname', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'devices-'))
    dirs2.push(dir)
    const state = { arp: '' }
    const sys: DeviceSystem = {
      readArp: async () => state.arp,
      pingOnce: async (ip) => ip === '192.168.100.1' || ip === '192.168.100.40',
      lookupHostname: async () => null
    }
    const t = { now: 1000 }
    const tracker = new DeviceTracker(sys, new JsonFile<StoredDevice[]>(join(dir, 'devices.json')), () => t.now)
    await tracker.sweep(ctx)
    const ids = tracker.list().map((d) => d.id).sort()
    expect(ids).toEqual(['ip:192.168.100.1', 'ip:192.168.100.15', 'ip:192.168.100.40'])
    await tracker.sweep({ ...ctx, ownMac: 'c2:82:a1:9a:22:9e' })
    expect(tracker.list().find((d) => d.role === 'this-mac')).toMatchObject({ id: 'c2:82:a1:9a:22:9e', mac: 'c2:82:a1:9a:22:9e' })
    expect(tracker.list().find((d) => d.ip === '192.168.100.1')).toMatchObject({ role: 'router', mac: null, presence: 'online' })

    tracker.rename('ip:192.168.100.40', 'Tablet')
    state.arp = '? (192.168.100.40) at 46:9e:a6:bd:68:d7 on en0 ifscope [ethernet]'
    t.now = 2000
    await tracker.sweep(ctx)
    const tablet = tracker.list().find((d) => d.ip === '192.168.100.40')
    expect(tablet).toMatchObject({ id: '46:9e:a6:bd:68:d7', nickname: 'Tablet', firstSeen: 1000 })
  })
})
