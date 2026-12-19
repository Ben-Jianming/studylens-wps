import Foundation
import ImageIO
import Vision
import CoreML

// One WPS image at a time. There are no file paths, screen APIs or write targets.
// Decode a bounded first frame only. Running in a short-lived process also keeps
// Vision's working set out of the menu bar service while it is idle.
func readImage(_ bytes: Data) throws -> [String]? {
    guard !bytes.isEmpty, bytes.count <= 6 * 1024 * 1024,
          let src = CGImageSourceCreateWithData(bytes as CFData, [kCGImageSourceShouldCache:false] as CFDictionary),
          let type = CGImageSourceGetType(src) as String?,
          ["public.png","public.jpeg","com.microsoft.bmp","public.tiff","org.webmproject.webp"].contains(type),
          let meta = CGImageSourceCopyPropertiesAtIndex(src,0,nil) as? [CFString:Any],
          let w = meta[kCGImagePropertyPixelWidth] as? Int, let h = meta[kCGImagePropertyPixelHeight] as? Int,
          (20...20000).contains(w), (12...20000).contains(h), w*h <= 48000000 else {return nil}
    let opts: [CFString:Any] = [
        kCGImageSourceCreateThumbnailFromImageAlways:true,
        kCGImageSourceCreateThumbnailWithTransform:true,
        kCGImageSourceThumbnailMaxPixelSize:min(2600,max(w,h)),
        kCGImageSourceShouldCacheImmediately:true
    ]
    guard let image = CGImageSourceCreateThumbnailAtIndex(src,0,opts as CFDictionary) else {return nil}
    let request = VNRecognizeTextRequest()
    request.recognitionLanguages = ["en-US"]
    request.recognitionLevel = CommandLine.arguments.dropFirst().first == "--fast" ? .fast : .accurate
    request.usesLanguageCorrection = true
    request.minimumTextHeight = 0.006
    // Prefer CPU when available. Some system models still trigger first-use
    // compilation. The parent bounds this attempt and can retry in fast mode.
    for (stage, devices) in try request.supportedComputeStageDevices {
        for device in devices {
            if case .cpu = device {
                request.setComputeDevice(device,for:stage)
                break
            }
        }
    }
    // Give small text in low-resolution embedded screenshots a larger reading size.
    var input = image
    if image.width < 1600 && image.height < 1200 {
        let space=CGColorSpaceCreateDeviceRGB()
        let width=image.width*2, height=image.height*2
        if let canvas=CGContext(data:nil,width:width,height:height,bitsPerComponent:8,bytesPerRow:width*4,space:space,bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue) {
            canvas.interpolationQuality = .high
            canvas.setFillColor(CGColor(gray:1,alpha:1))
            canvas.fill(CGRect(x:0,y:0,width:width,height:height))
            canvas.draw(image,in:CGRect(x:0,y:0,width:width,height:height))
            input=canvas.makeImage() ?? image
        }
    }
    try VNImageRequestHandler(cgImage:input,orientation:.up).perform([request])
    var lines = [String](), remaining = 6500
    for result in request.results ?? [] {
        guard let candidate = result.topCandidates(1).first, candidate.confidence >= 0.35 else {continue}
        let word = candidate.string.replacingOccurrences(of:"\u{FFFF}",with:" ").components(separatedBy:.controlCharacters).joined(separator:" ")
            .trimmingCharacters(in:.whitespacesAndNewlines)
        guard word.range(of:"[A-Za-z]{2}",options:.regularExpression) != nil else {continue}
        let line = String(word.prefix(min(remaining,500)))
        lines.append(line)
        remaining -= line.count
        if lines.count>=160 || remaining<=0 {break}
    }
    return lines
}
let bytes = FileHandle.standardInput.readDataToEndOfFile()
guard let lines = try? readImage(bytes), let json=try? JSONEncoder().encode(lines) else {exit(1)}
FileHandle.standardOutput.write(json)
