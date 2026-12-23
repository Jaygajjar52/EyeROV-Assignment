package com.eyerov.tracker.equipment;

import com.eyerov.tracker.common.BadRequestException;
import com.eyerov.tracker.common.ConflictException;
import com.eyerov.tracker.common.NotFoundException;
import com.eyerov.tracker.common.PageResponse;
import com.eyerov.tracker.equipment.dto.CreateEquipmentRequest;
import com.eyerov.tracker.equipment.dto.EquipmentHistoryResponse;
import com.eyerov.tracker.equipment.dto.EquipmentResponse;
import com.eyerov.tracker.equipment.dto.EquipmentTypeResponse;
import com.eyerov.tracker.equipment.dto.UpdateEquipmentRequest;
import com.eyerov.tracker.user.User;
import com.eyerov.tracker.user.UserRepository;
import java.time.Instant;
import java.util.List;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class EquipmentService {

    private static final int MAX_PAGE_SIZE = 100;

    private final EquipmentRepository equipmentRepository;
    private final EquipmentTypeRepository equipmentTypeRepository;
    private final EquipmentStatusHistoryRepository historyRepository;
    private final UserRepository userRepository;
    private final ApplicationEventPublisher eventPublisher;

    public EquipmentService(
            EquipmentRepository equipmentRepository,
            EquipmentTypeRepository equipmentTypeRepository,
            EquipmentStatusHistoryRepository historyRepository,
            UserRepository userRepository,
            ApplicationEventPublisher eventPublisher) {
        this.equipmentRepository = equipmentRepository;
        this.equipmentTypeRepository = equipmentTypeRepository;
        this.historyRepository = historyRepository;
        this.userRepository = userRepository;
        this.eventPublisher = eventPublisher;
    }

    @Transactional(readOnly = true)
    public PageResponse<EquipmentResponse> list(
            int page,
            int size,
            EquipmentStatus status,
            Long typeId,
            String query) {
        validatePaging(page, size);
        if (typeId != null && typeId <= 0) {
            throw new BadRequestException("typeId must be positive.");
        }

        String search = (query == null || query.isBlank()) ? null : query.trim();
        Pageable pageable = PageRequest.of(
                page,
                size,
                Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id")));
        Page<EquipmentResponse> result = equipmentRepository
                .search(status, typeId, search, pageable)
                .map(EquipmentResponse::from);
        return PageResponse.from(result);
    }

    @Transactional(readOnly = true)
    public List<EquipmentTypeResponse> listTypes() {
        return equipmentTypeRepository.findAllByOrderByNameAsc().stream()
                .map(EquipmentTypeResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public EquipmentResponse get(Long id) {
        return EquipmentResponse.from(requireActive(id));
    }

    @Transactional(readOnly = true)
    public PageResponse<EquipmentHistoryResponse> history(Long id, int page, int size) {
        validatePaging(page, size);
        requireActive(id);
        Pageable pageable = PageRequest.of(
                page,
                size,
                Sort.by(Sort.Order.desc("changedAt"), Sort.Order.desc("id")));
        Page<EquipmentHistoryResponse> result = historyRepository
                .findByEquipmentId(id, pageable)
                .map(EquipmentHistoryResponse::from);
        return PageResponse.from(result);
    }

    @Transactional
    public EquipmentResponse create(CreateEquipmentRequest request, Long actorId) {
        EquipmentType type = requireType(request.typeId());
        EquipmentStatus status = request.status() == null
                ? EquipmentStatus.AVAILABLE
                : request.status();
        String name = request.name().trim();

        Equipment equipment = equipmentRepository.save(new Equipment(name, type, status));
        User actor = requireUser(actorId);
        historyRepository.save(new EquipmentStatusHistory(equipment, null, status, actor));
        equipmentRepository.flush();
        EquipmentResponse response = EquipmentResponse.from(equipment);
        eventPublisher.publishEvent(EquipmentEvent.created(response, actor.getUsername()));
        return response;
    }

    @Transactional
    public EquipmentResponse update(Long id, UpdateEquipmentRequest request, Long actorId) {
        Equipment equipment = requireActive(id);
        requireVersion(equipment, request.version());

        if (equipment.getStatus() == EquipmentStatus.RETIRED
                && request.status() != EquipmentStatus.RETIRED) {
            throw new ConflictException(
                    "Equipment is RETIRED; its status cannot be changed.");
        }

        EquipmentType type = requireType(request.typeId());
        User actor = requireUser(actorId);
        EquipmentStatus previousStatus = equipment.getStatus();
        EquipmentStatus newStatus = request.status();
        boolean statusChanged = previousStatus != newStatus;
        String newName = request.name().trim();
        boolean contentChanged = statusChanged
                || !equipment.getName().equals(newName)
                || !equipment.getType().getId().equals(type.getId());

        equipment.updateDetails(newName, type, newStatus);
        if (statusChanged) {
            historyRepository.save(
                    new EquipmentStatusHistory(equipment, previousStatus, newStatus, actor));
        }
        equipmentRepository.flush();
        EquipmentResponse response = EquipmentResponse.from(equipment);
        if (contentChanged) {
            eventPublisher.publishEvent(EquipmentEvent.updated(response, actor.getUsername()));
        }
        return response;
    }

    @Transactional
    public void delete(Long id, long version, Long actorId) {
        Equipment equipment = requireActive(id);
        requireVersion(equipment, version);
        User actor = requireUser(actorId);
        equipment.markDeleted(Instant.now());
        equipmentRepository.flush();
        eventPublisher.publishEvent(EquipmentEvent.deleted(equipment, actor.getUsername()));
    }

    private Equipment requireActive(Long id) {
        return equipmentRepository.findByIdAndDeletedAtIsNull(id)
                .orElseThrow(() -> new NotFoundException("Equipment " + id + " was not found."));
    }

    private EquipmentType requireType(Long typeId) {
        return equipmentTypeRepository.findById(typeId)
                .orElseThrow(() -> new NotFoundException(
                        "Equipment type " + typeId + " was not found."));
    }

    private User requireUser(Long userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> new NotFoundException("User " + userId + " was not found."));
    }

    private void requireVersion(Equipment equipment, long expectedVersion) {
        if (equipment.getVersion() != expectedVersion) {
            throw new ConflictException(
                    "Equipment was modified by another request. Refresh and try again.");
        }
    }

    private void validatePaging(int page, int size) {
        if (page < 0) {
            throw new BadRequestException("page must be greater than or equal to 0.");
        }
        if (size < 1 || size > MAX_PAGE_SIZE) {
            throw new BadRequestException("size must be between 1 and " + MAX_PAGE_SIZE + ".");
        }
    }
}
