package com.childmonitor.ring

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.childmonitor.R
import com.childmonitor.constants.NotificationConstants

/**
 * Ongoing notification while find-my-phone ring is playing, with a Stop alarm action.
 * Silent channel — the MediaPlayer alarm is already loud.
 */
object DeviceRingNotificationHelper {

    private const val TAG = "DeviceRingNotif"
    const val CHANNEL_ID = NotificationConstants.CHANNEL_DEVICE_RING
    const val NOTIFICATION_ID = 5103

    fun show(context: Context) {
        val app = context.applicationContext
        ensureChannel(app)
        if (!canPost(app)) {
            Log.w(TAG, "notifications disabled — ring continues without Stop notification")
            return
        }

        val stopPending = stopPendingIntent(app)
        // Invisible title/body (ZWSP) — same approach as the silent monitoring notification.
        val title = app.getString(R.string.device_ring_notification_title)
        val text = app.getString(R.string.device_ring_notification_text)
        val stopLabel = app.getString(R.string.device_ring_notification_stop)

        val builder =
            NotificationCompat.Builder(app, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_notification_app_icon)
                .setContentTitle(title)
                .setContentText(text)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setCategory(Notification.CATEGORY_SERVICE)
                .setOngoing(true)
                .setAutoCancel(false)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setShowWhen(false)
                .setVisibility(NotificationCompat.VISIBILITY_SECRET)
                .setContentIntent(stopPending)
                .addAction(0, stopLabel, stopPending)
                .setDeleteIntent(stopPending)

        try {
            val nm = app.getSystemService(NotificationManager::class.java)
            nm.notify(NOTIFICATION_ID, builder.build())
            Log.i(TAG, "ring notification posted")
        } catch (e: Exception) {
            Log.w(TAG, "post failed: ${e.message}")
        }
    }

    fun cancel(context: Context) {
        try {
            val nm = context.applicationContext.getSystemService(NotificationManager::class.java)
            nm.cancel(NOTIFICATION_ID)
        } catch (_: Exception) {
        }
    }

    private fun stopPendingIntent(context: Context): PendingIntent {
        val intent =
            Intent(context, DeviceRingStopReceiver::class.java).apply {
                action = DeviceRingStopReceiver.ACTION_STOP
            }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0
        return PendingIntent.getBroadcast(context, NOTIFICATION_ID, intent, flags)
    }

    private fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return
        }
        val nm = context.getSystemService(NotificationManager::class.java) ?: return
        val channel =
            NotificationChannel(
                CHANNEL_ID,
                context.getString(R.string.device_ring_channel_name),
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = context.getString(R.string.device_ring_channel_desc)
                setShowBadge(false)
                enableVibration(false)
                setSound(null, null)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
        nm.createNotificationChannel(channel)
    }

    private fun canPost(context: Context): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted =
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
                    PackageManager.PERMISSION_GRANTED
            if (!granted) {
                return false
            }
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled()
    }
}
