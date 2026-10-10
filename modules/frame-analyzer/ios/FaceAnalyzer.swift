import CoreImage
import Vision

/**
 * Apple Vision face capture quality + landmarks, CIDetector smile/blink flags and
 * sharpness/exposure of the face crop. Output keys match the Android module.
 */
final class FaceAnalyzer {
  private let ciDetector = CIDetector(
    ofType: CIDetectorTypeFace,
    context: nil,
    options: [CIDetectorAccuracy: CIDetectorAccuracyHigh]
  )

  func analyze(_ image: CGImage, timeMs: Double) -> [String: Any] {
    let handler = VNImageRequestHandler(cgImage: image, orientation: .up, options: [:])
    let qualityRequest = VNDetectFaceCaptureQualityRequest()
    try? handler.perform([qualityRequest])
    let faces = qualityRequest.results ?? []

    let landmarksRequest = VNDetectFaceLandmarksRequest()
    landmarksRequest.inputFaceObservations = faces
    try? handler.perform([landmarksRequest])
    let landmarkFaces = landmarksRequest.results ?? []

    let width = Double(image.width)
    let height = Double(image.height)
    let ciFaces = (ciDetector?.features(
      in: CIImage(cgImage: image),
      options: [CIDetectorSmile: true, CIDetectorEyeBlink: true]
    ) ?? []).compactMap { $0 as? CIFaceFeature }

    var result: [String: Any] = [
      "timeMs": timeMs,
      "width": image.width,
      "height": image.height,
      "sharpness": ImageStats.sharpness(image, crop: CGRect(x: 0, y: 0, width: width, height: height), side: 256),
      "faces": faces.enumerated().map { index, face -> [String: Any] in
        let landmarks = landmarkFaces.count == faces.count ? landmarkFaces[index].landmarks : nil
        return describe(face, landmarks: landmarks, ciFaces: ciFaces, image: image)
      },
    ]
    if #available(iOS 18.0, *) {
      let aestheticsRequest = VNCalculateImageAestheticsScoresRequest()
      try? handler.perform([aestheticsRequest])
      if let score = aestheticsRequest.results?.first?.overallScore {
        result["aesthetics"] = Double(score)
      }
    }
    return result
  }

  private func describe(
    _ face: VNFaceObservation,
    landmarks: VNFaceLandmarks2D?,
    ciFaces: [CIFaceFeature],
    image: CGImage
  ) -> [String: Any] {
    let width = Double(image.width)
    let height = Double(image.height)
    let box = face.boundingBox  // normalized, bottom-left origin
    let topLeftY = 1 - Double(box.origin.y + box.height)
    let pixelRect = CGRect(
      x: Double(box.origin.x) * width,
      y: topLeftY * height,
      width: Double(box.width) * width,
      height: Double(box.height) * height
    ).intersection(CGRect(x: 0, y: 0, width: width, height: height))

    var description: [String: Any] = [
      "x": Double(box.origin.x),
      "y": topLeftY,
      "w": Double(box.width),
      "h": Double(box.height),
      "yaw": degrees(face.yaw),
      "pitch": degrees(face.pitch),
      "roll": degrees(face.roll),
      "sharpness": ImageStats.sharpness(image, crop: pixelRect, side: 128),
      "exposure": ImageStats.exposure(image, crop: pixelRect),
    ]
    if let quality = face.faceCaptureQuality {
      description["quality"] = Double(quality)
    }

    // CIDetector uses pixel coordinates with a bottom-left origin.
    let ciRect = CGRect(
      x: Double(box.origin.x) * width,
      y: Double(box.origin.y) * height,
      width: Double(box.width) * width,
      height: Double(box.height) * height
    )
    let ciFace = ciFaces.max { overlap($0.bounds, ciRect) < overlap($1.bounds, ciRect) }
      .flatMap { overlap($0.bounds, ciRect) > 0.3 ? $0 : nil }
    if let ciFace {
      description["smile"] = ciFace.hasSmile ? 0.85 : 0.15
    }
    if let left = eyeOpenness(landmarks?.leftEye) {
      description["leftEyeOpen"] = (ciFace?.leftEyeClosed ?? false) ? min(left, 0.2) : left
    }
    if let right = eyeOpenness(landmarks?.rightEye) {
      description["rightEyeOpen"] = (ciFace?.rightEyeClosed ?? false) ? min(right, 0.2) : right
    }
    return description
  }

  /** Eye height/width ratio from the landmark contour, mapped to 0..1. */
  private func eyeOpenness(_ region: VNFaceLandmarkRegion2D?) -> Double? {
    guard let points = region?.normalizedPoints, points.count >= 4 else { return nil }
    let xs = points.map { Double($0.x) }
    let ys = points.map { Double($0.y) }
    guard let minX = xs.min(), let maxX = xs.max(), let minY = ys.min(), let maxY = ys.max(),
          maxX - minX > 0 else { return nil }
    let ratio = (maxY - minY) / (maxX - minX)
    return min(max((ratio - 0.12) / (0.28 - 0.12), 0), 1)
  }

  private func degrees(_ radians: NSNumber?) -> Double {
    (radians?.doubleValue ?? 0) * 180 / .pi
  }

  private func overlap(_ a: CGRect, _ b: CGRect) -> Double {
    let intersection = a.intersection(b)
    guard !intersection.isNull else { return 0 }
    let inter = Double(intersection.width * intersection.height)
    let union = Double(a.width * a.height + b.width * b.height) - inter
    return union > 0 ? inter / union : 0
  }
}

/** Luminance statistics on a downscaled grayscale crop, matching the Android implementation. */
enum ImageStats {
  private static func luma(_ image: CGImage, crop: CGRect, side: Int) -> (values: [Int], width: Int, height: Int)? {
    guard crop.width >= 2, crop.height >= 2, let cropped = image.cropping(to: crop.integral) else { return nil }
    let scale = Double(side) / Double(max(cropped.width, cropped.height))
    let w = max(2, Int((Double(cropped.width) * scale).rounded()))
    let h = max(2, Int((Double(cropped.height) * scale).rounded()))
    guard let context = CGContext(
      data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0,
      space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue
    ) else { return nil }
    context.interpolationQuality = .medium
    context.draw(cropped, in: CGRect(x: 0, y: 0, width: w, height: h))
    guard let data = context.data else { return nil }
    let rowBytes = context.bytesPerRow
    let pointer = data.bindMemory(to: UInt8.self, capacity: rowBytes * h)
    var values = [Int](repeating: 0, count: w * h)
    for y in 0..<h {
      for x in 0..<w {
        values[y * w + x] = Int(pointer[y * rowBytes + x])
      }
    }
    return (values, w, h)
  }

  /** Variance of the 4-neighbour Laplacian; higher means sharper. */
  static func sharpness(_ image: CGImage, crop: CGRect, side: Int) -> Double {
    guard let stats = luma(image, crop: crop, side: side), stats.width >= 3, stats.height >= 3 else { return 0 }
    let v = stats.values
    let w = stats.width
    let h = stats.height
    var sum = 0.0
    var sumSquares = 0.0
    var count = 0.0
    for y in 1..<(h - 1) {
      for x in 1..<(w - 1) {
        let i = y * w + x
        let lap = Double(4 * v[i] - v[i - 1] - v[i + 1] - v[i - w] - v[i + w])
        sum += lap
        sumSquares += lap * lap
        count += 1
      }
    }
    let mean = sum / count
    return sumSquares / count - mean * mean
  }

  static func exposure(_ image: CGImage, crop: CGRect) -> [String: Double] {
    guard let v = luma(image, crop: crop, side: 96)?.values, !v.isEmpty else {
      return ["mean": 0, "clipHigh": 0, "clipLow": 0]
    }
    let n = Double(v.count)
    return [
      "mean": Double(v.reduce(0, +)) / n / 255,
      "clipHigh": Double(v.filter { $0 >= 250 }.count) / n,
      "clipLow": Double(v.filter { $0 <= 5 }.count) / n,
    ]
  }
}
