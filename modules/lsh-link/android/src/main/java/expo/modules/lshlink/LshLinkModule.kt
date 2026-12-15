package expo.modules.lshlink

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.PowerManager
import android.provider.Settings
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.IOException
import java.util.concurrent.TimeUnit
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response

/** JS API of lsh-link; typed in src/native/link.ts. */
class LshLinkModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is gone" }.applicationContext

  private val sink: (Map<String, Any?>) -> Unit = { body -> sendEvent("onLink", body) }
  private val updateSink: (Map<String, Any?>) -> Unit = { body -> sendEvent("updateResult", body) }

  override fun definition() = ModuleDefinition {
    Name("LshLink")

    Events("onLink", "updateProgress", "updateResult")

    OnCreate {
      LinkHub.setListener(sink)
      ApkUpdater.setResultListener(updateSink)
    }

    OnDestroy {
      LinkHub.clearListener(sink)
      ApkUpdater.clearResultListener(updateSink)
    }

    AsyncFunction("request") { url: String, fingerprint: String, method: String,
                               headers: Map<String, String>, body: String?, timeoutMs: Double,
                               promise: Promise ->
      request(url, fingerprint, method, headers, body, timeoutMs.toLong(), promise)
    }

    Function("connect") { key: String, wsUrl: String, fingerprint: String, token: String, after: Double ->
      LinkHub.connect(context, key, wsUrl, fingerprint, token, after.toLong())
    }

    Function("disconnect") { key: String ->
      LinkHub.disconnect(context, key)
    }

    Function("setForeground") { foreground: Boolean ->
      LinkHub.foreground = foreground
    }

    Function("setBackgroundEnabled") { enabled: Boolean, gameName: String ->
      val context = context
      if (enabled) {
        // (no connection and no stored login: nothing to keep alive, so no service)
        if (LinkPrefs.enable(context, LinkHub.latest(), gameName)) LinkService.start(context)
      } else {
        LinkPrefs.disable(context)
        LinkService.stop(context)
      }
    }

    Function("cancelNotification") { tag: String ->
      LinkNotifications.cancel(context, tag)
    }

    // The native crash text written by plugins/withCrashFile.js (null when there is none).
    Function("readCrash") {
      val file = java.io.File(context.filesDir, "lsh-crash.txt")
      if (file.isFile) file.readText().takeIf { it.isNotBlank() } else null
    }

    Function("clearCrash") {
      java.io.File(context.filesDir, "lsh-crash.txt").delete()
      Unit
    }

    // Puts `text` on the clipboard (the crash screen's COPY).
    Function("copyText") { text: String ->
      val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
      clipboard.setPrimaryClip(android.content.ClipData.newPlainText("LSH", text))
    }

    Function("canInstallPackages") {
      context.packageManager.canRequestPackageInstalls()
    }

    // Opens "install unknown apps" for LSH.
    Function("openInstallSettings") {
      val context = context
      val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }

    // Downloads the release APK and opens Android's install confirmation; resolves "started".
    AsyncFunction("installApk") { url: String, promise: Promise ->
      val context = context
      Thread {
        try {
          val file = ApkUpdater.download(context, url) { pct ->
            sendEvent("updateProgress", mapOf("percent" to pct))
          }
          ApkUpdater.install(context, file)
          promise.resolve("started")
        } catch (e: Exception) {
          promise.reject(CodedException("UPDATE_FAILED", e.message ?: "update failed", e))
        }
      }.start()
    }

    // Shows the install confirmation that was held back while the app was in the background.
    Function("resumePendingInstall") {
      ApkUpdater.resumePendingInstall(context)
    }

    Function("isIgnoringBatteryOptimizations") {
      val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
      power.isIgnoringBatteryOptimizations(context.packageName)
    }

    AsyncFunction("requestIgnoreBatteryOptimizations") {
      val context = context
      val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
        Uri.parse("package:${context.packageName}"))
      val activity = appContext.currentActivity
      if (activity != null) {
        activity.startActivity(intent)
      } else {
        context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
    }
  }

  private fun request(url: String, fingerprint: String, method: String, headers: Map<String, String>,
                      body: String?, timeoutMs: Long, promise: Promise) {
    val call = try {
      val client = PinnedTls.client(fingerprint).newBuilder()
        .callTimeout(timeoutMs, TimeUnit.MILLISECONDS)
        .connectTimeout(minOf(timeoutMs, 10_000L), TimeUnit.MILLISECONDS)
        .readTimeout(timeoutMs, TimeUnit.MILLISECONDS)
        .writeTimeout(timeoutMs, TimeUnit.MILLISECONDS)
        .build()
      val contentType = headers.entries.firstOrNull { it.key.equals("Content-Type", ignoreCase = true) }
        ?.value?.toMediaTypeOrNull() ?: "application/json; charset=utf-8".toMediaType()
      val requestBody = if (method == "POST" || method == "PUT") (body ?: "").toRequestBody(contentType) else null
      val builder = Request.Builder().url(url).method(method, requestBody)
      headers.forEach { (name, value) -> builder.header(name, value) }
      client.newCall(builder.build())
    } catch (e: IllegalArgumentException) {
      // (malformed URL, header or method)
      promise.reject(CodedException(PinnedTls.UNREACHABLE, e.message ?: "bad request", e))
      return
    }
    call.enqueue(object : Callback {
      override fun onFailure(call: Call, e: IOException) {
        val code = PinnedTls.errorCode(e)
        promise.reject(CodedException(code, e.message ?: code, e))
      }

      override fun onResponse(call: Call, response: Response) {
        response.use {
          try {
            val text = it.body?.string() ?: ""
            promise.resolve(mapOf("status" to it.code, "body" to text))
          } catch (e: IOException) {
            val code = PinnedTls.errorCode(e)
            promise.reject(CodedException(code, e.message ?: code, e))
          }
        }
      }
    })
  }
}
