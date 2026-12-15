package expo.modules.lshlink

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInstaller
import android.os.Build
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** Phone self-update: downloads the release APK and hands it to Android's PackageInstaller (never silent). */
object ApkUpdater {
  private const val ACTION = "expo.modules.lshlink.INSTALL_RESULT"
  private const val MAX_BYTES = 300L * 1024 * 1024
  private val HOSTS = setOf("github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com")

  private var receiver: BroadcastReceiver? = null

  class UpdateException(message: String) : Exception(message)

  private fun checkHost(url: URL) {
    if (url.protocol != "https" || url.host !in HOSTS) throw UpdateException("Download host not allowed")
  }

  /** Downloads `link` to cacheDir/update.apk (following redirects); onProgress gets 0..100. */
  fun download(context: Context, link: String, onProgress: (Int) -> Unit): File {
    var url = URL(link)
    checkHost(url)
    val target = File(context.cacheDir, "update.apk")
    target.delete()
    var redirects = 0
    while (true) {
      checkHost(url)
      val conn = url.openConnection() as HttpURLConnection
      conn.instanceFollowRedirects = false
      conn.connectTimeout = 15_000
      conn.readTimeout = 30_000
      try {
        val code = conn.responseCode
        if (code in 301..308 && code != 304) {
          val next = conn.getHeaderField("Location") ?: throw UpdateException("Bad redirect")
          if (++redirects > 5) throw UpdateException("Too many redirects")
          url = URL(url, next)
          continue
        }
        if (code != 200) throw UpdateException("HTTP $code")
        val total = conn.contentLengthLong
        if (total > MAX_BYTES) throw UpdateException("File too large")
        var done = 0L
        var last = -1
        conn.inputStream.use { input ->
          target.outputStream().use { out ->
            val buf = ByteArray(64 * 1024)
            while (true) {
              val n = input.read(buf)
              if (n < 0) break
              done += n
              if (done > MAX_BYTES) throw UpdateException("File too large")
              out.write(buf, 0, n)
              if (total > 0) {
                val pct = (done * 100 / total).toInt()
                if (pct != last) { last = pct; onProgress(pct) }
              }
            }
          }
        }
        if (total > 0 && done != total) throw IOException("Incomplete download")
        if (done == 0L) throw IOException("Empty download")
        return target
      } catch (e: Exception) {
        target.delete()
        throw e
      } finally {
        conn.disconnect()
      }
    }
  }

  /** Writes the APK into a PackageInstaller session and commits it; Android then asks the player to confirm. */
  @Synchronized
  fun install(context: Context, apk: File) {
    registerReceiver(context)
    val installer = context.packageManager.packageInstaller
    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
    val id = installer.createSession(params)
    val session = installer.openSession(id)
    try {
      apk.inputStream().use { input ->
        session.openWrite("update.apk", 0, apk.length()).use { out ->
          input.copyTo(out)
          session.fsync(out)
        }
      }
      val intent = Intent(ACTION).setPackage(context.packageName)
      val flags = PendingIntent.FLAG_UPDATE_CURRENT or
        (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
      val pending = PendingIntent.getBroadcast(context, id, intent, flags)
      session.commit(pending.intentSender)
    } catch (e: Exception) {
      session.abandon()
      throw e
    } finally {
      session.close()
    }
  }

  private fun registerReceiver(context: Context) {
    if (receiver != null) return
    val app = context.applicationContext
    val r = object : BroadcastReceiver() {
      override fun onReceive(ctx: Context, intent: Intent) {
        val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
          @Suppress("DEPRECATION")
          val confirm = if (Build.VERSION.SDK_INT >= 33) {
            intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
          } else {
            intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
          }
          if (confirm != null) {
            confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            try { ctx.startActivity(confirm) } catch (_: Exception) { }
          }
        } else {
          // Success, failure or cancel: the session is over.
          synchronized(ApkUpdater) {
            try { app.unregisterReceiver(this) } catch (_: Exception) { }
            receiver = null
          }
          File(app.cacheDir, "update.apk").delete()
        }
      }
    }
    val filter = IntentFilter(ACTION)
    if (Build.VERSION.SDK_INT >= 33) {
      app.registerReceiver(r, filter, Context.RECEIVER_NOT_EXPORTED)
    } else {
      @Suppress("UnspecifiedRegisterReceiverFlag")
      app.registerReceiver(r, filter)
    }
    receiver = r
  }
}
