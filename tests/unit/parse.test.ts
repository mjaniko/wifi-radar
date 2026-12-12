import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseHelperLine, parseNetstat, parseNetworkQuality, parsePing, parseRoute, parseScutilDns } from '../../src/main/services/parse'

const NETSTAT = `Name       Mtu   Network       Address            Ipkts Ierrs     Ibytes    Opkts Oerrs     Obytes  Coll
lo0        16384 <Link#1>                      32528748     0 34296216229 32528748     0 34296216229     0
en0        1500  <Link#15>   c2:82:a1:9a:22:9e 100895344     0 98374686654 53443657     0 17564619227     0
en0        1500  192.168.100   192.168.100.15  100895344     - 98374686654 53443657     - 17564619227     -`

describe('system output parsers', () => {
  it('reads byte counters from the link row, even without an address column', () => {
    expect(parseNetstat(NETSTAT, 'en0')).toEqual({ rx: 98374686654, tx: 17564619227 })
    expect(parseNetstat(NETSTAT, 'lo0')).toEqual({ rx: 34296216229, tx: 34296216229 })
    expect(parseNetstat(NETSTAT, 'en7')).toBeNull()
  })
  it('reads the default gateway', () => {
    const text = '   route to: default\ndestination: default\n    gateway: 192.168.100.1\n  interface: en0\n'
    expect(parseRoute(text)).toEqual({ gateway: '192.168.100.1', iface: 'en0' })
    expect(parseRoute('route: writing to routing socket: not in table')).toEqual({ gateway: null, iface: null })
  })
  it('dedupes DNS servers in order', () => {
    expect(parseScutilDns('  nameserver[0] : 1.1.1.1\n  nameserver[1] : 9.9.9.9\n  nameserver[0] : 1.1.1.1')).toEqual(['1.1.1.1', '9.9.9.9'])
  })
  it('reads ping round-trip time', () => {
    expect(parsePing('64 bytes from 1.1.1.1: icmp_seq=0 ttl=59 time=5.294 ms')).toBe(5.3)
    expect(parsePing('Request timeout for icmp_seq 0')).toBeNull()
  })
  it('reads networkQuality output, averaging both directions when no overall RPM is given', () => {
    const r = parseNetworkQuality(readFileSync('tests/fixtures/network-quality.json', 'utf8'), 1)
    expect(r).toEqual({ at: 1, downMbps: 58.3, upMbps: 73.4, idleLatencyMs: 90, rpm: 193, server: null })
    expect(() => parseNetworkQuality('{"error_code":1}', 1)).toThrow()
  })
  it('splits helper replies from events', () => {
    expect(parseHelperLine('{"id":3,"ok":true,"data":[1]}')).toEqual({ kind: 'reply', id: 3, ok: true, data: [1] })
    expect(parseHelperLine('{"id":3,"ok":false,"error":"boom"}')).toEqual({ kind: 'reply', id: 3, ok: false, error: 'boom' })
    expect(parseHelperLine('{"event":"location","status":"denied"}')).toMatchObject({ kind: 'event', event: 'location' })
    expect(parseHelperLine('not json')).toBeNull()
  })
})
