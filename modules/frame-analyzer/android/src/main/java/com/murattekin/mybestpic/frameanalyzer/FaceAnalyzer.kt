package com.murattekin.mybestpic.frameanalyzer

import android.graphics.Bitmap
import android.graphics.Rect
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.face.FaceDetection
import com.google.mlkit.vision.face.FaceDetectorOptions
import kotlin.math.max
import kotlin.math.roundToInt

/** Runs ML Kit face classification plus sharpness/exposure measurements on one frame. */
internal class FaceAnalyzer : AutoCloseable {
  private val detector = FaceDetection.getClient(
    FaceDetectorOptions.Builder()
      .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_ACCURATE)
      .setClassificationMode(FaceDetectorOptions.CLASSIFICATION_MODE_ALL)
      .setMinFaceSize(0.08f)
      .build()
  )

  fun analyze(frame: Bitmap, timeMs: Double): Map<String, Any?> {
    val faces = Tasks.await(detector.process(InputImage.fromBitmap(frame, 0)))
    val w = frame.width.toDouble()
    val h = frame.height.toDouble()
    return mapOf(
      "timeMs" to timeMs,
      "width" to frame.width,
      "height" to frame.height,
      "sharpness" to ImageStats.sharpness(frame, Rect(0, 0, frame.width, frame.height), 256),
      "aesthetics" to null,
      "faces" to faces.map { face ->
        val b = face.boundingBox
        val crop = Rect(
          b.left.coerceIn(0, frame.width - 1), b.top.coerceIn(0, frame.height - 1),
          b.right.coerceIn(1, frame.width), b.bottom.coerceIn(1, frame.height)
        )
        mapOf(
          "x" to b.left / w, "y" to b.top / h, "w" to b.width() / w, "h" to b.height() / h,
          "yaw" to face.headEulerAngleY.toDouble(),
          "pitch" to face.headEulerAngleX.toDouble(),
          "roll" to face.headEulerAngleZ.toDouble(),
          "smile" to face.smilingProbability?.toDouble(),
          "leftEyeOpen" to face.leftEyeOpenProbability?.toDouble(),
          "rightEyeOpen" to face.rightEyeOpenProbability?.toDouble(),
          "quality" to null,
          "sharpness" to ImageStats.sharpness(frame, crop, 128),
          "exposure" to ImageStats.exposure(frame, crop),
        )
      },
    )
  }

  override fun close() = detector.close()
}

/** Luminance statistics on a downscaled crop, so values are comparable across resolutions. */
internal object ImageStats {
  private class Luma(val values: IntArray, val width: Int, val height: Int)

  private fun lumaOf(frame: Bitmap, crop: Rect, side: Int): Luma {
    if (crop.width() < 2 || crop.height() < 2) return Luma(IntArray(0), 0, 0)
    val scale = side.toDouble() / max(crop.width(), crop.height())
    val sw = max(2, (crop.width() * scale).roundToInt())
    val sh = max(2, (crop.height() * scale).roundToInt())
    val cropped = Bitmap.createBitmap(frame, crop.left, crop.top, crop.width(), crop.height())
    val small = Bitmap.createScaledBitmap(cropped, sw, sh, true)
    val pixels = IntArray(sw * sh)
    small.getPixels(pixels, 0, sw, 0, 0, sw, sh)
    if (small !== cropped) small.recycle()
    if (cropped !== frame) cropped.recycle()
    val values = IntArray(pixels.size) { i ->
      val p = pixels[i]
      (((p shr 16) and 0xFF) * 299 + ((p shr 8) and 0xFF) * 587 + (p and 0xFF) * 114) / 1000
    }
    return Luma(values, sw, sh)
  }

  /** Variance of the 4-neighbour Laplacian; higher means sharper. */
  fun sharpness(frame: Bitmap, crop: Rect, side: Int): Double {
    val luma = lumaOf(frame, crop, side)
    val v = luma.values
    val sw = luma.width
    if (sw < 3 || luma.height < 3) return 0.0
    var sum = 0.0
    var sumSq = 0.0
    var n = 0
    for (y in 1 until luma.height - 1) {
      for (x in 1 until sw - 1) {
        val i = y * sw + x
        val lap = (4 * v[i] - v[i - 1] - v[i + 1] - v[i - sw] - v[i + sw]).toDouble()
        sum += lap
        sumSq += lap * lap
        n++
      }
    }
    val mean = sum / n
    return sumSq / n - mean * mean
  }

  fun exposure(frame: Bitmap, crop: Rect): Map<String, Double> {
    val v = lumaOf(frame, crop, 96).values
    if (v.isEmpty()) return mapOf("mean" to 0.0, "clipHigh" to 0.0, "clipLow" to 0.0)
    return mapOf(
      "mean" to v.average() / 255.0,
      "clipHigh" to v.count { it >= 250 }.toDouble() / v.size,
      "clipLow" to v.count { it <= 5 }.toDouble() / v.size,
    )
  }
}
