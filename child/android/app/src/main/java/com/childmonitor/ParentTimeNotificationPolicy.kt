package com.childmonitor

/**
 * Pure policy for parent-triggered time notifications (testable without Android framework).
 */
object ParentTimeNotificationPolicy {

    const val ERROR_PERMISSION_DENIED = "NOTIFICATION_PERMISSION_DENIED"
    const val ERROR_POST_FAILED = "NOTIFICATION_POST_FAILED"

    data class Outcome(
        val success: Boolean,
        val error: String? = null,
    )

    fun evaluate(
        hasPostNotificationsPermission: Boolean,
        notificationsEnabled: Boolean,
    ): Outcome {
        if (!hasPostNotificationsPermission || !notificationsEnabled) {
            return Outcome(success = false, error = ERROR_PERMISSION_DENIED)
        }
        return Outcome(success = true)
    }
}
