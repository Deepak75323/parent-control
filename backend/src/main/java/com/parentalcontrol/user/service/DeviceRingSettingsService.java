package com.parentalcontrol.user.service;

import com.parentalcontrol.common.constant.MessageConstants;
import com.parentalcontrol.common.exception.BusinessException;
import com.parentalcontrol.common.exception.ErrorCode;
import com.parentalcontrol.common.security.SecurityUtils;
import com.parentalcontrol.user.dao.ParentProfileDao;
import com.parentalcontrol.user.domain.ParentProfile;
import com.parentalcontrol.user.dto.DeviceRingStatusResponse;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class DeviceRingSettingsService {

  private final ParentProfileDao parentProfileDao;

  @Transactional(readOnly = true)
  public DeviceRingStatusResponse getStatus() {
    UUID userId = SecurityUtils.requireUserId();
    return DeviceRingStatusResponse.builder().enabled(isEnabled(userId)).build();
  }

  @Transactional
  public DeviceRingStatusResponse setEnabled(boolean enabled) {
    UUID userId = SecurityUtils.requireUserId();
    ParentProfile profile =
        parentProfileDao
            .findByUser_Id(userId)
            .orElseThrow(
                () -> new BusinessException(ErrorCode.NOT_FOUND, MessageConstants.USER_NOT_FOUND));
    profile.setDeviceRingEnabled(enabled);
    parentProfileDao.save(profile);
    return DeviceRingStatusResponse.builder().enabled(enabled).build();
  }

  @Transactional(readOnly = true)
  public boolean isEnabled(UUID userId) {
    return parentProfileDao
        .findByUser_Id(userId)
        .map(ParentProfile::isDeviceRingEnabled)
        .orElse(true);
  }

  @Transactional(readOnly = true)
  public boolean isEnabledForProfile(UUID parentProfileId) {
    return parentProfileDao
        .findById(parentProfileId)
        .map(ParentProfile::isDeviceRingEnabled)
        .orElse(true);
  }
}
