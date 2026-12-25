// Decodes a finished film with AVFoundation, as QuickTime and Safari do, and prints what is in it.
//   swiftc -O probe.swift -o probe && ./probe film.mp4 [<frame> <picture.png>] ...
// Prints JSON: size, frame rate, decoded frames, colour tags, start times and lengths of picture
// and sound, the frame with the strongest jump in brightness after darkness, and sound onsets.
import AVFoundation
import CoreImage
import Foundation

let arguments = CommandLine.arguments
let asset = AVURLAsset(url: URL(fileURLWithPath: arguments[1]))
var wanted: [Int: String] = [:]
for i in stride(from: 2, to: arguments.count - 1, by: 2) {
  wanted[Int(arguments[i])!] = arguments[i + 1]
}

func load<T>(_ work: @escaping () async throws -> T) -> T {
  let gate = DispatchSemaphore(value: 0)
  var result: T?
  Task {
    do { result = try await work() } catch { print("failed: \(error)"); exit(1) }
    gate.signal()
  }
  gate.wait()
  return result!
}

var report: [String: Any] = [:]
let video = load { try await asset.loadTracks(withMediaType: .video) }.first!
let sound = load { try await asset.loadTracks(withMediaType: .audio) }.first
let format = load { try await video.load(.formatDescriptions) }.first!
let size = CMVideoFormatDescriptionGetDimensions(format)
report["size"] = "\(size.width)x\(size.height)"
report["fps"] = load { try await video.load(.nominalFrameRate) }
report["megabitsPerSecond"] = load { try await video.load(.estimatedDataRate) } / 1e6
let range = load { try await video.load(.timeRange) }
report["videoStart"] = range.start.seconds
report["videoSeconds"] = range.duration.seconds
let tags = (CMFormatDescriptionGetExtensions(format) as? [String: Any]) ?? [:]
for key in ["CVImageBufferColorPrimaries", "CVImageBufferTransferFunction", "CVImageBufferYCbCrMatrix", "FullRangeVideo"] {
  report[key] = tags[key].map { "\($0)" } ?? "none"
}

let reader = try AVAssetReader(asset: asset)
let output = AVAssetReaderTrackOutput(
  track: video,
  outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange])
output.alwaysCopiesSampleData = false
reader.add(output)
reader.startReading()
var frames = 0
var levels: [Double] = []
var times: [Double] = []
while let sample = output.copyNextSampleBuffer() {
  guard let buffer = CMSampleBufferGetImageBuffer(sample) else { continue }
  CVPixelBufferLockBaseAddress(buffer, .readOnly)
  let base = CVPixelBufferGetBaseAddressOfPlane(buffer, 0)!.assumingMemoryBound(to: UInt8.self)
  let row = CVPixelBufferGetBytesPerRowOfPlane(buffer, 0)
  let w = CVPixelBufferGetWidthOfPlane(buffer, 0)
  let h = CVPixelBufferGetHeightOfPlane(buffer, 0)
  var sum = 0
  var count = 0
  for y in stride(from: 0, to: h, by: 8) {
    for x in stride(from: 0, to: w, by: 8) {
      sum += Int(base[y * row + x])
      count += 1
    }
  }
  levels.append(Double(sum) / Double(count))
  times.append(CMSampleBufferGetPresentationTimeStamp(sample).seconds)
  if let path = wanted[frames] {
    // The raw planes, so that no colour management of the system comes in between.
    var data = Data()
    for y in 0..<h { data.append(UnsafeBufferPointer(start: base + y * row, count: w)) }
    let chroma = CVPixelBufferGetBaseAddressOfPlane(buffer, 1)!.assumingMemoryBound(to: UInt8.self)
    let chromaRow = CVPixelBufferGetBytesPerRowOfPlane(buffer, 1)
    for y in 0..<(h / 2) {
      data.append(UnsafeBufferPointer(start: chroma + y * chromaRow, count: w))
    }
    try data.write(to: URL(fileURLWithPath: path))
  }
  CVPixelBufferUnlockBaseAddress(buffer, .readOnly)
  frames += 1
}
if reader.status != .completed { print("failed: \(String(describing: reader.error))"); exit(1) }
report["decodedFrames"] = frames
report["firstFrameAt"] = times.first ?? -1
var flashes: [String] = []
for i in stride(from: 1, to: levels.count, by: 1) where levels[i] - levels[i - 1] > 70 {
  flashes.append(String(format: "frame %d at %.4f s", i, times[i]))
}
report["flashes"] = flashes

if let sound {
  let soundRange = load { try await sound.load(.timeRange) }
  report["audioStart"] = soundRange.start.seconds
  report["audioSeconds"] = soundRange.duration.seconds
  report["audioMegabitsPerSecond"] = load { try await sound.load(.estimatedDataRate) } / 1e6
  let audioReader = try AVAssetReader(asset: asset)
  let audioOutput = AVAssetReaderTrackOutput(
    track: sound,
    outputSettings: [
      AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 16,
      AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false,
      AVLinearPCMIsNonInterleaved: false, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 2,
    ])
  audioReader.add(audioOutput)
  audioReader.startReading()
  var onsets: [String] = []
  var quietSince = -1.0
  var peak = 0
  while let sample = audioOutput.copyNextSampleBuffer() {
    guard let block = CMSampleBufferGetDataBuffer(sample) else { continue }
    let start = CMSampleBufferGetPresentationTimeStamp(sample).seconds
    var length = 0
    var pointer: UnsafeMutablePointer<Int8>?
    CMBlockBufferGetDataPointer(block, atOffset: 0, lengthAtOffsetOut: nil, totalLengthOut: &length, dataPointerOut: &pointer)
    pointer!.withMemoryRebound(to: Int16.self, capacity: length / 2) { values in
      for i in 0..<(length / 4) {
        let level = max(abs(Int(values[i * 2])), abs(Int(values[i * 2 + 1])))
        peak = max(peak, level)
        let time = start + Double(i) / 48000
        if level > 2600 {
          if time - quietSince > 0.35, onsets.count < 40 { onsets.append(String(format: "%.4f", time)) }
          quietSince = time
        }
      }
    }
  }
  report["audioPeak"] = Double(peak) / 32768
  report["audioOnsetsAfterQuiet"] = onsets
}
let text = try JSONSerialization.data(withJSONObject: report, options: [.prettyPrinted, .sortedKeys])
print(String(data: text, encoding: .utf8)!)
