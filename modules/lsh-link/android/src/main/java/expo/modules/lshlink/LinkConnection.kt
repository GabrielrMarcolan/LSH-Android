package expo.modules.lshlink

import android.content.Context
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONException
import org.json.JSONObject

/** Close codes that end the connection and background mode (session revoked, game refused). */
private const val CLOSE_UNAUTHORIZED = 4401
private const val CLOSE_FORBIDDEN = 4403
private const val MAX_BACKOFF_S = 30L
/** HTTP 403 (this network is not allowed right now): wait longer, 30 -> 60 -> 120 -> 300 s. */
private val FORBIDDEN_BACKOFF_S = longArrayOf(30L, 60L, 120L, 300L)
/** HTTP 426 (the phone and the GM's PC have different API levels): the GM may update the PC
 *  later, so ask again every 10 minutes instead of giving up. */
private const val TOO_NEW_RETRY_S = 600L
/** The phone service API level (the same as API_LEVEL in src/api/client.ts). */
private const val API_LEVEL = "11"

/**
 * One WebSocket to the phone service. Sends {"type":"resume","after":<last id>} on every open,
 * remembers the last event id it saw (a {"type":"resync","id":N} frame moves it to N too),
 * reconnects with back-off 1, 2, 4 … 30 s, and stops as described in [Outcome]. Every callback
 * checks `ws === socket`, so a socket it replaced or closed itself can't report into the
 * current one.
 */
class LinkConnection(
  val context: Context,
  val key: String,
  val wsUrl: String,
  val fingerprint: String,
  val token: String,
  after: Long,
) {
  /** What a lost socket leads to. */
  private enum class Outcome {
    /** Reconnect after the back-off (network trouble, 1013 game offline, HTTP 403 network filter). */
    RETRY,
    /** Stop, and turn background mode off: 4401 / HTTP 401 (signed out), 4403 (game refused). */
    REVOKED,
    /** Stop retrying but keep background mode on: an app update or a new invite fixes these
     *  (HTTP 404, PIN_MISMATCH); HTTP 426 retries every 10 minutes. */
    HALTED,
  }

  @Volatile
  var lastId: Long = after
    private set

  private var socket: WebSocket? = null
  private var open = false
  private var stopped = false
  private var attempt = 0
  private var forbiddenCount = 0
  private var tooNew = false
  private var retry: ScheduledFuture<*>? = null

  fun sameTarget(wsUrl: String, fingerprint: String, token: String): Boolean =
    this.wsUrl == wsUrl && PinnedTls.normalize(this.fingerprint) == PinnedTls.normalize(fingerprint) &&
      this.token == token

  @Synchronized
  fun isOpen(): Boolean = open

  @Synchronized
  fun isStopped(): Boolean = stopped

  @Synchronized
  fun start() {
    if (stopped || socket != null) return
    retry = null
    val request = try {
      Request.Builder()
        .url(wsUrl)
        .header("Authorization", "Bearer $token")
        .header("X-LSH-API", API_LEVEL)
        .build()
    } catch (e: IllegalArgumentException) {
      // A malformed URL never gets better: report it and stop.
      stopped = true
      LinkHub.emit(key, "error", PinnedTls.UNREACHABLE, null)
      return
    }
    socket = PinnedTls.client(fingerprint).newWebSocket(request, Listener())
  }

  @Synchronized
  fun stop() {
    stopped = true
    retry?.cancel(false)
    retry = null
    socket?.close(1000, null)
    socket = null
    open = false
  }

  private fun scheduleRetry() {
    val delay = if (tooNew) {
      TOO_NEW_RETRY_S
    } else if (forbiddenCount > 0) {
      FORBIDDEN_BACKOFF_S[minOf(forbiddenCount - 1, FORBIDDEN_BACKOFF_S.size - 1)]
    } else {
      minOf(MAX_BACKOFF_S, 1L shl minOf(attempt, 5))
    }
    attempt++
    retry = LinkHub.scheduler.schedule(Runnable { start() }, delay, TimeUnit.SECONDS)
  }

  /**
   * The socket ended. `code` is the close code (emitted as `closed`), or null for a failure
   * (emitted as `error` with `data` = PIN_MISMATCH / TIMEOUT / UNREACHABLE / HTTP_<status>).
   */
  private fun lost(ws: WebSocket, code: Int?, data: String, outcome: Outcome) {
    synchronized(this) {
      if (ws !== socket) return
      socket = null
      open = false
      // (only a refused upgrade with 403 counts; any other loss goes back to the normal back-off)
      if (data == "HTTP_403" && code == null) forbiddenCount++ else forbiddenCount = 0
      tooNew = data == "HTTP_426" && code == null
      if (outcome == Outcome.RETRY) scheduleRetry() else stopped = true
    }
    if (code != null) LinkHub.emit(key, "closed", data, code) else LinkHub.emit(key, "error", data, null)
    if (outcome != Outcome.RETRY) LinkHub.stopped(this, revoked = outcome == Outcome.REVOKED)
  }

  private fun received(ws: WebSocket, text: String) {
    var notify: JSONObject? = null
    var changed = false
    synchronized(this) {
      if (ws !== socket) return
      try {
        val message = JSONObject(text)
        // Events carry their id; {"type":"resync","id":N} carries the service's latest id,
        // so the next resume starts there instead of asking for a resync again.
        if (message.has("id") && !message.isNull("id")) {
          val id = message.getLong("id")
          changed = id != lastId
          lastId = id
        }
        notify = message.optJSONObject("notify")
      } catch (e: JSONException) {
        // (not an event object: still passed to JS as is)
      }
    }
    if (changed) LinkHub.sawId(this)
    notify?.let { n ->
      if (!LinkHub.foreground) {
        LinkNotifications.message(context, n.optString("title", "LSH"), n.optString("body", ""),
          n.textOrNull("tag"), n.textOrNull("open"), key)
      }
    }
    LinkHub.emit(key, "event", text, null)
  }

  /** A string field, or null when it is missing or JSON null (optString would give "null"). */
  private fun JSONObject.textOrNull(name: String): String? = if (isNull(name)) null else optString(name)

  private inner class Listener : WebSocketListener() {
    override fun onOpen(webSocket: WebSocket, response: Response) {
      synchronized(this@LinkConnection) {
        if (webSocket !== socket) return
        open = true
        attempt = 0
        forbiddenCount = 0
        tooNew = false
        webSocket.send(JSONObject().put("type", "resume").put("after", lastId).toString())
      }
      LinkHub.emit(key, "open", "", null)
    }

    override fun onMessage(webSocket: WebSocket, text: String) = received(webSocket, text)

    override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
      webSocket.close(1000, null)
      closed(webSocket, code, reason)
    }

    override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = closed(webSocket, code, reason)

    private fun closed(webSocket: WebSocket, code: Int, reason: String) {
      val revoked = code == CLOSE_UNAUTHORIZED || code == CLOSE_FORBIDDEN
      lost(webSocket, code, reason, if (revoked) Outcome.REVOKED else Outcome.RETRY)
    }

    override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
      when (val status = response?.code) {
        null -> {
          val error = PinnedTls.errorCode(t)
          lost(webSocket, null, error,
            if (error == PinnedTls.PIN_MISMATCH) Outcome.HALTED else Outcome.RETRY)
        }
        // A bad / expired token is refused at the upgrade: the same as the in-socket 4401.
        401 -> lost(webSocket, CLOSE_UNAUTHORIZED, "HTTP_401", Outcome.REVOKED)
        // App too old / service too old, or no such route: retrying can't fix these.
        404 -> lost(webSocket, null, "HTTP_$status", Outcome.HALTED)
        // (426: the GM's PC may be updated later; a slow retry brings the phone back by itself)
        426 -> lost(webSocket, null, "HTTP_426", Outcome.RETRY)
        // (403 forbidden_network: this network isn't allowed right now; it may be later)
        else -> lost(webSocket, null, "HTTP_$status", Outcome.RETRY)
      }
    }
  }
}

/**
 * Process-wide state shared by the Expo module (JS calls), LinkService and BootReceiver:
 * the connections by key, the app's foreground flag and the JS event sink.
 */
object LinkHub {
  @Volatile
  var foreground = false

  val scheduler: ScheduledExecutorService = Executors.newSingleThreadScheduledExecutor { runnable ->
    Thread(runnable, "lsh-link").apply { isDaemon = true }
  }

  @Volatile
  private var listener: ((Map<String, Any?>) -> Unit)? = null
  private val connections = HashMap<String, LinkConnection>()
  private var latest: LinkConnection? = null

  @Synchronized
  fun setListener(sink: (Map<String, Any?>) -> Unit) {
    listener = sink
  }

  /** Clears the sink only if it is still `sink` (a reloaded module may have replaced it). */
  @Synchronized
  fun clearListener(sink: (Map<String, Any?>) -> Unit) {
    if (listener === sink) listener = null
  }

  fun emit(key: String, kind: String, data: String, code: Int?) {
    val sink = listener ?: return  // (no lock: connections emit while holding their own)
    val body = mutableMapOf<String, Any?>("key" to key, "kind" to kind, "data" to data)
    if (code != null) body["code"] = code
    sink(body)
  }

  /** The connection connect() made last: what setBackgroundEnabled(true) keeps alive. */
  @Synchronized
  fun latest(): LinkConnection? = latest

  /**
   * Opens `key`'s socket, or keeps the live one for the same target with its cursor (no rewind:
   * the service answers a new reader with a resync, so reconnecting from an older id would only
   * lose the events sent meanwhile). `after` is the cursor of a new connection only.
   */
  @Synchronized
  fun connect(context: Context, key: String, wsUrl: String, fingerprint: String, token: String, after: Long) {
    val existing = connections[key]
    if (existing != null && !existing.isStopped() && existing.sameTarget(wsUrl, fingerprint, token)) {
      latest = existing
      if (existing.isOpen()) emit(key, "open", "", null)
      return
    }
    existing?.stop()
    val connection = LinkConnection(context.applicationContext, key, wsUrl, fingerprint, token, after)
    connections[key] = connection
    latest = connection
    connection.start()
  }

  /** LinkService's start: makes sure the stored connection runs, without rewinding it. */
  @Synchronized
  fun ensure(context: Context, key: String, wsUrl: String, fingerprint: String, token: String, after: Long) {
    val existing = connections[key]
    if (existing != null && !existing.isStopped() && existing.sameTarget(wsUrl, fingerprint, token)) return
    connect(context, key, wsUrl, fingerprint, token, after)
  }

  /** Closes `key`'s socket; if it is the background game, the service stops too (it would
   *  otherwise keep saying "Connected" with nothing connected). */
  fun disconnect(context: Context, key: String) {
    synchronized(this) {
      val connection = connections.remove(key)
      if (connection != null) {
        if (latest === connection) latest = null
        connection.stop()
      }
    }
    if (LinkPrefs.isBackgroundKey(context, key)) LinkService.stop(context)
  }

  /**
   * A connection stopped for good: drop it. If it was the background one, stop the service;
   * `revoked` (4401 / 4403) also turns background mode off, otherwise `enabled` stays so the
   * service comes back after an app update / new invite (the app re-enables it) or a reboot.
   */
  fun stopped(connection: LinkConnection, revoked: Boolean) {
    synchronized(this) {
      if (connections[connection.key] === connection) connections.remove(connection.key)
      if (latest === connection) latest = null
    }
    val context = connection.context
    if (LinkPrefs.isBackground(context, connection)) {
      if (revoked) LinkPrefs.disable(context)
      LinkService.stop(context)
    }
  }

  /** Persists the last id of the background connection, so a reboot resumes where it was. */
  fun sawId(connection: LinkConnection) {
    val context = connection.context
    if (LinkPrefs.isBackground(context, connection)) LinkPrefs.setLastId(context, connection.lastId)
  }
}
