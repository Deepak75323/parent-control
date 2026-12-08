package com.parentalcontrol.user.domain;

import com.parentalcontrol.common.domain.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import java.time.LocalDate;
import java.time.LocalTime;

@Entity
@Table(name = "parent_profiles")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ParentProfile extends BaseEntity {

  @OneToOne(fetch = FetchType.LAZY)
  @JoinColumn(name = "user_id", nullable = false, unique = true)
  private User user;

  @Column(name = "first_name", nullable = false)
  private String firstName;

  @Column(name = "last_name", nullable = false)
  private String lastName;

  @Column private String phone;

  @Column(name = "timezone")
  @Builder.Default
  private String timezone = "UTC";

  /** Bcrypt hash — same password every child uses to open the child app. */
  @Column(name = "default_child_login_password_hash")
  private String defaultChildLoginPasswordHash;

  /**
   * Unique public family handle (lowercase, no leading @). Child first-time login uses handle +
   * family password to identify this parent without ambiguous password-only matching.
   */
  @Column(name = "family_handle", length = 32)
  private String familyHandle;

  /** When false, this parent neither sends nor receives green read ticks (WhatsApp-style). */
  @Column(name = "read_receipts_enabled", nullable = false)
  @Builder.Default
  private boolean readReceiptsEnabled = true;

  /**
   * When false, this parent does not share Online / Last seen with 2-person chat partners.
   */
  @Column(name = "share_presence_enabled", nullable = false)
  @Builder.Default
  private boolean sharePresenceEnabled = true;

  /**
   * When false, parent cannot send {@code SHOW_TIME_NOTIFICATION} to child devices (Settings
   * toggle).
   */
  @Column(name = "show_time_notification_enabled", nullable = false)
  @Builder.Default
  private boolean showTimeNotificationEnabled = true;

  /**
   * When false, parent cannot send {@code RING} to child devices (Settings toggle). {@code
   * STOP_RING} remains allowed so an in-progress alarm can still be silenced.
   */
  @Column(name = "device_ring_enabled", nullable = false)
  @Builder.Default
  private boolean deviceRingEnabled = true;

  /** When true, server posts good morning / good night into {@link #autoGreetingRoomId}. */
  @Column(name = "auto_greeting_enabled", nullable = false)
  @Builder.Default
  private boolean autoGreetingEnabled = false;

  @Column(name = "auto_greeting_room_id")
  private UUID autoGreetingRoomId;

  @Column(name = "auto_greeting_morning_time", nullable = false)
  @Builder.Default
  private LocalTime autoGreetingMorningTime = LocalTime.of(7, 5);

  @Column(name = "auto_greeting_morning_end", nullable = false)
  @Builder.Default
  private LocalTime autoGreetingMorningEnd = LocalTime.NOON;

  @Column(name = "auto_greeting_morning_message", nullable = false, length = 200)
  @Builder.Default
  private String autoGreetingMorningMessage = "good morning baby";

  @Column(name = "auto_greeting_evening_message", nullable = false, length = 200)
  @Builder.Default
  private String autoGreetingEveningMessage = "good night baby";

  @Column(name = "auto_greeting_evening_start", nullable = false)
  @Builder.Default
  private LocalTime autoGreetingEveningStart = LocalTime.of(23, 55);

  @Column(name = "auto_greeting_evening_end", nullable = false)
  @Builder.Default
  private LocalTime autoGreetingEveningEnd = LocalTime.MIDNIGHT;

  @Column(name = "auto_greeting_timezone", nullable = false, length = 64)
  @Builder.Default
  private String autoGreetingTimezone = "Asia/Kolkata";

  @Column(name = "auto_greeting_last_morning_on")
  private LocalDate autoGreetingLastMorningOn;

  @Column(name = "auto_greeting_last_evening_on")
  private LocalDate autoGreetingLastEveningOn;

  public UUID getUserId() {
    return user != null ? user.getId() : null;
  }
}
