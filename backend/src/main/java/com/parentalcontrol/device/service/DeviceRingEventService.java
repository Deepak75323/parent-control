package com.parentalcontrol.device.service;

import com.parentalcontrol.common.exception.BusinessException;
import com.parentalcontrol.common.exception.ErrorCode;
import com.parentalcontrol.common.security.SecurityUtils;
import com.parentalcontrol.device.dao.DeviceDao;
import com.parentalcontrol.device.domain.Device;
import com.parentalcontrol.device.dto.DeviceRingStoppedRequest;
import com.parentalcontrol.monitoring.service.RealtimeEventService;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class DeviceRingEventService {

  private static final Set<String> ALLOWED_REASONS = Set.of("CHILD_STOPPED", "AUTO_TIMEOUT");

  private final DeviceDao deviceRepository;
  private final RealtimeEventService realtimeEventService;

  @Transactional(readOnly = true)
  public void reportStopped(DeviceRingStoppedRequest request) {
    UUID deviceId = SecurityUtils.requireDeviceId();
    Device device =
        deviceRepository
            .findById(deviceId)
            .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));

    String reason = normalizeReason(request.getReason());
    realtimeEventService.publishDeviceRingState(device, "STOPPED", reason);
  }

  private static String normalizeReason(String raw) {
    if (raw == null || raw.isBlank()) {
      throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Ring stop reason is required");
    }
    String reason = raw.trim().toUpperCase(Locale.ROOT);
    if (!ALLOWED_REASONS.contains(reason)) {
      throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid ring stop reason");
    }
    return reason;
  }
}
