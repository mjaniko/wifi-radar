import type { SecurityInfo } from './types'

const info = (label: string, level: number, unsecured = false, mixed = false): SecurityInfo => ({
  label,
  level,
  unsecured,
  mixed
})

/**
 * Turns CoreWLAN's supportsSecurity flags into one label. CoreWLAN reports umbrella flags
 * ("personal", "wpaPersonalMixed") alongside the real modes, so those only count on their own.
 */
export function classifySecurity(flags: readonly string[]): SecurityInfo {
  const has = (f: string) => flags.includes(f)

  if (has('wpa3Enterprise')) {
    return has('wpa2Enterprise') ? info('WPA2/WPA3 Enterprise', 4, false, true) : info('WPA3 Enterprise', 5)
  }
  if (has('wpa2Enterprise') || has('wpaEnterpriseMixed') || has('enterprise')) {
    return has('wpaEnterprise') && !has('wpa2Enterprise')
      ? info('WPA/WPA2 Enterprise', 3, false, true)
      : info('WPA2 Enterprise', 4)
  }
  if (has('wpaEnterprise')) return info('WPA Enterprise', 2)

  if (has('wpa3Transition')) return info('WPA2/WPA3 Personal', 3, false, true)
  if (has('wpa3Personal')) return has('wpa2Personal') ? info('WPA2/WPA3 Personal', 3, false, true) : info('WPA3 Personal', 4)
  if (has('wpa2Personal')) return has('wpaPersonal') ? info('WPA/WPA2 Personal', 2, false, true) : info('WPA2 Personal', 3)
  if (has('wpaPersonal') || has('wpaPersonalMixed')) return info('WPA Personal', 1)
  if (has('personal')) return info('Personal', 3)

  if (has('owe')) return info('Enhanced Open', 2)
  if (has('oweTransition')) return info('Open (Enhanced Open available)', 0, true, true)
  if (has('wep') || has('dynamicWep')) return info('WEP', 0, true)
  if (has('none')) return info('Open', 0, true)
  return info('Unknown', 0)
}
