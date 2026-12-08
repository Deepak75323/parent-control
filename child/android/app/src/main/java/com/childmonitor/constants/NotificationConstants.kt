package com.childmonitor.constants

/**
 * Notification channel IDs used by the child app foreground services.
 */
object NotificationConstants {
    /** Legacy id — deleted at runtime; live silent FGS uses [SilentNotificationHelper.CHANNEL_ID]. */
    const val CHANNEL_MONITORING_SILENT = "monitoring_silent"
    const val CHANNEL_SETUP_ACCESS = "setup_access"
    const val CHANNEL_STREAM_REQUEST = "stream_request_v3"
    /** Parent-triggered “show time” / reminder notifications on the child shade. */
    const val CHANNEL_PARENT_TIME = "parent_time_v1"
    /** Find-my-phone ring — ongoing Stop action (invisible title/body). */
    const val CHANNEL_DEVICE_RING = "device_ring_v2"
}
