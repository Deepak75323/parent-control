package com.parentalcontrol.user.service;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.parentalcontrol.common.exception.BusinessException;
import org.junit.jupiter.api.Test;

class ParentPinStrengthTest {

  @Test
  void acceptsSixDigitPin() {
    assertThatCode(() -> ParentPinService.validatePinStrength("123456"))
        .doesNotThrowAnyException();
  }

  @Test
  void acceptsAnyPasswordWithAtLeastSixCharacters() {
    assertThatCode(() -> ParentPinService.validatePinStrength("Deep12"))
        .doesNotThrowAnyException();
    assertThatCode(() -> ParentPinService.validatePinStrength("parent"))
        .doesNotThrowAnyException();
  }

  @Test
  void rejectsPasswordsShorterThanSixCharacters() {
    assertThatThrownBy(() -> ParentPinService.validatePinStrength("12345"))
        .isInstanceOf(BusinessException.class);
    assertThatThrownBy(() -> ParentPinService.validatePinStrength("Deep1"))
        .isInstanceOf(BusinessException.class);
    assertThatThrownBy(() -> ParentPinService.validatePinStrength("     "))
        .isInstanceOf(BusinessException.class);
  }
}
