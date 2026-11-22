package com.parentalcontrol.config;

import com.parentalcontrol.common.constant.ApiConstants;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Bulkhead: caps concurrent in-flight device/streaming HTTP requests so a burst of WebRTC
 * signaling or device telemetry cannot exhaust request threads / DB connections and slow down
 * chat. Over-limit requests wait briefly, then are shed with {@code 503 + Retry-After} (clients
 * retry; chat is never limited here).
 */
@Component
public class TrafficBulkheadFilter extends OncePerRequestFilter {

  enum TrafficClass {
    STREAM,
    DEVICE,
    OTHER
  }

  private final TrafficBulkheadProperties properties;
  private final Semaphore streamPermits;
  private final Semaphore devicePermits;
  private final Counter streamShed;
  private final Counter deviceShed;

  public TrafficBulkheadFilter(
      TrafficBulkheadProperties properties, ObjectProvider<MeterRegistry> registryProvider) {
    this.properties = properties;
    this.streamPermits = new Semaphore(Math.max(1, properties.getStream().getMaxConcurrent()), true);
    this.devicePermits = new Semaphore(Math.max(1, properties.getDevice().getMaxConcurrent()), true);
    MeterRegistry registry = registryProvider.getIfAvailable();
    if (registry != null) {
      this.streamShed = Counter.builder("pcp.bulkhead.shed").tag("class", "stream").register(registry);
      this.deviceShed = Counter.builder("pcp.bulkhead.shed").tag("class", "device").register(registry);
      Gauge.builder("pcp.bulkhead.in_flight", () -> properties.getStream().getMaxConcurrent() - streamPermits.availablePermits())
          .tag("class", "stream")
          .register(registry);
      Gauge.builder("pcp.bulkhead.in_flight", () -> properties.getDevice().getMaxConcurrent() - devicePermits.availablePermits())
          .tag("class", "device")
          .register(registry);
    } else {
      this.streamShed = null;
      this.deviceShed = null;
    }
  }

  static TrafficClass classify(String uri) {
    if (uri == null) {
      return TrafficClass.OTHER;
    }
    if (startsWithPath(uri, ApiConstants.MONITORING) || startsWithPath(uri, ApiConstants.CHILD_STREAMING)) {
      return TrafficClass.STREAM;
    }
    if (startsWithPath(uri, ApiConstants.DEVICE) || startsWithPath(uri, ApiConstants.DEVICES)) {
      return TrafficClass.DEVICE;
    }
    return TrafficClass.OTHER;
  }

  private static boolean startsWithPath(String uri, String prefix) {
    return uri.equals(prefix) || uri.startsWith(prefix + "/");
  }

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    return !properties.isEnabled() || classify(request.getRequestURI()) == TrafficClass.OTHER;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    TrafficClass trafficClass = classify(request.getRequestURI());
    boolean stream = trafficClass == TrafficClass.STREAM;
    Semaphore permits = stream ? streamPermits : devicePermits;
    long waitMs = (stream ? properties.getStream() : properties.getDevice()).getMaxWaitMs();

    boolean acquired;
    try {
      acquired = permits.tryAcquire(waitMs, TimeUnit.MILLISECONDS);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      acquired = false;
    }
    if (!acquired) {
      Counter shed = stream ? streamShed : deviceShed;
      if (shed != null) {
        shed.increment();
      }
      response.setStatus(HttpServletResponse.SC_SERVICE_UNAVAILABLE);
      response.setHeader("Retry-After", "1");
      response.setContentType("application/json");
      response.setCharacterEncoding(StandardCharsets.UTF_8.name());
      response.getWriter().write("{\"success\":false,\"message\":\"Server busy, please retry shortly\"}");
      return;
    }
    try {
      chain.doFilter(request, response);
    } finally {
      permits.release();
    }
  }
}
