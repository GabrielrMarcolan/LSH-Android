package expo.modules.lshlink

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** After a reboot, restarts the background connection if the player left it on. */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
    if (LinkPrefs.get(context).getBoolean(LinkPrefs.ENABLED, false)) LinkService.start(context)
  }
}
