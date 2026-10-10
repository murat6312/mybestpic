package com.murattekin.mybestpic.frameanalyzer

import android.content.Context
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri

/** Lists sync-sample (keyframe) timestamps from the container index without decoding. */
internal object KeyframeIndex {
  private const val MAX_KEYFRAMES = 2000

  fun timesMs(context: Context, uri: Uri): List<Long> {
    val extractor = MediaExtractor()
    try {
      extractor.setDataSource(context, uri, null)
      val track = (0 until extractor.trackCount).firstOrNull {
        extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("video/") == true
      } ?: return emptyList()
      extractor.selectTrack(track)
      extractor.seekTo(0, MediaExtractor.SEEK_TO_NEXT_SYNC)
      val times = mutableListOf<Long>()
      var last = -1L
      while (times.size < MAX_KEYFRAMES) {
        val t = extractor.sampleTime
        if (t < 0 || t <= last) break
        times.add(t / 1000)
        last = t
        // Step 1 ms, not 1 us: edit-list shifts can round the next seek back onto the same keyframe.
        extractor.seekTo(t + 1000, MediaExtractor.SEEK_TO_NEXT_SYNC)
      }
      return times
    } finally {
      extractor.release()
    }
  }
}
