package com.parentalcontrol.config;

import static org.junit.jupiter.api.Assertions.assertEquals;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class TrafficBulkheadFilterTest {

  private TrafficBulkheadFilter filter(int streamMax, long waitMs) {
    TrafficBulkheadProperties props = new TrafficBulkheadProperties();
    props.getStream().setMaxConcurrent(streamMax);
    props.getStream().setMaxWaitMs(waitMs);
    StaticListableBeanFactory beans = new StaticListableBeanFactory();
    beans.addBean("registry", new SimpleMeterRegistry());
    return new TrafficBulkheadFilter(props, beans.getBeanProvider(io.micrometer.core.instrument.MeterRegistry.class));
  }

  @Test
  void classifiesStreamDeviceAndOtherTraffic() {
    assertEquals(TrafficBulkheadFilter.TrafficClass.STREAM, TrafficBulkheadFilter.classify("/api/v1/monitoring/signaling/abc"));
    assertEquals(TrafficBulkheadFilter.TrafficClass.STREAM, TrafficBulkheadFilter.classify("/api/v1/child/streaming/pending"));
    assertEquals(TrafficBulkheadFilter.TrafficClass.DEVICE, TrafficBulkheadFilter.classify("/api/v1/device/heartbeat"));
    assertEquals(TrafficBulkheadFilter.TrafficClass.DEVICE, TrafficBulkheadFilter.classify("/api/v1/devices/1/commands"));
    assertEquals(TrafficBulkheadFilter.TrafficClass.OTHER, TrafficBulkheadFilter.classify("/api/v1/chat/rooms/1/messages"));
    assertEquals(TrafficBulkheadFilter.TrafficClass.OTHER, TrafficBulkheadFilter.classify("/api/v1/auth/login"));
  }

  @Test
  void chatIsNeverLimited() throws Exception {
    TrafficBulkheadFilter f = filter(1, 10);
    MockHttpServletResponse response = new MockHttpServletResponse();
    f.doFilter(new MockHttpServletRequest("POST", "/api/v1/chat/rooms/1/messages"), response, new MockFilterChain());
    assertEquals(200, response.getStatus());
  }

  @Test
  void shedsStreamRequestsOverTheLimitWith503() throws Exception {
    TrafficBulkheadFilter f = filter(1, 20);
    CountDownLatch holding = new CountDownLatch(1);
    CountDownLatch release = new CountDownLatch(1);
    ExecutorService pool = Executors.newSingleThreadExecutor();
    try {
      pool.submit(
          () -> {
            f.doFilter(
                new MockHttpServletRequest("POST", "/api/v1/monitoring/signaling/r"),
                new MockHttpServletResponse(),
                (req, res) -> {
                  holding.countDown();
                  try {
                    release.await(5, TimeUnit.SECONDS);
                  } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                  }
                });
            return null;
          });
      holding.await(5, TimeUnit.SECONDS);

      MockHttpServletResponse second = new MockHttpServletResponse();
      f.doFilter(new MockHttpServletRequest("POST", "/api/v1/monitoring/signaling/r"), second, new MockFilterChain());
      assertEquals(503, second.getStatus());
      assertEquals("1", second.getHeader("Retry-After"));

      // chat still flows while the stream bulkhead is full
      MockHttpServletResponse chat = new MockHttpServletResponse();
      f.doFilter(new MockHttpServletRequest("POST", "/api/v1/chat/rooms/1/messages"), chat, new MockFilterChain());
      assertEquals(200, chat.getStatus());
    } finally {
      release.countDown();
      pool.shutdownNow();
    }
  }
}
