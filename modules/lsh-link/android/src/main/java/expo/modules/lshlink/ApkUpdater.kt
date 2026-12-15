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

  // The install result (the module sets it, like LinkHub's listener): {status, message}.
  @Volatile private var resultSink: ((Map<String, Any?>) -> Unit)? = null
  fun setResultListener(sink: (Map<String, Any?>) -> Unit) { resultSink = sink }
  fun clearResultListener(sink: (Map<String, Any?>) -> Unit) { if (resultSink === sink) resultSink = null }

  // The confirmation screen Android asked for while LSH was in the background (Android 10+ blocks starting
  // an activity from there): shown when the app comes back (resumePendingInstall).
  @Volatile private var pendingConfirm: Intent? = null
  // session id -> its own APK file (the receiver deletes only that one)
  private val files = HashMap<Int, File>()

  /** Starts the confirmation screen that was held back; true when there was one. */
  fun resumePendingInstall(context: Context): Boolean {
    val confirm = pendingConfirm ?: return false
    pendingConfirm = null
    return try {
      confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(confirm)
      true
    } catch (_: Exception) { false }
  }

  private fun statusName(status: Int): String = when (status) {
    PackageInstaller.STATUS_SUCCESS -> "SUCCESS"
    PackageInstaller.STATUS_FAILURE_ABORTED -> "ABORTED"
    PackageInstaller.STATUS_FAILURE_CONFLICT -> "CONFLICT"
    PackageInstaller.STATUS_FAILURE_INCOMPATIBLE -> "INCOMPATIBLE"
    PackageInstaller.STATUS_FAILURE_INVALID -> "INVALID"
    PackageInstaller.STATUS_FAILURE_STORAGE -> "STORAGE"
    PackageInstaller.STATUS_FAILURE_BLOCKED -> "BLOCKED"
    else -> "FAILURE"
  }

  class UpdateException(message: String) : Exception(message)

  private fun checkHost(url: URL) {
    if (url.protocol != "https" || url.host !in HOSTS) throw UpdateException("Download host not allowed")
  }

  /** Downloads `link` to cacheDir/update.apk (following redirects); onProgress gets 0..100. */
  fun download(context: Context, link: String, onProgress: (Int) -> Unit): File {
    var url = URL(link)
    checkHost(url)
    // a leftover from an earlier run, then a file name of its own for this download
    context.cacheDir.listFiles { f -> f.name == "update.apk" || (f.name.startsWith("update-") && f.name.endsWith(".apk")) }
      ?.forEach { f -> if (!files.containsValue(f)) f.delete() }
    val target = File(context.cacheDir, "update-${System.nanoTime()}.apk")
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
    synchronized(this) { files[id] = apk }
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
      synchronized(this) { files.remove(id) }
      apk.delete()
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
        try {
          val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
          if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            @Suppress("DEPRECATION")
            val confirm = if (Build.VERSION.SDK_INT >= 34) {
              intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
            } else {
              intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
            }
            if (confirm != null) {
              confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
              if (LinkHub.foreground) {
                pendingConfirm = null
                ctx.startActivity(confirm)
              } else {
                pendingConfirm = confirm // blocked from the background: shown when the app is back
              }
            }
          } else {
            // Success, failure or cancel: the session is over.
            pendingConfirm = null
            val sessionId = intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1)
            synchronized(ApkUpdater) {
              files.remove(sessionId)?.delete()
              if (files.isEmpty()) {
                try { app.unregisterReceiver(this) } catch (_: Exception) { }
                receiver = null
              }
            }
            resultSink?.invoke(mapOf("status" to statusName(status),
              "message" to (intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "")))
          }
        } catch (_: Exception) { }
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
