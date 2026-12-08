package com.parentalcontrol.device.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class DeviceRingStoppedRequest {

  /**
   * Why the child alarm stopped: {@code CHILD_STOPPED} (notification) or {@code AUTO_TIMEOUT}
   * (30s timer). Parent-initiated stop is not reported here.
   */
  @NotBlank private String reason;
}
