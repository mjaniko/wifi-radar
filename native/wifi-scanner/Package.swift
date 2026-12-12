// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "wifi-scanner",
    platforms: [.macOS(.v13)],
    products: [.executable(name: "wifi-scanner", targets: ["WifiScanner"])],
    targets: [
        .executableTarget(
            name: "WifiScanner",
            path: "Sources/WifiScanner",
            linkerSettings: [
                .linkedFramework("CoreWLAN"),
                .linkedFramework("CoreLocation")
            ]
        )
    ]
)
