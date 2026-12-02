// swift-tools-version: 6.2
import PackageDescription

let package = Package(
    name: "WithHumanSetup",
    platforms: [.macOS(.v26)],
    targets: [
        .executableTarget(
            name: "WithHumanSetup"
        ),
    ]
)
