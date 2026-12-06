// Package approved square artwork as a rounded macOS icon with transparent padding.
import AppKit

let arguments = CommandLine.arguments
if arguments.count != 3 {
    fatalError("Usage: render-macos-icon.swift <source.png> <output.png>")
}
guard let source = NSImage(contentsOfFile: arguments[1]),
      let bitmap = NSBitmapImageRep(
        bitmapDataPlanes: nil, pixelsWide: 1024, pixelsHigh: 1024,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true,
        isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0
      ), let context = NSGraphicsContext(bitmapImageRep: bitmap) else {
    fatalError("Cannot load artwork or create icon canvas")
}
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = context
context.imageInterpolation = .high
let canvas = NSRect(x: 0, y: 0, width: 1024, height: 1024)
NSColor.clear.setFill()
canvas.fill(using: .copy)
let tile = NSRect(x: 100, y: 100, width: 824, height: 824)
NSBezierPath(roundedRect: tile, xRadius: 185, yRadius: 185).addClip()
source.draw(in: tile, from: .zero, operation: .sourceOver, fraction: 1)
context.flushGraphics()
NSGraphicsContext.restoreGraphicsState()
guard let png = bitmap.representation(using: .png, properties: [:]) else {
    fatalError("Cannot encode icon")
}
try png.write(to: URL(fileURLWithPath: arguments[2]))
// Both Dock PNGs and the generated ICNS must retain transparent margins.
guard bitmap.colorAt(x: 0, y: 0)!.alphaComponent == 0,
      bitmap.colorAt(x: 512, y: 50)!.alphaComponent == 0,
      bitmap.colorAt(x: 105, y: 105)!.alphaComponent == 0,
      bitmap.colorAt(x: 512, y: 512)!.alphaComponent > 0.99 else {
    fatalError("Icon padding or rounded-corner alpha is invalid")
}
print("Rendered rounded 1024px icon with transparent margins: \(arguments[2])")
