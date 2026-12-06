package com.parentalcontrol.device.domain;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import org.junit.jupiter.api.Test;

class DeviceCommandTypeTest {

  @Test
  void showTimeNotificationIsADistinctWireValue() {
    assertEquals("SHOW_TIME_NOTIFICATION", DeviceCommandType.SHOW_TIME_NOTIFICATION.name());
  }

  @Test
  void showTimeNotificationIsNotRemoteControlOrSensitiveByName() {
    // Guardrail: parents should be able to send this without step-up PIN / accessibility.
    assertFalse(
        DeviceCommandType.SHOW_TIME_NOTIFICATION.name().startsWith("TAP")
            || DeviceCommandType.SHOW_TIME_NOTIFICATION.name().contains("KIOSK")
            || DeviceCommandType.SHOW_TIME_NOTIFICATION.name().contains("REVOKE"));
  }
}
