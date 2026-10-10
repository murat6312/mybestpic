package com.murattekin.mybestpic.frameanalyzer

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import java.io.File
import java.io.FileOutputStream
import kotlin.math.max
import kotlin.math.roundToInt

class AnalyzeOptions : Record {
  @Field val exact: Boolean = false
  @Field val maxSide: Int = 960
}

class FrameAnalyzerModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  // Decoding and ML block for seconds; keep them off Expo's shared single-thread queue.
  private val workScope = CoroutineScope(Dispatchers.IO + SupervisorJob())

  private val cardsDir: File
    get() = File(context.filesDir, "cards").apply { mkdirs() }

  override fun definition() = ModuleDefinition {
    Name("FrameAnalyzer")

    Events("onProgress")

    /** Cards are stored by file name only; this base URI is resolved on every launch. */
    Constant("cardsDirectory") { Uri.fromFile(cardsDir).toString() + "/" }

    OnDestroy { workScope.cancel() }

    AsyncFunction("getVideoInfo") { uri: String ->
      VideoSource(context, Uri.parse(uri)).use { it.info() }
    }.runOnQueue(workScope)

    AsyncFunction("analyzeFrames") { uri: String, timesMs: List<Double>, options: AnalyzeOptions ->
      val faceAnalyzer = FaceAnalyzer()
      try {
        VideoSource(context, Uri.parse(uri)).use { source ->
          timesMs.mapIndexed { index, timeMs ->
            val frame = source.frameAt(timeMs.toLong(), options.exact, options.maxSide)
            val result = frame?.let { faceAnalyzer.analyze(it, timeMs) }
            frame?.recycle()
            sendEvent("onProgress", mapOf("uri" to uri, "done" to index + 1, "total" to timesMs.size))
            result
          }.filterNotNull()
        }
      } finally {
        faceAnalyzer.close()
      }
    }.runOnQueue(workScope)

    /** Writes a JPEG preview of the exact frame and returns its file name inside cardsDirectory. */
    AsyncFunction("renderCard") { uri: String, timeMs: Double, maxSide: Int ->
      val frame = VideoSource(context, Uri.parse(uri)).use { it.frameAt(timeMs.toLong(), true, maxSide) }
        ?: throw FrameUnavailableException(timeMs)
      val file = File(cardsDir, "${uri.hashCode().toUInt()}_${timeMs.toLong()}.jpg")
      FileOutputStream(file).use { frame.compress(Bitmap.CompressFormat.JPEG, 90, it) }
      frame.recycle()
      file.name
    }.runOnQueue(workScope)

    AsyncFunction("exportFrame") { uri: String, timeMs: Double ->
      FrameExporter(context).export(Uri.parse(uri), timeMs.toLong())
    }.runOnQueue(workScope)
  }
}

internal class FrameUnavailableException(timeMs: Double) :
  expo.modules.kotlin.exception.CodedException("No frame could be decoded at ${timeMs.toLong()} ms")

/** Wraps MediaMetadataRetriever; one instance per video and call. */
internal class VideoSource(private val context: Context, private val uri: Uri) : AutoCloseable {
  private val retriever = MediaMetadataRetriever().apply { setDataSource(context, uri) }

  fun info(): Map<String, Any?> {
    val duration = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
    val width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
    val height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
    val rotation = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
    val rotated = rotation == 90 || rotation == 270
    return mapOf(
      "durationMs" to duration,
      "width" to if (rotated) height else width,
      "height" to if (rotated) width else height,
      "keyframeTimesMs" to KeyframeIndex.timesMs(context, uri),
    )
  }

  /**
   * Exact mode decodes the precise frame; otherwise the nearest keyframe (much faster).
   * maxSide <= 0 returns the full resolution. Frames come back already rotated upright.
   */
  fun frameAt(timeMs: Long, exact: Boolean, maxSide: Int): Bitmap? {
    val option = if (exact) MediaMetadataRetriever.OPTION_CLOSEST else MediaMetadataRetriever.OPTION_CLOSEST_SYNC
    val timeUs = timeMs * 1000
    if (maxSide <= 0) return retriever.getFrameAtTime(timeUs, option)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      return retriever.getScaledFrameAtTime(timeUs, option, maxSide, maxSide)
    }
    // getScaledFrameAtTime needs API 27; decode full size and scale down on older devices.
    val full = retriever.getFrameAtTime(timeUs, option) ?: return null
    val scale = maxSide.toFloat() / max(full.width, full.height)
    if (scale >= 1f) return full
    val scaled = Bitmap.createScaledBitmap(
      full,
      (full.width * scale).roundToInt().coerceAtLeast(1),
      (full.height * scale).roundToInt().coerceAtLeast(1),
      true,
    )
    if (scaled !== full) full.recycle()
    return scaled
  }

  fun metadata(key: Int): String? = retriever.extractMetadata(key)

  override fun close() = retriever.release()
}
