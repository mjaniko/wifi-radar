import CoreWLAN
import Foundation

// Protocol: one JSON object per line on stdin, {"id":1,"cmd":"scan"}; one JSON reply per line on stdout.
// Unsolicited lines carry "event" instead of "id".

setvbuf(stdout, nil, _IOLBF, 0)

let client = CWWiFiClient.shared()
let location = LocationGate()
let work = DispatchQueue(label: "wifi-scanner.work")
// Scans block for seconds; keep them off the queue that answers the 1 s connection poll.
let scanQueue = DispatchQueue(label: "wifi-scanner.scan")
let out = DispatchQueue(label: "wifi-scanner.out")

func emit(_ object: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: object) else { return }
    out.sync {
        FileHandle.standardOutput.write(data)
        FileHandle.standardOutput.write(Data([0x0A]))
    }
}

func handle(_ cmd: String) throws -> Any {
    if cmd == "auth" { return location.status }
    if cmd == "request-auth" {
        DispatchQueue.main.async { location.request() }
        return location.status
    }
    guard let iface = client.interface() else { throw HelperError.noInterface }
    switch cmd {
    case "scan":
        let networks = try iface.scanForNetworks(withSSID: nil, includeHidden: true)
        return networks.map(encode)
    case "current":
        return encode(iface)
    case "known":
        let profiles = iface.configuration()?.networkProfiles.array as? [CWNetworkProfile] ?? []
        return profiles.compactMap(\.ssid)
    default:
        throw HelperError.unknownCommand(cmd)
    }
}

enum HelperError: Error, CustomStringConvertible {
    case noInterface, unknownCommand(String)
    var description: String {
        switch self {
        case .noInterface: return "No Wi-Fi interface found"
        case .unknownCommand(let c): return "Unknown command: \(c)"
        }
    }
}

location.onChange = { status in emit(["event": "location", "status": status]) }

if CommandLine.arguments.count > 1 {
    // One-shot mode for debugging: `wifi-scanner scan`
    do { emit(["ok": true, "data": try handle(CommandLine.arguments[1])]) } catch { emit(["ok": false, "error": "\(error)"]) }
    exit(0)
}

Thread.detachNewThread {
    while let line = readLine() {
        guard let data = line.data(using: .utf8),
              let msg = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let id = msg["id"], let cmd = msg["cmd"] as? String
        else { continue }
        (cmd == "scan" ? scanQueue : work).async {
            do { emit(["id": id, "ok": true, "data": try handle(cmd)]) }
            catch { emit(["id": id, "ok": false, "error": "\(error)"]) }
        }
    }
    exit(0)
}

emit(["event": "ready", "location": location.status])
RunLoop.main.run()
