package com.parentalcontrol.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Bulkhead limits per traffic class. Heavy device/streaming traffic may only occupy a bounded
 * share of request threads and DB connections, so latency-sensitive traffic (chat, auth) always
 * has headroom. Keep stream + device max-concurrent comfortably below the Hikari pool size.
 */
@Data
@ConfigurationProperties(prefix = "app.bulkhead")
public class TrafficBulkheadProperties {

  private boolean enabled = true;

  /** WebRTC signaling, screen/camera stream control, ICE reports. */
  private Limit stream = new Limit(10, 250);

  /** Child-device telemetry/heartbeats/commands and parent device-control endpoints. */
  private Limit device = new Limit(12, 250);

  /** Dedicated executor for chat realtime fan-out (after DB commit). */
  private ChatFanout chatFanout = new ChatFanout();

  @Data
  public static class Limit {
    /** Max requests of this class in flight at once. */
    private int maxConcurrent;

    /** How long a request may wait for a permit before being shed with 503. */
    private long maxWaitMs;

    public Limit() {}

    public Limit(int maxConcurrent, long maxWaitMs) {
      this.maxConcurrent = maxConcurrent;
      this.maxWaitMs = maxWaitMs;
    }
  }

  @Data
  public static class ChatFanout {
    private int coreThreads = 4;
    private int maxThreads = 8;
    private int queueCapacity = 2000;
  }
}
