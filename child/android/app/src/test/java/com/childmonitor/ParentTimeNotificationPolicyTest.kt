package com.childmonitor

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ParentTimeNotificationPolicyTest {

    @Test
    fun allowsWhenPermissionAndNotificationsEnabled() {
        val outcome = ParentTimeNotificationPolicy.evaluate(
            hasPostNotificationsPermission = true,
            notificationsEnabled = true,
        )
        assertTrue(outcome.success)
        assertNull(outcome.error)
    }

    @Test
    fun deniesWhenRuntimePermissionMissing() {
        val outcome = ParentTimeNotificationPolicy.evaluate(
            hasPostNotificationsPermission = false,
            notificationsEnabled = true,
        )
        assertFalse(outcome.success)
        assertEquals(
            ParentTimeNotificationPolicy.ERROR_PERMISSION_DENIED,
            outcome.error,
        )
    }

    @Test
    fun deniesWhenNotificationsDisabledInSystemSettings() {
        val outcome = ParentTimeNotificationPolicy.evaluate(
            hasPostNotificationsPermission = true,
            notificationsEnabled = false,
        )
        assertFalse(outcome.success)
        assertEquals(
            ParentTimeNotificationPolicy.ERROR_PERMISSION_DENIED,
            outcome.error,
        )
    }
}
