package com.parentalcontrol.config;

import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

/**
 * Bounded thread pools for inbound/outbound STOMP channels — backpressure under fan-out load.
 *
 * <p>core is set equal to max on purpose: a ThreadPoolExecutor only adds threads beyond core once
 * its queue is full, so with a large queue a smaller core silently pins the pool at core size and
 * a burst of stream frames queues ahead of chat events.
 */
@Configuration
@RequiredArgsConstructor
public class StompWebSocketChannelConfig implements WebSocketMessageBrokerConfigurer {

  private final StompBrokerProperties stompBrokerProperties;

  @Override
  public void configureClientInboundChannel(ChannelRegistration registration) {
    StompBrokerProperties.Channel channel = stompBrokerProperties.getChannel();
    registration
        .taskExecutor()
        .corePoolSize(Math.max(channel.getInboundCorePoolSize(), channel.getInboundMaxPoolSize()))
        .maxPoolSize(Math.max(channel.getInboundCorePoolSize(), channel.getInboundMaxPoolSize()))
        .queueCapacity(channel.getInboundQueueCapacity());
  }

  @Override
  public void configureClientOutboundChannel(ChannelRegistration registration) {
    StompBrokerProperties.Channel channel = stompBrokerProperties.getChannel();
    registration
        .taskExecutor()
        .corePoolSize(Math.max(channel.getOutboundCorePoolSize(), channel.getOutboundMaxPoolSize()))
        .maxPoolSize(Math.max(channel.getOutboundCorePoolSize(), channel.getOutboundMaxPoolSize()))
        .queueCapacity(channel.getOutboundQueueCapacity());
  }
}
