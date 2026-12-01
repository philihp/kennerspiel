// swift-tools-version: 5.10
import PackageDescription

// KennerspielKit holds no game rules. It speaks to the server, decodes the
// state that the server sends, and calculates where things go on the screen.
let package = Package(
    name: "KennerspielKit",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "KennerspielKit", targets: ["KennerspielKit"]),
    ],
    targets: [
        .target(name: "KennerspielKit"),
        .testTarget(name: "KennerspielKitTests", dependencies: ["KennerspielKit"]),
    ]
)
