package com.splitwise.backend.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.splitwise.backend.dto.OcrExtractionResult;
import com.splitwise.backend.dto.ReceiptItemDto;
import com.splitwise.backend.dto.ReceiptResponse;
import com.splitwise.backend.dto.UpdateReceiptRequest;
import com.splitwise.backend.entity.OcrStatus;
import com.splitwise.backend.entity.Receipt;
import com.splitwise.backend.entity.User;
import com.splitwise.backend.repository.ExpenseRepository;
import com.splitwise.backend.repository.ReceiptRepository;
import com.splitwise.backend.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.net.MalformedURLException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ReceiptService {

    private static final Set<String> ALLOWED_EXTENSIONS = Set.of(
            ".png", ".jpg", ".jpeg", ".bmp", ".gif", ".txt"
    );

    private final ReceiptRepository receiptRepository;
    private final ExpenseRepository expenseRepository;
    private final UserRepository userRepository;
    private final OcrService ocrService;
    private final ObjectMapper objectMapper;

    @Value("${app.upload.dir:uploads/receipts}")
    private String uploadDir;

    @Transactional
    public ReceiptResponse uploadReceipt(MultipartFile file, Long uploadedByUserId) {
        if (file == null || file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Receipt file must not be empty");
        }

        User uploader = userRepository.findById(uploadedByUserId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Uploader user not found"));

        Path savedFilePath = storeFile(file);
        String normalizedPath = savedFilePath.toAbsolutePath().normalize().toString().replace("\\", "/");

        OcrExtractionResult ocrResult = ocrService.extractFromFile(savedFilePath);

        Receipt receipt = Receipt.builder()
                .uploadedBy(uploader)
                .imageUrl(normalizedPath)
                .merchantName(ocrResult.merchantName())
                .extractedTotal(ocrResult.extractedTotal())
                .extractedTax(ocrResult.extractedTax())
                .extractedDiscount(ocrResult.extractedDiscount())
                .extractedItemsJson(serializeItems(ocrResult.items()))
                .ocrStatus(ocrResult.success() ? OcrStatus.COMPLETED : OcrStatus.FAILED)
                .build();

        Receipt saved = receiptRepository.save(receipt);
        return ReceiptResponse.from(saved);
    }

    @Transactional
    public ReceiptResponse reprocessOcr(Long receiptId) {
        Receipt receipt = receiptRepository.findById(receiptId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Receipt not found"));

        Path filePath = Paths.get(receipt.getImageUrl()).toAbsolutePath().normalize();
        if (!Files.exists(filePath)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Receipt file not found on disk");
        }

        OcrExtractionResult ocrResult = ocrService.extractFromFile(filePath);
        if (ocrResult.merchantName() != null) {
            receipt.setMerchantName(ocrResult.merchantName());
        }
        if (ocrResult.extractedTotal() != null) {
            receipt.setExtractedTotal(ocrResult.extractedTotal());
        }
        receipt.setExtractedTax(ocrResult.extractedTax());
        receipt.setExtractedDiscount(ocrResult.extractedDiscount());
        receipt.setExtractedItemsJson(serializeItems(ocrResult.items()));
        receipt.setOcrStatus(ocrResult.success() ? OcrStatus.COMPLETED : OcrStatus.FAILED);

        return ReceiptResponse.from(receiptRepository.save(receipt));
    }

    @Transactional
    public ReceiptResponse updateReceiptMetadata(Long receiptId, UpdateReceiptRequest request) {
        Receipt receipt = receiptRepository.findById(receiptId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Receipt not found"));

        if (request.merchantName() != null && !request.merchantName().isBlank()) {
            receipt.setMerchantName(request.merchantName().trim());
        }
        if (request.extractedTotal() != null) {
            receipt.setExtractedTotal(request.extractedTotal());
        }
        receipt.setOcrStatus(OcrStatus.COMPLETED);

        return ReceiptResponse.from(receiptRepository.save(receipt));
    }

    @Transactional
    public void deleteReceipt(Long receiptId, String currentUserEmail) {
        Receipt receipt = receiptRepository.findById(receiptId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Receipt not found"));

        if (!receipt.getUploadedBy().getEmail().equalsIgnoreCase(currentUserEmail)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the uploader can delete this receipt");
        }

        if (expenseRepository.existsByReceiptId(receiptId)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Receipt is linked to an expense. Delete or unlink the expense first."
            );
        }

        String storedPath = receipt.getImageUrl();
        receiptRepository.delete(receipt);

        try {
            if (storedPath != null && !storedPath.isBlank()) {
                Files.deleteIfExists(Paths.get(storedPath).toAbsolutePath().normalize());
            }
        } catch (IOException ignored) {
        }
    }

    @Transactional(readOnly = true)
    public ReceiptResponse getReceiptById(Long receiptId) {
        Receipt receipt = receiptRepository.findById(receiptId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Receipt not found"));
        return ReceiptResponse.from(receipt);
    }

    @Transactional(readOnly = true)
    public List<ReceiptResponse> getReceiptsByUser(Long userId) {
        if (!userRepository.existsById(userId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found");
        }
        return receiptRepository.findByUploadedByIdOrderByCreatedAtDesc(userId)
                .stream()
                .map(ReceiptResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public Resource loadReceiptFile(Long receiptId) {
        Receipt receipt = receiptRepository.findById(receiptId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Receipt not found"));

        try {
            Path filePath = Paths.get(receipt.getImageUrl()).normalize();
            Resource resource = new UrlResource(filePath.toUri());
            if (!resource.exists() || !resource.isReadable()) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Receipt file not found on disk");
            }
            return resource;
        } catch (MalformedURLException ex) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Invalid receipt file path");
        }
    }

    private String serializeItems(List<ReceiptItemDto> items) {
        if (items == null || items.isEmpty()) {
            return null;
        }
        try {
            return objectMapper.writeValueAsString(items);
        } catch (JsonProcessingException ex) {
            return null;
        }
    }

    private Path storeFile(MultipartFile file) {
        String original = file.getOriginalFilename();
        String extension = extractExtension(original);
        if (!ALLOWED_EXTENSIONS.contains(extension)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Unsupported file type. Allowed: " + ALLOWED_EXTENSIONS
            );
        }

        try {
            Path dirPath = Paths.get(uploadDir).toAbsolutePath().normalize();
            Files.createDirectories(dirPath);

            String uniqueFileName = UUID.randomUUID() + extension;
            Path targetPath = dirPath.resolve(uniqueFileName);
            Files.copy(file.getInputStream(), targetPath, StandardCopyOption.REPLACE_EXISTING);
            return targetPath;
        } catch (IOException ex) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Failed to store receipt file");
        }
    }

    private String extractExtension(String filename) {
        if (filename == null || !filename.contains(".")) {
            return ".png";
        }
        return filename.substring(filename.lastIndexOf(".")).toLowerCase(Locale.ROOT);
    }
}