package com.childmonitor.ring

import android.content.Context
import android.util.Log
import com.childmonitor.constants.ApiPaths
import com.childmonitor.sync.DeviceHttpClient
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * Notifies the backend when the child silences (or auto-times-out) a find-my-phone ring
 * so the parent UI can clear its progress bar and show "Stopped by child".
 */
object DeviceRingReporter {

    private const val TAG = "DeviceRingReporter"
    private val io = Executors.newSingleThreadExecutor()

    fun reportStopped(context: Context, reason: DeviceRingStopReason) {
        if (reason == DeviceRingStopReason.PARENT_STOP) {
            return
        }
        val app = context.applicationContext
        val body = JSONObject().put("reason", reason.wireValue).toString()
        io.execute {
            try {
                val ok = DeviceHttpClient.postJson(app, ApiPaths.DEVICE_RING_STOPPED, body)
                if (ok) {
                    Log.i(TAG, "reported ring stopped reason=${reason.wireValue}")
                } else {
                    Log.w(TAG, "report ring stopped failed reason=${reason.wireValue}")
                }
            } catch (e: Exception) {
                Log.w(TAG, "report ring stopped error: ${e.message}")
            }
        }
    }
}
