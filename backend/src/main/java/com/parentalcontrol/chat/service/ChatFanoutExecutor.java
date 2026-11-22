package com.parentalcontrol.chat.service;

import com.parentalcontrol.config.TrafficBulkheadProperties;
import jakarta.annotation.PreDestroy;
import java.util.concurrent.ThreadPoolExecutor;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.stereotype.Component;

/**
 * Dedicated, bounded executor for chat realtime fan-out after the DB commit. Isolated from the
 * request threads and the STOMP channel pools used by streaming, so chat delivery cannot be
 * blocked behind other work. When saturated it runs on the caller (back-pressure, no lost event).
 */
@Component
public class ChatFanoutExecutor {

  private final ThreadPoolTaskExecutor executor;

  public ChatFanoutExecutor(TrafficBulkheadProperties properties) {
    TrafficBulkheadProperties.ChatFanout cfg = properties.getChatFanout();
    int max = Math.max(1, cfg.getMaxThreads());
    // core == max: a ThreadPoolExecutor only grows past core once the queue is full.
    executor = new ThreadPoolTaskExecutor();
    executor.setThreadNamePrefix("chat-fanout-");
    executor.setCorePoolSize(max);
    executor.setMaxPoolSize(max);
    executor.setQueueCapacity(cfg.getQueueCapacity());
    executor.setAllowCoreThreadTimeOut(true);
    executor.setKeepAliveSeconds(60);
    executor.setRejectedExecutionHandler(new ThreadPoolExecutor.CallerRunsPolicy());
    executor.setWaitForTasksToCompleteOnShutdown(true);
    executor.setAwaitTerminationSeconds(10);
    executor.initialize();
  }

  public void execute(Runnable task) {
    executor.execute(task);
  }

  @PreDestroy
  void shutdown() {
    executor.shutdown();
  }
}
