// Local Core Image encoder. No addresses are submitted to a QR service.
import Foundation
import CoreImage
import AppKit

let value=CommandLine.arguments[1]
let filter=CIFilter(name: "CIQRCodeGenerator")!
filter.setValue(Data(value.utf8), forKey: "inputMessage")
filter.setValue("M", forKey: "inputCorrectionLevel")
let code=filter.outputImage!.transformed(by: CGAffineTransform(scaleX: 10, y: 10))
let context=CIContext()
guard let image=context.createCGImage(code, from: code.extent) else { exit(1) }
let png=NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:])!
FileHandle.standardOutput.write(png)
