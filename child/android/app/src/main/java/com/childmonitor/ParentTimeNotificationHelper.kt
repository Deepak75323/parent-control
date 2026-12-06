package com.childmonitor

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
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
     * @return outcome — fails with [ParentTimeNotificationPolicy.ERROR_PERMISSION_DENIED]
     * when the child has not granted notification permission / disabled notifications.
     */
    fun show(context: Context, parentMessage: String? = null): ParentTimeNotificationPolicy.Outcome {
        ensureChannel(context)
        val gate = ParentTimeNotificationPolicy.evaluate(
            hasPostNotificationsPermission = hasPostNotificationsPermission(context),
            notificationsEnabled = NotificationManagerCompat.from(context).areNotificationsEnabled(),
        )
        if (!gate.success) {
            Log.w(TAG, "cannot show time notification: ${gate.error}")
            return gate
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
            .setPriority(NotificationCompat.PRIORITY_HIGH)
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
            ParentTimeNotificationPolicy.Outcome(success = true)
        } catch (e: Exception) {
            Log.w(TAG, "post failed: ${e.message}")
            ParentTimeNotificationPolicy.Outcome(
                success = false,
                error = ParentTimeNotificationPolicy.ERROR_POST_FAILED,
            )
        }
    }

    private fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = context.getSystemService(NotificationManager::class.java) ?: return
        val channel = NotificationChannel(
            CHANNEL_ID,
            context.getString(R.string.parent_time_channel_name),
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = context.getString(R.string.parent_time_channel_desc)
            setShowBadge(true)
            enableVibration(true)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        nm.createNotificationChannel(channel)
    }

    private fun hasPostNotificationsPermission(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return true
        }
        return ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
    }
}
