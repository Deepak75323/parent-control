package com.parentalcontrol.user.dto;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

@Data
public class SetDeviceRingRequest {
  @NotNull private Boolean enabled;
}
