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
    let imageSize = CGSize(width: width, height: height)
    let left = eyeOpenness(landmarks?.leftEye, imageSize: imageSize)
    let right = eyeOpenness(landmarks?.rightEye, imageSize: imageSize)
    // A Core Image "closed" flag wins even when the landmark contour is missing.
    if ciFace?.leftEyeClosed == true {
      description["leftEyeOpen"] = min(left ?? 0.1, 0.2)
    } else if let left {
      description["leftEyeOpen"] = left
    }
    if ciFace?.rightEyeClosed == true {
      description["rightEyeOpen"] = min(right ?? 0.1, 0.2)
    } else if let right {
      description["rightEyeOpen"] = right
    }
    return description
  }

  /**
   * Eye height/width ratio from the landmark contour in image pixels, measured along the eye's own
   * axis (the two farthest points) so head tilt does not make a closed eye look open. Mapped to 0..1.
   */
  private func eyeOpenness(_ region: VNFaceLandmarkRegion2D?, imageSize: CGSize) -> Double? {
    guard let region, region.pointCount >= 4 else { return nil }
    let points = region.pointsInImage(imageSize: imageSize)
    var p0 = points[0]
    var p1 = points[0]
    var longest = 0.0
    for i in 0..<points.count {
      for j in (i + 1)..<points.count {
        let d = hypot(Double(points[j].x - points[i].x), Double(points[j].y - points[i].y))
        if d > longest {
          longest = d
          p0 = points[i]
          p1 = points[j]
        }
      }
    }
    guard longest > 0 else { return nil }
    let angle = atan2(Double(p1.y - p0.y), Double(p1.x - p0.x))
    let c = cos(angle)
    let s = sin(angle)
    let along = points.map { Double($0.x - p0.x) * c + Double($0.y - p0.y) * s }
    let across = points.map { -Double($0.x - p0.x) * s + Double($0.y - p0.y) * c }
    guard let minX = along.min(), let maxX = along.max(), let minY = across.min(), let maxY = across.max(),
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
