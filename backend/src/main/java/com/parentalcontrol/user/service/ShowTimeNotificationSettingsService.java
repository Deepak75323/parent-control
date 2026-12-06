package com.parentalcontrol.user.service;

import com.parentalcontrol.common.constant.MessageConstants;
import com.parentalcontrol.common.exception.BusinessException;
import com.parentalcontrol.common.exception.ErrorCode;
import com.parentalcontrol.common.security.SecurityUtils;
import com.parentalcontrol.user.dao.ParentProfileDao;
import com.parentalcontrol.user.domain.ParentProfile;
import com.parentalcontrol.user.dto.ShowTimeNotificationStatusResponse;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class ShowTimeNotificationSettingsService {

  private final ParentProfileDao parentProfileDao;

  @Transactional(readOnly = true)
  public ShowTimeNotificationStatusResponse getStatus() {
    UUID userId = SecurityUtils.requireUserId();
    return ShowTimeNotificationStatusResponse.builder().enabled(isEnabled(userId)).build();
  }

  @Transactional
  public ShowTimeNotificationStatusResponse setEnabled(boolean enabled) {
    UUID userId = SecurityUtils.requireUserId();
    ParentProfile profile =
        parentProfileDao
            .findByUser_Id(userId)
            .orElseThrow(
                () -> new BusinessException(ErrorCode.NOT_FOUND, MessageConstants.USER_NOT_FOUND));
    profile.setShowTimeNotificationEnabled(enabled);
    parentProfileDao.save(profile);
    return ShowTimeNotificationStatusResponse.builder().enabled(enabled).build();
  }

  @Transactional(readOnly = true)
  public boolean isEnabled(UUID userId) {
    return parentProfileDao
        .findByUser_Id(userId)
        .map(ParentProfile::isShowTimeNotificationEnabled)
        .orElse(true);
  }

  @Transactional(readOnly = true)
  public boolean isEnabledForProfile(UUID parentProfileId) {
    return parentProfileDao
        .findById(parentProfileId)
        .map(ParentProfile::isShowTimeNotificationEnabled)
        .orElse(true);
  }
}
