package expo.modules.lshlink

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import java.util.concurrent.atomic.AtomicInteger

private const val TAG = "LshLink"

/**
 * Foreground service (type remoteMessaging) that keeps the process, and with it the background
 * LinkConnection, alive while the app is closed. Its quiet notification is the one Android
 * requires. It rebuilds the connection from LinkPrefs, so it also works after a reboot.
 */
class LinkService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val prefs = LinkPrefs.get(this)
    // startForeground first: a service started with startForegroundService must call it even
    // when it is about to stop, or Android kills the app.
    val notification = LinkNotifications.persistent(this, prefs.getString(LinkPrefs.GAME_NAME, "") ?: "")
    try {
      if (Build.VERSION.SDK_INT >= 34) {
        startForeground(LinkNotifications.PERSISTENT_ID, notification,
          ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING)
      } else {
        startForeground(LinkNotifications.PERSISTENT_ID, notification)
      }
    } catch (e: Exception) {
      Log.w(TAG, "could not start the background connection", e)
      stopSelf()
      return START_NOT_STICKY
    }
    if (!prefs.getBoolean(LinkPrefs.ENABLED, false)) {
      stopSelf()
      return START_NOT_STICKY
    }
    val key = prefs.getString(LinkPrefs.KEY, null)
    val wsUrl = prefs.getString(LinkPrefs.WS_URL, null)
    val fingerprint = prefs.getString(LinkPrefs.FINGERPRINT, null)
    val token = prefs.getString(LinkPrefs.TOKEN, null)
    if (key.isNullOrEmpty() || wsUrl.isNullOrEmpty() || fingerprint.isNullOrEmpty() || token.isNullOrEmpty()) {
      // No stored login: nothing to keep connected (don't claim "Connected").
      LinkPrefs.setEnabled(this, false)
      stopSelf()
      return START_NOT_STICKY
    }
    LinkHub.ensure(this, key, wsUrl, fingerprint, token, prefs.getLong(LinkPrefs.LAST_ID, 0L))
    return START_STICKY
  }

  companion object {
    fun start(context: Context) {
      try {
        ContextCompat.startForegroundService(context, Intent(context, LinkService::class.java))
      } catch (e: Exception) {
        // (Android 12+ refuses to start it from the background in some states)
        Log.w(TAG, "could not start LinkService", e)
      }
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, LinkService::class.java))
    }
  }
}

/**
 * App-private SharedPreferences "lsh_link": what LinkService needs to rebuild the background
 * connection (stage 1 stores the token in plain app-private storage).
 */
object LinkPrefs {
  const val NAME = "lsh_link"
  const val KEY = "key"
  const val WS_URL = "wsUrl"
  const val FINGERPRINT = "fingerprint"
  const val TOKEN = "token"
  const val GAME_NAME = "gameName"
  const val ENABLED = "enabled"
  const val LAST_ID = "lastId"

  fun get(context: Context): SharedPreferences =
    context.applicationContext.getSharedPreferences(NAME, Context.MODE_PRIVATE)

  /**
   * Turns the background connection on for `connection` (or, without one, the stored one).
   * false, and nothing enabled, when there is no complete login to keep connected.
   */
  fun enable(context: Context, connection: LinkConnection?, gameName: String): Boolean {
    val prefs = get(context)
    val editor = prefs.edit()
    if (connection != null) {
      editor.putString(KEY, connection.key)
        .putString(WS_URL, connection.wsUrl)
        .putString(FINGERPRINT, connection.fingerprint)
        .putString(TOKEN, connection.token)
        .putLong(LAST_ID, connection.lastId)
    } else if (!hasLogin(prefs)) {
      return false
    }
    editor.putString(GAME_NAME, gameName).putBoolean(ENABLED, true).apply()
    return true
  }

  private fun hasLogin(prefs: SharedPreferences): Boolean =
    listOf(KEY, WS_URL, FINGERPRINT, TOKEN).all { !prefs.getString(it, null).isNullOrEmpty() }

  fun setEnabled(context: Context, enabled: Boolean) {
    get(context).edit().putBoolean(ENABLED, enabled).apply()
  }

  /** Background off: also forget the stored login, so a later enable(null) can never re-arm an old account's token. */
  fun disable(context: Context) {
    get(context).edit()
      .putBoolean(ENABLED, false)
      .remove(TOKEN).remove(WS_URL).remove(FINGERPRINT).remove(KEY)
      .apply()
  }

  fun setLastId(context: Context, lastId: Long) {
    get(context).edit().putLong(LAST_ID, lastId).apply()
  }

  /** Is `key` the game the background service keeps connected? */
  fun isBackgroundKey(context: Context, key: String): Boolean {
    val prefs = get(context)
    return prefs.getBoolean(ENABLED, false) && prefs.getString(KEY, null) == key
  }

  /** Is `connection` the one the background service keeps alive? */
  fun isBackground(context: Context, connection: LinkConnection): Boolean {
    val prefs = get(context)
    return prefs.getBoolean(ENABLED, false) &&
      prefs.getString(KEY, null) == connection.key &&
      prefs.getString(WS_URL, null) == connection.wsUrl
  }
}

/** Channels "lsh_link" (the quiet persistent one) and "lsh_messages" (events with `notify`). */
object LinkNotifications {
  const val CHANNEL_LINK = "lsh_link"
  const val CHANNEL_MESSAGES = "lsh_messages"
  const val PERSISTENT_ID = 1
  private val nextMessageId = AtomicInteger(1000)

  private fun ensureChannels(context: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL_LINK, "Background connection", NotificationManager.IMPORTANCE_LOW))
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL_MESSAGES, "Messages", NotificationManager.IMPORTANCE_DEFAULT))
  }

  /** Tapping a notification opens the app's launch activity. */
  private fun openApp(context: Context): PendingIntent? {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
    return PendingIntent.getActivity(context, 0, launch,
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  fun persistent(context: Context, gameName: String): Notification {
    ensureChannels(context)
    return NotificationCompat.Builder(context, CHANNEL_LINK)
      .setSmallIcon(android.R.drawable.stat_notify_sync_noanim)
      .setContentTitle("LSH")
      .setContentText("Connected to $gameName")
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setOngoing(true)
      .setShowWhen(false)
      .setContentIntent(openApp(context))
      .build()
  }

  /**
   * Tapping opens `open` inside the app (an lsh:// link: expo-router maps lsh://chat/12 to
   * /chat/12); anything else opens the launch activity. `requestCode` keeps one PendingIntent
   * per tag, so the intents of different chats don't overwrite each other.
   */
  private fun openLink(context: Context, open: String?, requestCode: Int): PendingIntent? {
    if (open == null || !open.startsWith("lsh://")) return openApp(context)
    val view = Intent(Intent.ACTION_VIEW, Uri.parse(open))
      .setPackage(context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or
        Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(context, requestCode, view,
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  /** `open` plus `game=<game>` in its query, so the app opens it under that game's session. */
  private fun withGame(open: String, game: String): String =
    Uri.parse(open).buildUpon().appendQueryParameter("game", game).build().toString()

  /**
   * An event's `notify`. With a `tag` (chat:<cid>, chat, note:<id>) the notification is
   * (tag, tag.hashCode()), so a new one for the same tag replaces the last: one per
   * conversation. Without one (the stage-1 test notice) each gets its own id. `game` is the
   * connection's key (the game id), added to an lsh:// `open` as `?game=<game>`.
   */
  fun message(context: Context, title: String, body: String, tag: String?, open: String?, game: String) {
    ensureChannels(context)
    val manager = NotificationManagerCompat.from(context)
    if (!manager.areNotificationsEnabled()) return
    val tagged = tag?.takeIf { it.isNotEmpty() }
    val id = tagged?.hashCode() ?: nextMessageId.getAndIncrement()
    val link = open?.takeIf { it.startsWith("lsh://") && game.isNotEmpty() }?.let { withGame(it, game) } ?: open
    val notification = NotificationCompat.Builder(context, CHANNEL_MESSAGES)
      .setSmallIcon(android.R.drawable.stat_notify_chat)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
      .setAutoCancel(true)
      .setContentIntent(if (tagged != null) openLink(context, link, id) else openApp(context))
      .build()
    try {
      manager.notify(tagged, id, notification)
    } catch (e: SecurityException) {
      // (POST_NOTIFICATIONS not granted)
      Log.w(TAG, "notification not allowed", e)
    }
  }

  /** Removes the notification of `tag` (the app opened that conversation). */
  fun cancel(context: Context, tag: String) {
    if (tag.isEmpty()) return
    NotificationManagerCompat.from(context).cancel(tag, tag.hashCode())
  }
}
