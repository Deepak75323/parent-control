package com.parentalcontrol.user.controller;

import com.parentalcontrol.common.api.ApiResponse;
import com.parentalcontrol.common.constant.ApiConstants;
import com.parentalcontrol.user.dto.DeviceRingStatusResponse;
import com.parentalcontrol.user.dto.SetDeviceRingRequest;
import com.parentalcontrol.user.service.DeviceRingSettingsService;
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
@RequestMapping(ApiConstants.PARENT_DEVICE_RING)
@RequiredArgsConstructor
@Tag(name = "Device ring", description = "Parent toggle for find-my-phone ring on child devices")
@SecurityRequirement(name = "bearerAuth")
public class DeviceRingSettingsController {

  private final DeviceRingSettingsService deviceRingSettingsService;

  @GetMapping("/status")
  @Operation(summary = "Whether Ring device is enabled for this parent")
  public ApiResponse<DeviceRingStatusResponse> status() {
    return ApiResponse.ok(deviceRingSettingsService.getStatus());
  }

  @PostMapping
  @Operation(summary = "Enable or disable Ring device")
  public ApiResponse<DeviceRingStatusResponse> setEnabled(
      @Valid @RequestBody SetDeviceRingRequest request) {
    return ApiResponse.ok(deviceRingSettingsService.setEnabled(request.getEnabled()));
  }
}
