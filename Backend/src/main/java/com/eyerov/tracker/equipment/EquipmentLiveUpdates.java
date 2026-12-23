package com.eyerov.tracker.equipment;

import com.eyerov.tracker.live.WebSocketConfig;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Broadcasts committed equipment changes to STOMP subscribers. The event is handled only after
 * the database transaction commits so clients never refetch stale data, and delivery failures are
 * logged without affecting the already-committed API response.
 */
@Component
public class EquipmentLiveUpdates {

    private static final Logger LOGGER = LoggerFactory.getLogger(EquipmentLiveUpdates.class);

    private final SimpMessagingTemplate messagingTemplate;

    public EquipmentLiveUpdates(SimpMessagingTemplate messagingTemplate) {
        this.messagingTemplate = messagingTemplate;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onEquipmentEvent(EquipmentEvent event) {
        try {
            messagingTemplate.convertAndSend(WebSocketConfig.EQUIPMENT_TOPIC, event);
        } catch (RuntimeException exception) {
            LOGGER.warn(
                    "Could not broadcast {} event for equipment {}",
                    event.type(),
                    event.equipmentId(),
                    exception);
        }
    }
}
