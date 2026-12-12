// swift-tools-version:5.9
import PackageDescription

let infoPlist = Context.packageDirectory + "/Info.plist"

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
                .linkedFramework("CoreLocation"),
                // An embedded Info.plist gives the bare binary a bundle identity that TCC can grant Location to.
                .unsafeFlags(["-Xlinker", "-sectcreate", "-Xlinker", "__TEXT", "-Xlinker", "__info_plist", "-Xlinker", infoPlist])
            ]
        )
    ]
)
