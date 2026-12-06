package com.childmonitor

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.childmonitor.constants.NotificationConstants
import java.text.DateFormat
import java.util.Date
import java.util.Locale

/**
 * Shows a parent-triggered notification with the child device's local clock time.
 * Used by [com.childmonitor.sync.DeviceCommandProcessor] for SHOW_TIME_NOTIFICATION.
 */
object ParentTimeNotificationHelper {

    private const val TAG = "ParentTimeNotif"
    const val CHANNEL_ID = NotificationConstants.CHANNEL_PARENT_TIME
    const val NOTIFICATION_ID = 5102

    fun formatLocalTime(nowMs: Long = System.currentTimeMillis(), locale: Locale = Locale.getDefault()): String {
        return DateFormat.getTimeInstance(DateFormat.SHORT, locale).format(Date(nowMs))
    }

    fun formatLocalDateTime(nowMs: Long = System.currentTimeMillis(), locale: Locale = Locale.getDefault()): String {
        return DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT, locale)
            .format(Date(nowMs))
    }

    /**
     * @param parentMessage optional note from the parent payload (`message` / `text`)
     * @return true if the notification was posted (or permission missing was logged as soft fail)
     */
    fun show(context: Context, parentMessage: String? = null): Boolean {
        ensureChannel(context)
        if (!hasNotificationPermission(context)) {
            Log.w(TAG, "POST_NOTIFICATIONS not granted — cannot show time notification")
            // Still treat as success for command ack: parent request was delivered; shade blocked by OS.
            return true
        }

        val time = formatLocalTime()
        val dateTime = formatLocalDateTime()
        val title = context.getString(R.string.parent_time_notification_title)
        val note = parentMessage?.trim().orEmpty()
        val body = if (note.isNotEmpty()) {
            context.getString(R.string.parent_time_notification_body_with_note, time, note)
        } else {
            context.getString(R.string.parent_time_notification_body, time)
        }

        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification_app_icon)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(
                NotificationCompat.BigTextStyle()
                    .bigText("$body\n$dateTime"),
            )
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setCategory(Notification.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setShowWhen(true)
            .setWhen(System.currentTimeMillis())
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setDefaults(NotificationCompat.DEFAULT_ALL)

        return try {
            val nm = context.getSystemService(NotificationManager::class.java)
            nm.notify(NOTIFICATION_ID, builder.build())
            Log.i(TAG, "parent time notification posted time=$time")
            true
        } catch (e: Exception) {
            Log.w(TAG, "post failed: ${e.message}")
            false
        }
    }

    private fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = context.getSystemService(NotificationManager::class.java) ?: return
        val channel = NotificationChannel(
            CHANNEL_ID,
            context.getString(R.string.parent_time_channel_name),
            NotificationManager.IMPORTANCE_DEFAULT,
        ).apply {
            description = context.getString(R.string.parent_time_channel_desc)
            setShowBadge(true)
            enableVibration(true)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        nm.createNotificationChannel(channel)
    }

    private fun hasNotificationPermission(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true
        return NotificationManagerCompat.from(context).areNotificationsEnabled()
    }
}
