package com.splitwise.backend.controller;

import com.splitwise.backend.dto.ReceiptResponse;
import com.splitwise.backend.dto.UpdateReceiptRequest;
import com.splitwise.backend.service.ReceiptService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.util.List;

@RestController
@RequestMapping("/api/receipts")
@RequiredArgsConstructor
public class ReceiptController {

    private final ReceiptService receiptService;

    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public ReceiptResponse uploadReceipt(
            @RequestParam("file") MultipartFile file,
            @RequestParam("uploadedByUserId") Long uploadedByUserId) {
        return receiptService.uploadReceipt(file, uploadedByUserId);
    }

    @PostMapping("/{receiptId}/ocr")
    public ReceiptResponse reprocessOcr(@PathVariable Long receiptId) {
        return receiptService.reprocessOcr(receiptId);
    }

    @PatchMapping("/{receiptId}")
    public ReceiptResponse updateReceiptMetadata(
            @PathVariable Long receiptId,
            @Valid @RequestBody UpdateReceiptRequest request) {
        return receiptService.updateReceiptMetadata(receiptId, request);
    }

    @DeleteMapping("/{receiptId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteReceipt(@PathVariable Long receiptId, Authentication authentication) {
        receiptService.deleteReceipt(receiptId, authentication.getName());
    }

    @GetMapping("/{receiptId}")
    public ReceiptResponse getReceiptById(@PathVariable Long receiptId) {
        return receiptService.getReceiptById(receiptId);
    }

    @GetMapping("/user/{userId}")
    public List<ReceiptResponse> getReceiptsByUser(@PathVariable Long userId) {
        return receiptService.getReceiptsByUser(userId);
    }

    @GetMapping("/{receiptId}/file")
    public ResponseEntity<Resource> downloadReceiptFile(@PathVariable Long receiptId) {
        Resource resource = receiptService.loadReceiptFile(receiptId);
        String contentType = MediaType.APPLICATION_OCTET_STREAM_VALUE;
        try {
            String detected = Files.probeContentType(resource.getFile().toPath());
            if (detected != null) {
                contentType = detected;
            }
        } catch (IOException ignored) {
        }

        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(contentType))
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + resource.getFilename() + "\"")
                .body(resource);
    }
}