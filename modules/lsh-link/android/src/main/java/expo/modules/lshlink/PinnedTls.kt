package expo.modules.lshlink

import java.io.InterruptedIOException
import java.security.MessageDigest
import java.security.cert.Certificate
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.util.Locale
import java.util.concurrent.TimeUnit
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLPeerUnverifiedException
import javax.net.ssl.SSLSession
import javax.net.ssl.TrustManager
import javax.net.ssl.X509TrustManager
import okhttp3.OkHttpClient

/**
 * TLS that trusts exactly one certificate: the service's self-signed one, named by the
 * SHA-256 of its DER as upper-case hex pairs joined by ':' (from the phone invite).
 * The certificate's SAN is only "localhost" while phones dial an IP or a Tailscale name,
 * so hostname verification is replaced by the same fingerprint check.
 */
object PinnedTls {
  const val PIN_MISMATCH = "PIN_MISMATCH"
  const val TIMEOUT = "TIMEOUT"
  const val UNREACHABLE = "UNREACHABLE"

  private val clients = HashMap<String, OkHttpClient>()

  class PinMismatchException(message: String) : CertificateException("$PIN_MISMATCH: $message")

  fun normalize(fingerprint: String): String = fingerprint.trim().uppercase(Locale.ROOT)

  fun fingerprintOf(certificate: Certificate): String =
    MessageDigest.getInstance("SHA-256").digest(certificate.encoded)
      .joinToString(":") { String.format(Locale.ROOT, "%02X", it.toInt() and 0xff) }

  /** One client per fingerprint (they share nothing but are cheap to keep). */
  @Synchronized
  fun client(fingerprint: String): OkHttpClient {
    val expected = normalize(fingerprint)
    return clients.getOrPut(expected) {
      val trustManager = PinnedTrustManager(expected)
      val sslContext = SSLContext.getInstance("TLS")
      sslContext.init(null, arrayOf<TrustManager>(trustManager), null)
      OkHttpClient.Builder()
        .sslSocketFactory(sslContext.socketFactory, trustManager)
        .hostnameVerifier(PinnedHostnameVerifier(expected))
        .connectTimeout(10, TimeUnit.SECONDS)
        .pingInterval(60, TimeUnit.SECONDS)
        .build()
    }
  }

  /** The LinkErrorCode for a failed call or socket. */
  fun errorCode(error: Throwable): String {
    var cause: Throwable? = error
    while (cause != null) {
      if (cause is PinMismatchException || cause is SSLPeerUnverifiedException) return PIN_MISMATCH
      if (cause.message?.contains(PIN_MISMATCH) == true) return PIN_MISMATCH
      cause = cause.cause
    }
    // (SocketTimeoutException and OkHttp's call timeout are both InterruptedIOExceptions)
    return if (error is InterruptedIOException) TIMEOUT else UNREACHABLE
  }

  private class PinnedTrustManager(private val expected: String) : X509TrustManager {
    override fun checkClientTrusted(chain: Array<X509Certificate>?, authType: String?) {
      throw CertificateException("client certificates are not trusted")
    }

    override fun checkServerTrusted(chain: Array<X509Certificate>?, authType: String?) {
      val leaf = chain?.firstOrNull() ?: throw PinMismatchException("no server certificate")
      val actual = fingerprintOf(leaf)
      if (actual != expected) throw PinMismatchException("server certificate is $actual")
    }

    override fun getAcceptedIssuers(): Array<X509Certificate> = arrayOf()
  }

  private class PinnedHostnameVerifier(private val expected: String) : HostnameVerifier {
    override fun verify(hostname: String?, session: SSLSession?): Boolean {
      val leaf = try {
        session?.peerCertificates?.firstOrNull()
      } catch (e: SSLPeerUnverifiedException) {
        null
      } ?: return false
      return fingerprintOf(leaf) == expected
    }
  }
}
