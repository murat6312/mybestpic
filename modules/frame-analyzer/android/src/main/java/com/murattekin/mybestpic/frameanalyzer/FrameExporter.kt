package com.murattekin.mybestpic.frameanalyzer

import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.exifinterface.media.ExifInterface
import java.io.File
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.abs

/**
 * Saves a full-resolution frame to the gallery (Pictures/Golden Frame). The capture time is the
 * video's capture time plus the frame offset, written to EXIF so MediaStore sorts it correctly.
 */
internal class FrameExporter(private val context: Context) {
  fun export(uri: Uri, timeMs: Long): String {
    var takenAt: Long? = null
    var location: Pair<Double, Double>? = null
    val frame = VideoSource(context, uri).use { source ->
      takenAt = parseVideoDate(source.metadata(MediaMetadataRetriever.METADATA_KEY_DATE))
        ?: queryDateTaken(uri)
      location = parseIso6709(source.metadata(MediaMetadataRetriever.METADATA_KEY_LOCATION))
      source.frameAt(timeMs, exact = true, maxSide = 0)
    } ?: throw FrameUnavailableException(timeMs.toDouble())
    val capturedAt = takenAt?.plus(timeMs)

    val tmp = File(context.cacheDir, "export_${System.nanoTime()}.jpg")
    try {
      FileOutputStream(tmp).use { frame.compress(Bitmap.CompressFormat.JPEG, 95, it) }
      frame.recycle()
      writeExif(tmp, capturedAt, location)
      return insertIntoGallery(tmp, capturedAt)
    } finally {
      tmp.delete()
    }
  }

  private fun writeExif(file: File, capturedAt: Long?, location: Pair<Double, Double>?) {
    val exif = ExifInterface(file)
    if (capturedAt != null) {
      val zone = TimeZone.getDefault()
      val stamp = SimpleDateFormat("yyyy:MM:dd HH:mm:ss", Locale.US)
        .apply { timeZone = zone }
        .format(Date(capturedAt))
      exif.setAttribute(ExifInterface.TAG_DATETIME_ORIGINAL, stamp)
      exif.setAttribute(ExifInterface.TAG_DATETIME, stamp)
      exif.setAttribute(ExifInterface.TAG_OFFSET_TIME_ORIGINAL, offset(zone.getOffset(capturedAt)))
    }
    location?.let { (lat, lon) -> exif.setLatLong(lat, lon) }
    exif.saveAttributes()
  }

  private fun insertIntoGallery(file: File, capturedAt: Long?): String {
    val resolver = context.contentResolver
    val name = "GoldenFrame_${capturedAt ?: System.currentTimeMillis()}"
    val values = ContentValues().apply {
      put(MediaStore.Images.Media.DISPLAY_NAME, "$name.jpg")
      put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
      capturedAt?.let { put(MediaStore.Images.Media.DATE_TAKEN, it) }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/Golden Frame")
        put(MediaStore.Images.Media.IS_PENDING, 1)
      } else {
        // Before Android 10 there is no RELATIVE_PATH: give the legacy provider the target path.
        @Suppress("DEPRECATION")
        val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "Golden Frame")
        dir.mkdirs()
        var target = File(dir, "$name.jpg")
        var suffix = 1
        while (target.exists()) target = File(dir, "${name}_${suffix++}.jpg")
        @Suppress("DEPRECATION")
        put(MediaStore.MediaColumns.DATA, target.absolutePath)
      }
    }
    val collection = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
    } else {
      MediaStore.Images.Media.EXTERNAL_CONTENT_URI
    }
    val item = resolver.insert(collection, values) ?: throw GallerySaveException()
    try {
      resolver.openOutputStream(item)?.use { out -> file.inputStream().use { it.copyTo(out) } }
        ?: throw GallerySaveException()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        val done = ContentValues().apply { put(MediaStore.Images.Media.IS_PENDING, 0) }
        resolver.update(item, done, null, null)
      }
    } catch (error: Exception) {
      // Never leave a pending or empty row behind in the user's gallery.
      runCatching { resolver.delete(item, null, null) }
      throw error
    }
    return item.toString()
  }

  private fun queryDateTaken(uri: Uri): Long? {
    if (uri.scheme != "content") return null
    return context.contentResolver
      .query(uri, arrayOf(MediaStore.Video.Media.DATE_TAKEN), null, null, null)
      ?.use { c -> if (c.moveToFirst() && !c.isNull(0)) c.getLong(0).takeIf { it > 0 } else null }
  }

  companion object {
    private val VIDEO_DATE_PATTERNS =
      listOf("yyyyMMdd'T'HHmmss.SSS'Z'", "yyyyMMdd'T'HHmmss'Z'", "yyyyMMdd'T'HHmmss")
    private val ISO_6709 = Regex("""([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)""")

    /** MediaMetadataRetriever dates look like 20240315T143022.000Z (UTC); 1904/1970 means unset. */
    fun parseVideoDate(raw: String?): Long? {
      if (raw.isNullOrBlank()) return null
      for (pattern in VIDEO_DATE_PATTERNS) {
        val format = SimpleDateFormat(pattern, Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }
        val parsed = runCatching { format.parse(raw) }.getOrNull() ?: continue
        return parsed.time.takeIf { it > 31_536_000_000L }
      }
      return null
    }

    /** ISO 6709 location such as +41.0082+028.9784/ . */
    fun parseIso6709(raw: String?): Pair<Double, Double>? {
      val match = raw?.let { ISO_6709.find(it) } ?: return null
      val lat = match.groupValues[1].toDoubleOrNull() ?: return null
      val lon = match.groupValues[2].toDoubleOrNull() ?: return null
      return if (lat == 0.0 && lon == 0.0) null else lat to lon
    }

    fun offset(millis: Int): String {
      val minutes = abs(millis) / 60_000
      val sign = if (millis < 0) "-" else "+"
      return String.format(Locale.US, "%s%02d:%02d", sign, minutes / 60, minutes % 60)
    }
  }
}

internal class GallerySaveException :
  expo.modules.kotlin.exception.CodedException("The frame could not be saved to the gallery")
