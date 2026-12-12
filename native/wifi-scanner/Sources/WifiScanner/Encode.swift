import CoreWLAN
import Foundation

private let securityNames = [
    "none", "wep", "wpaPersonal", "wpaPersonalMixed", "wpa2Personal", "personal", "dynamicWep",
    "wpaEnterprise", "wpaEnterpriseMixed", "wpa2Enterprise", "enterprise", "wpa3Personal",
    "wpa3Enterprise", "wpa3Transition", "owe", "oweTransition"
]
private let phyNames = [nil, "11a", "11b", "11g", "11n", "11ac", "11ax", "11be"]
private let widthMHz = [0, 20, 40, 80, 160, 320]

func nullable(_ value: Any?) -> Any { value ?? NSNull() }

func band(_ channel: CWChannel?) -> Any {
    switch channel?.channelBand.rawValue {
    case 1: return "2.4"
    case 2: return "5"
    case 3: return "6"
    default: return NSNull()
    }
}

func width(_ channel: CWChannel?) -> Int {
    guard let raw = channel?.channelWidth.rawValue, raw < widthMHz.count else { return 0 }
    return widthMHz[raw]
}

func securityName(_ raw: Int) -> String? {
    raw >= 0 && raw < securityNames.count ? securityNames[raw] : nil
}

func encode(_ network: CWNetwork) -> [String: Any] {
    let supported = securityNames.indices.filter { i in
        CWSecurity(rawValue: i).map { network.supportsSecurity($0) } ?? false
    }.map { securityNames[$0] }
    return [
        "ssid": nullable(network.ssid),
        "bssid": nullable(network.bssid),
        "rssi": network.rssiValue,
        "noise": network.noiseMeasurement,
        "channel": network.wlanChannel?.channelNumber ?? 0,
        "band": band(network.wlanChannel),
        "width": width(network.wlanChannel),
        "security": supported
    ]
}

func encode(_ iface: CWInterface) -> [String: Any] {
    let channel = iface.wlanChannel()
    let phy = iface.activePHYMode().rawValue
    let associated = channel != nil
    return [
        "interface": iface.interfaceName ?? "en0",
        "powerOn": iface.powerOn(),
        "ssid": nullable(iface.ssid()),
        "bssid": nullable(iface.bssid()),
        "rssi": iface.rssiValue(),
        "noise": iface.noiseMeasurement(),
        "txRate": iface.transmitRate(),
        "phyMode": nullable(phy < phyNames.count ? phyNames[phy] : nil),
        "channel": nullable(channel?.channelNumber),
        "band": band(channel),
        "width": width(channel),
        "security": associated ? nullable(securityName(iface.security().rawValue)) : NSNull(),
        "txPower": iface.transmitPower()
    ]
}
