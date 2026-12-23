import Foundation; import Vision; import CoreImage; import AppKit
// lift.swift <in.png> <mask-out.png> – the subject of a painting as a soft mask, with the system's own subject lifting
let a = CommandLine.arguments, url = URL(fileURLWithPath: a[1]), handler = VNImageRequestHandler(url: url)
let request = VNGenerateForegroundInstanceMaskRequest()
try handler.perform([request])
guard let r = request.results?.first else { print("no subject"); exit(1) }
print("instances", r.allInstances.count)
let buffer = try r.generateScaledMaskForImage(forInstances: r.allInstances, from: handler)
let image = CIImage(cvPixelBuffer: buffer), context = CIContext()
try context.writePNGRepresentation(of: image, to: URL(fileURLWithPath: a[2]), format: .L8, colorSpace: CGColorSpace(name: CGColorSpace.linearGray)!)
print("mask", image.extent)
