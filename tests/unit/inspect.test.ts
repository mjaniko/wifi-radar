import { describe, expect, it } from 'vitest'
import { exposedPort, findingsFor, parseCodesign, parseLsof, parseNettop, signTarget, splitEndpoint, toConn, unusualLocation } from '../../src/main/services/inspect'
import type { NetProcess, StartupItem } from '../../src/shared/types'

const LSOF = ['p464', 'cidentityservicesd', 'Lmikheil', 'f5', 'PTCP', 'n192.168.1.5:50123->17.57.146.20:5223', 'TST=ESTABLISHED', 'f10', 'PUDP', 'n*:*', 'p900', 'cnode', 'Lmikheil', 'f20', 'PTCP', 'n*:3000', 'TST=LISTEN', 'f21', 'PTCP', 'n127.0.0.1:9229', 'TST=LISTEN', 'f22', 'PTCP', 'n192.168.1.5:3000->192.168.1.40:61000', 'TST=ESTABLISHED'].join('\n')

describe('connection parsing', () => {
  const socks = parseLsof(LSOF)
  it('reads sockets per process from lsof field output', () => {
    expect(socks).toHaveLength(5)
    expect(socks[0]).toEqual({ pid: 464, command: 'identityservicesd', user: 'mikheil', proto: 'TCP', name: '192.168.1.5:50123->17.57.146.20:5223', state: 'ESTABLISHED' })
    expect(socks[1]).toMatchObject({ proto: 'UDP', name: '*:*', state: null })
  })
  it('works out direction and which ports are open to the network', () => {
    expect(toConn(socks[0]!, new Set())).toMatchObject({ direction: 'outbound', remote: '17.57.146.20:5223' })
    expect(toConn(socks[4]!, new Set([3000]))).toMatchObject({ direction: 'inbound' })
    expect(exposedPort(socks[2]!)).toBe(3000)
    expect(exposedPort(socks[3]!)).toBeNull()
  })
  it('splits IPv4 and IPv6 endpoints', () => {
    expect(splitEndpoint('[fe80::1]:443')).toEqual({ host: 'fe80::1', port: 443 })
    expect(splitEndpoint('*:*')).toEqual({ host: '*', port: null })
  })
  it('reads per-process bytes from nettop, including names with dots', () => {
    const m = parseNettop(',bytes_in,bytes_out,\napsd.141,7591,52060,\ncom.apple.WebKit.Networking.812,100,200,')
    expect(m.get(141)).toEqual({ bytesIn: 7591, bytesOut: 52060 })
    expect(m.get(812)).toEqual({ bytesIn: 100, bytesOut: 200 })
  })
})

describe('code signatures', () => {
  it('recognises Apple, developers, ad hoc and unsigned code', () => {
    expect(parseCodesign('Authority=macOS Software Signing\nAuthority=Apple Root CA', '/System/x')).toEqual({ kind: 'apple', name: 'Apple' })
    expect(parseCodesign('Authority=Developer ID Application: Google LLC (EQHXZ8M8AV)', '/Applications/Chrome.app')).toEqual({ kind: 'developer', name: 'Google LLC' })
    expect(parseCodesign('Signature=adhoc', '/tmp/x').kind).toBe('adhoc')
    expect(parseCodesign('/tmp/x: code object is not signed at all', '/tmp/x').kind).toBe('unsigned')
    expect(parseCodesign('Signature size=4202', '/bin/ls').kind).toBe('apple')
  })
  it('signs-checks the app bundle rather than its inner executable', () => {
    expect(signTarget('/Applications/Zoom.app/Contents/MacOS/zoom.us')).toBe('/Applications/Zoom.app')
    expect(signTarget('/usr/sbin/sshd')).toBe('/usr/sbin/sshd')
  })
  it('flags programs in temporary, Downloads or hidden folders', () => {
    expect(unusualLocation('/private/tmp/agent')).toBe(true)
    expect(unusualLocation('/Users/me/Downloads/tool')).toBe(true)
    expect(unusualLocation('/Users/me/.cache/x/bin')).toBe(true)
    expect(unusualLocation('/Applications/Slack.app/Contents/MacOS/Slack')).toBe(false)
  })
})

describe('findings', () => {
  const proc = (over: Partial<NetProcess>): NetProcess => ({
    pid: 1, name: 'x', path: '/Applications/X.app/Contents/MacOS/x', user: 'me', signer: { kind: 'developer', name: 'X Inc' },
    bytesIn: 0, bytesOut: 0, conns: [{ proto: 'TCP', local: '192.168.1.5:5000', remote: '8.8.8.8:443', remoteHost: null, state: 'ESTABLISHED', direction: 'outbound' }], exposedPorts: [], ...over
  })
  it('stays quiet for signed apps doing normal outbound traffic', () => {
    expect(findingsFor([proc({})], [], '/Applications/Wi-Fi Radar.app')).toEqual([])
  })
  it('warns about unsigned programs, odd folders, remote-access tools and Screen Sharing', () => {
    const found = findingsFor(
      [
        proc({ name: 'agent', path: '/private/tmp/agent', signer: { kind: 'unsigned', name: null } }),
        proc({ name: 'AnyDesk', path: '/Applications/AnyDesk.app/Contents/MacOS/AnyDesk' }),
        proc({ name: 'screensharingd', path: '/System/Library/CoreServices/RemoteManagement/screensharingd', signer: { kind: 'apple', name: 'Apple' }, conns: [], exposedPorts: [5900] })
      ],
      [],
      '/Applications/Wi-Fi Radar.app'
    )
    expect(found.map((f) => f.severity)).toEqual(['poor', 'poor', 'fair', 'fair'])
    expect(found.map((f) => f.title).join(' | ')).toMatch(/Unsigned.*unusual folder.*AnyDesk.*Screen Sharing/)
  })
  it('ignores this app itself and flags suspicious login items', () => {
    const self = proc({ name: 'Wi-Fi Radar', path: '/Applications/Wi-Fi Radar.app/Contents/MacOS/Wi-Fi Radar', signer: { kind: 'adhoc', name: null } })
    const item: StartupItem = { label: 'com.evil.agent', file: '/Users/me/Library/LaunchAgents/com.evil.agent.plist', scope: 'user', program: '/bin/sh', signer: { kind: 'unsigned', name: null } }
    const found = findingsFor([self], [item], '/Applications/Wi-Fi Radar.app')
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ severity: 'poor', title: expect.stringMatching(/starts automatically/) })
  })
})

describe('login items that run scripts', () => {
  it('reports a script as a milder, explained warning instead of “unsigned”', () => {
    const item: StartupItem = { label: 'com.f5.helper', file: '/Users/me/Library/LaunchAgents/com.f5.helper.plist', scope: 'user', program: '/bin/sh', signer: { kind: 'script', name: null } }
    const [f] = findingsFor([], [item], '/Applications/Wi-Fi Radar.app')
    expect(f).toMatchObject({ severity: 'fair', title: 'A script starts automatically: com.f5.helper' })
  })
})

describe('hidden folders', () => {
  it('does not flag developer-signed tools in hidden folders, but does flag unsigned ones', () => {
    const base = { pid: 2, user: 'me', bytesIn: 0, bytesOut: 0, exposedPorts: [], conns: [{ proto: 'TCP' as const, local: 'a:1', remote: '1.1.1.1:443', remoteHost: null, state: 'ESTABLISHED', direction: 'outbound' as const }] }
    const signed = { ...base, name: 'claude', path: '/Users/me/.local/share/claude/versions/2.1.346', signer: { kind: 'developer' as const, name: 'Anthropic PBC' } }
    const unsigned = { ...signed, name: 'agent', signer: { kind: 'unsigned' as const, name: null } }
    expect(findingsFor([signed], [], '/Applications/Wi-Fi Radar.app')).toEqual([])
    expect(findingsFor([unsigned], [], '/Applications/Wi-Fi Radar.app').map((f) => f.severity)).toEqual(['poor', 'poor'])
  })
})
