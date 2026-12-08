package com.childmonitor.ring

/** Why a find-my-phone alarm ended. Parent-initiated STOP_RING is not reported upstream. */
enum class DeviceRingStopReason(val wireValue: String) {
    CHILD_STOPPED("CHILD_STOPPED"),
    AUTO_TIMEOUT("AUTO_TIMEOUT"),
    PARENT_STOP("PARENT_STOP"),
}
