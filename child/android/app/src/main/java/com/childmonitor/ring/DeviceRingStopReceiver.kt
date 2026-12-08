package com.childmonitor.ring

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * Handles the "Stop alarm" action on the find-my-phone notification.
 */
class DeviceRingStopReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action != ACTION_STOP) {
            return
        }
        Log.i(TAG, "stop requested from notification")
        DeviceRingController.stop(context, DeviceRingStopReason.CHILD_STOPPED)
    }

    companion object {
        private const val TAG = "DeviceRingStop"
        const val ACTION_STOP = "com.childmonitor.ring.ACTION_STOP_RING"
    }
}
