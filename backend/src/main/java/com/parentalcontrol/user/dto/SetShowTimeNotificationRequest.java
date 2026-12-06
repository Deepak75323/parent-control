package com.parentalcontrol.user.dto;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

@Data
public class SetShowTimeNotificationRequest {
  @NotNull private Boolean enabled;
}
