import CoreWLAN
import Foundation

// Protocol: one JSON object per line, {"id":1,"cmd":"scan"}; one JSON reply per line.
// Unsolicited lines carry "event" instead of "id". The channel is stdio, or a Unix socket
// given as --socket PATH when launched as an app bundle (so macOS can grant it Location).

signal(SIGPIPE, SIG_IGN)
let socketPath: String? = CommandLine.arguments.firstIndex(of: "--socket").flatMap {
    $0 + 1 < CommandLine.arguments.count ? CommandLine.arguments[$0 + 1] : nil
}
var outFd: Int32 = STDOUT_FILENO
var inFd: Int32 = STDIN_FILENO

let client = CWWiFiClient.shared()
let location = LocationGate()
let work = DispatchQueue(label: "wifi-scanner.work")
// Scans block for seconds; keep them off the queue that answers the 1 s connection poll.
let scanQueue = DispatchQueue(label: "wifi-scanner.scan")
let out = DispatchQueue(label: "wifi-scanner.out")

func emit(_ object: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: object) else { return }
    out.sync {
        var bytes = [UInt8](data)
        bytes.append(0x0A)
        var sent = 0
        while sent < bytes.count {
            let n = bytes[sent...].withUnsafeBytes { Darwin.write(outFd, $0.baseAddress, $0.count) }
            if n <= 0 { exit(0) }
            sent += n
        }
    }
}

func handle(_ cmd: String, _ args: [String: Any] = [:]) throws -> Any {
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
    case "cached":
        // macOS's own recent results: no radio time, unlike a fresh scan.
        return (iface.cachedScanResults() ?? []).map(encode)
    case "current":
        return encode(iface)
    case "known":
        let profiles = iface.configuration()?.networkProfiles.array as? [CWNetworkProfile] ?? []
        return profiles.compactMap(\.ssid)
    case "join":
        return try join(iface, args)
    default:
        throw HelperError.unknownCommand(cmd)
    }
}

/// Errors come back as "JOIN|<code>|<needs password 0/1>|<message>" so the app can explain them.
func join(_ iface: CWInterface, _ args: [String: Any]) throws -> Any {
    guard let ssid = args["ssid"] as? String, let ssidData = ssid.data(using: .utf8) else { throw HelperError.unknownCommand("join") }
    let bssid = (args["bssid"] as? String)?.lowercased()
    var password = args["password"] as? String

    let found = (try? iface.scanForNetworks(withSSID: ssidData)) ?? []
    guard let target = found.first(where: { $0.bssid?.lowercased() == bssid }) ?? found.max(by: { $0.rssiValue < $1.rssiValue }) else {
        throw HelperError.join(code: 0, needsPassword: false, message: "not-found")
    }
    let open = target.supportsSecurity(.none) || target.supportsSecurity(.OWE)
    if password == nil && !open {
        // A saved network's password lives in the keychain; macOS may ask the user to allow access.
        var saved: NSString?
        if CWKeychainFindWiFiPassword(.user, ssidData, &saved) == errSecSuccess || CWKeychainFindWiFiPassword(.system, ssidData, &saved) == errSecSuccess {
            password = saved as String?
        }
        if password == nil { throw HelperError.join(code: 0, needsPassword: true, message: "no-saved-password") }
    }
    do {
        try iface.associate(to: target, password: open ? nil : password)
    } catch let err as NSError {
        throw HelperError.join(code: err.code, needsPassword: !open, message: err.localizedDescription)
    }
    return encode(iface)
}

enum HelperError: Error, CustomStringConvertible {
    case noInterface, unknownCommand(String)
    case join(code: Int, needsPassword: Bool, message: String)
    var description: String {
        switch self {
        case .join(let code, let needsPassword, let message): return "JOIN|\(code)|\(needsPassword ? 1 : 0)|\(message)"
        case .noInterface: return "No Wi-Fi interface found"
        case .unknownCommand(let c): return "Unknown command: \(c)"
        }
    }
}

location.onChange = { status in emit(["event": "location", "status": status]) }

func connect(to path: String) -> Int32? {
    let fd = socket(AF_UNIX, SOCK_STREAM, 0)
    guard fd >= 0 else { return nil }
    var addr = sockaddr_un()
    addr.sun_family = sa_family_t(AF_UNIX)
    let bytes = Array(path.utf8)
    guard bytes.count < MemoryLayout.size(ofValue: addr.sun_path) else { return nil }
    withUnsafeMutableBytes(of: &addr.sun_path) { buf in
        for (i, b) in bytes.enumerated() { buf[i] = b }
        buf[bytes.count] = 0
    }
    let ok = withUnsafePointer(to: &addr) {
        $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { Darwin.connect(fd, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) }
    }
    return ok == 0 ? fd : nil
}

if let path = socketPath {
    guard let fd = connect(to: path) else { exit(1) }
    inFd = fd
    outFd = fd
} else if CommandLine.arguments.count > 1 {
    // One-shot mode for debugging: `wifi-scanner scan`
    do { emit(["ok": true, "data": try handle(CommandLine.arguments[1])]) } catch { emit(["ok": false, "error": "\(error)"]) }
    exit(0)
}

func readLines(_ fd: Int32, _ onLine: (Data) -> Void) {
    var buffer = Data()
    var chunk = [UInt8](repeating: 0, count: 4096)
    while true {
        let n = Darwin.read(fd, &chunk, chunk.count)
        if n <= 0 { return }
        buffer.append(contentsOf: chunk[0..<n])
        while let nl = buffer.firstIndex(of: 0x0A) {
            onLine(buffer[buffer.startIndex..<nl])
            buffer = Data(buffer[(nl + 1)...])
        }
    }
}

Thread.detachNewThread {
    readLines(inFd) { data in
        guard let msg = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let id = msg["id"], let cmd = msg["cmd"] as? String
        else { return }
        (cmd == "scan" || cmd == "join" ? scanQueue : work).async {
            do { emit(["id": id, "ok": true, "data": try handle(cmd, msg["args"] as? [String: Any] ?? [:])]) }
            catch { emit(["id": id, "ok": false, "error": "\(error)"]) }
        }
    }
    exit(0)
}

emit(["event": "ready", "location": location.status])
// As its own app the scanner can show the Location prompt; as a child process it cannot.
if socketPath != nil { DispatchQueue.main.async { location.request() } }
RunLoop.main.run()
