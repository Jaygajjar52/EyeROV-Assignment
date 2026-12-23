package com.eyerov.tracker.equipment;

import com.eyerov.tracker.common.BadRequestException;
import com.eyerov.tracker.common.PageResponse;
import com.eyerov.tracker.equipment.dto.CreateEquipmentRequest;
import com.eyerov.tracker.equipment.dto.EquipmentHistoryResponse;
import com.eyerov.tracker.equipment.dto.EquipmentResponse;
import com.eyerov.tracker.equipment.dto.EquipmentTypeResponse;
import com.eyerov.tracker.equipment.dto.UpdateEquipmentRequest;
import jakarta.validation.Valid;
import java.net.URI;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class EquipmentController {

    private final EquipmentService equipmentService;

    public EquipmentController(EquipmentService equipmentService) {
        this.equipmentService = equipmentService;
    }

    @GetMapping("/equipment-types")
    public List<EquipmentTypeResponse> listTypes() {
        return equipmentService.listTypes();
    }

    @GetMapping("/equipment")
    public PageResponse<EquipmentResponse> list(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) EquipmentStatus status,
            @RequestParam(required = false) Long typeId,
            @RequestParam(required = false, name = "q") String query) {
        return equipmentService.list(page, size, status, typeId, query);
    }

    @GetMapping("/equipment/{id}")
    public EquipmentResponse get(@PathVariable Long id) {
        return equipmentService.get(id);
    }

    @PostMapping("/equipment")
    public ResponseEntity<EquipmentResponse> create(
            @Valid @RequestBody CreateEquipmentRequest request,
            @AuthenticationPrincipal Jwt jwt) {
        EquipmentResponse created = equipmentService.create(request, currentUserId(jwt));
        return ResponseEntity
                .created(URI.create("/api/equipment/" + created.id()))
                .body(created);
    }

    @PutMapping("/equipment/{id}")
    public EquipmentResponse update(
            @PathVariable Long id,
            @Valid @RequestBody UpdateEquipmentRequest request,
            @AuthenticationPrincipal Jwt jwt) {
        return equipmentService.update(id, request, currentUserId(jwt));
    }

    @DeleteMapping("/equipment/{id}")
    public ResponseEntity<Void> delete(
            @PathVariable Long id,
            @RequestParam long version,
            @AuthenticationPrincipal Jwt jwt) {
        if (version < 0) {
            throw new BadRequestException("version must be greater than or equal to 0.");
        }
        equipmentService.delete(id, version, currentUserId(jwt));
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/equipment/{id}/history")
    public PageResponse<EquipmentHistoryResponse> history(
            @PathVariable Long id,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return equipmentService.history(id, page, size);
    }

    private Long currentUserId(Jwt jwt) {
        try {
            return Long.valueOf(jwt.getSubject());
        } catch (NumberFormatException | NullPointerException exception) {
            throw new BadCredentialsException("Invalid authentication token.");
        }
    }
}
