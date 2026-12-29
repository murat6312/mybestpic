import AVFoundation
import ExpoModulesCore
import UIKit

struct AnalyzeOptions: Record {
  @Field var exact: Bool = false
  @Field var maxSide: Int = 960
}

public class FrameAnalyzerModule: Module {
  /** Regenerable previews: Application Support, excluded from iCloud backup. */
  private static let cardsDirectory: URL = {
    let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    var dir = base.appendingPathComponent("cards", isDirectory: true)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    try? dir.setResourceValues(values)
    return dir
  }()

  public func definition() -> ModuleDefinition {
    Name("FrameAnalyzer")

    Events("onProgress")

    // The container path changes between app updates, so cards are stored by name and resolved here.
    Constant("cardsDirectory") { () -> String in
      Self.cardsDirectory.absoluteString
    }

    // Keeps a folder and everything in it (the SQLite databases with their -wal and -shm files) out of
    // iCloud and computer backups. Created first, so it can run before the first database is opened.
    Function("excludeFromBackup") { (path: String) throws in
      var dir = URL(fileURLWithPath: path, isDirectory: true)
      try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try dir.setResourceValues(values)
    }

    AsyncFunction("getVideoInfo") { (uri: String) async throws -> [String: Any] in
      let asset = try await VideoAssets.load(uri)
      let duration = try await asset.load(.duration)
      guard let track = try await asset.loadTracks(withMediaType: .video).first else {
        throw VideoNotFoundException(uri)
      }
      let (size, transform) = try await track.load(.naturalSize, .preferredTransform)
      let oriented = CGRect(origin: .zero, size: size).applying(transform)
      let durationMs = CMTimeGetSeconds(duration) * 1000
      // iOS decodes arbitrary times cheaply, so evenly spaced samples stand in for keyframes.
      let samples = Array(stride(from: 0.0, to: durationMs, by: 500.0))
      return [
        "durationMs": durationMs,
        "width": abs(oriented.width),
        "height": abs(oriented.height),
        "keyframeTimesMs": samples,
      ]
    }

    AsyncFunction("analyzeFrames") { (uri: String, timesMs: [Double], options: AnalyzeOptions) async throws -> [[String: Any]] in
      let generator = try await VideoAssets.generator(for: uri, exact: options.exact, maxSide: options.maxSide)
      let analyzer = FaceAnalyzer()
      var results: [[String: Any]] = []
      for (index, timeMs) in timesMs.enumerated() {
        let requested = CMTime(value: CMTimeValue(timeMs), timescale: 1000)
        if let frame = try? await generator.image(at: requested) {
          // Round up so the integer time handed back to renderCard/exportFrame falls inside this frame.
          let actualMs = (CMTimeGetSeconds(frame.actualTime) * 1000).rounded(.up)
          results.append(analyzer.analyze(frame.image, timeMs: actualMs))
        }
        self.sendEvent("onProgress", ["uri": uri, "done": index + 1, "total": timesMs.count])
      }
      return results
    }

    AsyncFunction("renderCard") { (uri: String, timeMs: Double, maxSide: Int) async throws -> String in
      let generator = try await VideoAssets.generator(for: uri, exact: true, maxSide: maxSide)
      let frame = try await generator.image(at: VideoAssets.frameTime(timeMs))
      guard let data = UIImage(cgImage: frame.image).jpegData(compressionQuality: 0.9) else {
        throw FrameUnavailableException(timeMs)
      }
      let name = "\(VideoAssets.stableHash(uri))_\(Int(timeMs)).jpg"
      try data.write(to: Self.cardsDirectory.appendingPathComponent(name))
      return name
    }

    AsyncFunction("exportFrame") { (uri: String, timeMs: Double) async throws -> String in
      try await FrameExporter.export(uri: uri, timeMs: timeMs)
    }
  }
}

final class VideoNotFoundException: GenericException<String> {
  override var reason: String { "Video could not be loaded: \(param)" }
}

final class FrameUnavailableException: GenericException<Double> {
  override var reason: String { "No frame could be decoded at \(Int(param)) ms" }
}

final class GallerySaveException: Exception {
  override var reason: String { "The frame could not be saved to the gallery" }
}
