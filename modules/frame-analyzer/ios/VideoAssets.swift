import AVFoundation
import Photos

/** Resolves ph:// and file:// URIs to AVAssets and builds frame generators. */
enum VideoAssets {
  static func phAsset(_ uri: String) -> PHAsset? {
    guard uri.hasPrefix("ph://") else { return nil }
    let identifier = String(uri.dropFirst("ph://".count))
    return PHAsset.fetchAssets(withLocalIdentifiers: [identifier], options: nil).firstObject
  }

  static func load(_ uri: String) async throws -> AVAsset {
    if uri.hasPrefix("ph://") {
      guard let asset = phAsset(uri) else { throw VideoNotFoundException(uri) }
      let options = PHVideoRequestOptions()
      options.isNetworkAccessAllowed = true
      options.version = .current
      options.deliveryMode = .highQualityFormat
      return try await withCheckedThrowingContinuation { continuation in
        PHImageManager.default().requestAVAsset(forVideo: asset, options: options) { avAsset, _, _ in
          if let avAsset {
            continuation.resume(returning: avAsset)
          } else {
            continuation.resume(throwing: VideoNotFoundException(uri))
          }
        }
      }
    }
    guard let url = URL(string: uri) else { throw VideoNotFoundException(uri) }
    return AVURLAsset(url: url)
  }

  /** exact = zero tolerance (precise frame); otherwise +-250 ms, which decodes much faster. */
  static func generator(for uri: String, exact: Bool, maxSide: Int) async throws -> AVAssetImageGenerator {
    let generator = AVAssetImageGenerator(asset: try await load(uri))
    generator.appliesPreferredTrackTransform = true
    if maxSide > 0 {
      generator.maximumSize = CGSize(width: maxSide, height: maxSide)
    }
    let tolerance = exact ? CMTime.zero : CMTime(value: 250, timescale: 1000)
    generator.requestedTimeToleranceBefore = tolerance
    generator.requestedTimeToleranceAfter = tolerance
    return generator
  }

  /**
   * Millisecond times arrive rounded up to the next integer; +0.5 ms keeps zero-tolerance lookups
   * inside the frame that was scored instead of the one before it.
   */
  static func frameTime(_ timeMs: Double) -> CMTime {
    CMTime(value: CMTimeValue(((timeMs + 0.5) * 1000).rounded(.down)), timescale: 1_000_000)
  }

  /** FNV-1a; Swift's hashValue changes between launches, file names must not. */
  static func stableHash(_ text: String) -> String {
    var hash: UInt64 = 0xcbf29ce484222325
    for byte in text.utf8 {
      hash ^= UInt64(byte)
      hash = hash &* 0x100000001b3
    }
    return String(hash, radix: 16)
  }
}
