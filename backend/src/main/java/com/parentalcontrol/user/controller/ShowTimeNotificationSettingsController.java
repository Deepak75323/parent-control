package com.parentalcontrol.user.controller;

import com.parentalcontrol.common.api.ApiResponse;
import com.parentalcontrol.common.constant.ApiConstants;
import com.parentalcontrol.user.dto.SetShowTimeNotificationRequest;
import com.parentalcontrol.user.dto.ShowTimeNotificationStatusResponse;
import com.parentalcontrol.user.service.ShowTimeNotificationSettingsService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping(ApiConstants.PARENT_SHOW_TIME_NOTIFICATION)
@RequiredArgsConstructor
@Tag(
    name = "Show time notification",
    description = "Parent toggle for sending current-time notifications to child devices")
@SecurityRequirement(name = "bearerAuth")
public class ShowTimeNotificationSettingsController {

  private final ShowTimeNotificationSettingsService showTimeNotificationSettingsService;

  @GetMapping("/status")
  @Operation(summary = "Whether Show time on child is enabled for this parent")
  public ApiResponse<ShowTimeNotificationStatusResponse> status() {
    return ApiResponse.ok(showTimeNotificationSettingsService.getStatus());
  }

  @PostMapping
  @Operation(summary = "Enable or disable Show time on child")
  public ApiResponse<ShowTimeNotificationStatusResponse> setEnabled(
      @Valid @RequestBody SetShowTimeNotificationRequest request) {
    return ApiResponse.ok(showTimeNotificationSettingsService.setEnabled(request.getEnabled()));
  }
}
