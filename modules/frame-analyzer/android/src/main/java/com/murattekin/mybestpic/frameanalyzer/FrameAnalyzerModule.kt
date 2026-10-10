package com.murattekin.mybestpic.frameanalyzer

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.io.File
import java.io.FileOutputStream

class AnalyzeOptions : Record {
  @Field val exact: Boolean = false
  @Field val maxSide: Int = 960
}

class FrameAnalyzerModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("FrameAnalyzer")

    Events("onProgress")

    AsyncFunction("getVideoInfo") { uri: String ->
      VideoSource(context, Uri.parse(uri)).use { it.info() }
    }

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
    }

    AsyncFunction("renderCard") { uri: String, timeMs: Double, maxSide: Int ->
      val frame = VideoSource(context, Uri.parse(uri)).use { it.frameAt(timeMs.toLong(), true, maxSide) }
        ?: throw FrameUnavailableException(timeMs)
      val dir = File(context.filesDir, "cards").apply { mkdirs() }
      val file = File(dir, "${uri.hashCode().toUInt()}_${timeMs.toLong()}.jpg")
      FileOutputStream(file).use { frame.compress(Bitmap.CompressFormat.JPEG, 90, it) }
      frame.recycle()
      Uri.fromFile(file).toString()
    }

    AsyncFunction("exportFrame") { uri: String, timeMs: Double ->
      FrameExporter(context).export(Uri.parse(uri), timeMs.toLong())
    }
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

  /** Exact mode decodes the precise frame; otherwise the nearest keyframe (much faster). */
  fun frameAt(timeMs: Long, exact: Boolean, maxSide: Int): Bitmap? {
    val option = if (exact) MediaMetadataRetriever.OPTION_CLOSEST else MediaMetadataRetriever.OPTION_CLOSEST_SYNC
    val timeUs = timeMs * 1000
    return if (maxSide > 0) {
      retriever.getScaledFrameAtTime(timeUs, option, maxSide, maxSide)
    } else {
      retriever.getFrameAtTime(timeUs, option)
    }
  }

  fun metadata(key: Int): String? = retriever.extractMetadata(key)

  override fun close() = retriever.release()
}
