import AVFoundation
import CoreLocation
import ImageIO
import Photos
import UniformTypeIdentifiers

/**
 * Saves a full-resolution frame to the photo library. Capture date = video date + frame offset,
 * written both to EXIF and to the PHAsset so Photos sorts it next to the source video.
 */
enum FrameExporter {
  private final class IdentifierBox {
    var value: String?
  }

  static func export(uri: String, timeMs: Double) async throws -> String {
    let generator = try await VideoAssets.generator(for: uri, exact: true, maxSide: 0)
    let frame = try await generator.image(at: CMTime(value: CMTimeValue(timeMs), timescale: 1000))
    let source = VideoAssets.phAsset(uri)
    let capturedAt = source?.creationDate?.addingTimeInterval(CMTimeGetSeconds(frame.actualTime))
    let location = source?.location

    let data = try jpegData(frame.image, capturedAt: capturedAt, location: location)
    let identifier = IdentifierBox()
    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      PHPhotoLibrary.shared().performChanges({
        let request = PHAssetCreationRequest.forAsset()
        request.addResource(with: .photo, data: data, options: nil)
        request.creationDate = capturedAt
        request.location = location
        identifier.value = request.placeholderForCreatedAsset?.localIdentifier
      }, completionHandler: { success, error in
        if success {
          continuation.resume()
        } else {
          continuation.resume(throwing: error ?? GallerySaveException())
        }
      })
    }
    guard let value = identifier.value else { throw GallerySaveException() }
    return "ph://\(value)"
  }

  private static func jpegData(_ image: CGImage, capturedAt: Date?, location: CLLocation?) throws -> Data {
    let output = NSMutableData()
    guard let destination = CGImageDestinationCreateWithData(
      output as CFMutableData, UTType.jpeg.identifier as CFString, 1, nil
    ) else { throw GallerySaveException() }

    var properties: [CFString: Any] = [kCGImageDestinationLossyCompressionQuality: 0.95]
    if let capturedAt {
      let formatter = DateFormatter()
      formatter.locale = Locale(identifier: "en_US_POSIX")
      formatter.timeZone = .current
      formatter.dateFormat = "yyyy:MM:dd HH:mm:ss"
      let offsetFormatter = DateFormatter()
      offsetFormatter.locale = Locale(identifier: "en_US_POSIX")
      offsetFormatter.timeZone = .current
      offsetFormatter.dateFormat = "xxx"
      properties[kCGImagePropertyExifDictionary] = [
        kCGImagePropertyExifDateTimeOriginal: formatter.string(from: capturedAt),
        kCGImagePropertyExifOffsetTimeOriginal: offsetFormatter.string(from: capturedAt),
      ]
    }
    if let coordinate = location?.coordinate {
      properties[kCGImagePropertyGPSDictionary] = [
        kCGImagePropertyGPSLatitude: abs(coordinate.latitude),
        kCGImagePropertyGPSLatitudeRef: coordinate.latitude >= 0 ? "N" : "S",
        kCGImagePropertyGPSLongitude: abs(coordinate.longitude),
        kCGImagePropertyGPSLongitudeRef: coordinate.longitude >= 0 ? "E" : "W",
      ]
    }
    CGImageDestinationAddImage(destination, image, properties as CFDictionary)
    guard CGImageDestinationFinalize(destination) else { throw GallerySaveException() }
    return output as Data
  }
}
