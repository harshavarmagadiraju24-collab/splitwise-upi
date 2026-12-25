package com.splitwise.backend.service;

import com.splitwise.backend.dto.OcrExtractionResult;
import com.splitwise.backend.dto.ReceiptItemDto;
import lombok.extern.slf4j.Slf4j;
import net.sourceforge.tess4j.Tesseract;
import net.sourceforge.tess4j.TesseractException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.imageio.ImageIO;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Slf4j
@Service
public class OcrService {

    private static final Pattern AMOUNT_PATTERN = Pattern.compile(
            "(?<![\\d.])(\\d{1,3}(?:,\\d{2,3})*(?:\\.\\d{1,2})|\\d+\\.\\d{2})(?![\\d.])"
    );
    private static final Pattern INTEGER_AFTER_CURRENCY = Pattern.compile(
            "(?i)(?:rs\\.?|inr|₹)\\s*(\\d{1,3}(?:,\\d{2,3})*|\\d+)"
    );
    private static final Pattern TRAILING_PRICE_LINE = Pattern.compile(
            "^(.*?)\\s+(?:(?:rs\\.?|inr|₹)\\s*)?-?(\\d{1,3}(?:,\\d{2,3})*(?:\\.\\d{1,2})|\\d+(?:\\.\\d{1,2})?)$",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern LEADING_QTY_PATTERN = Pattern.compile(
            "^(\\d{1,2})\\s*(?:[xX\\*]|nos?\\.?|pcs?\\.?)?\\s+(.+)$"
    );
    private static final Pattern TRAILING_QTY_AND_RATE = Pattern.compile(
            "^(.+?)\\s+(\\d{1,2})\\s*(?:[xX\\*@])?\\s+(\\d+(?:\\.\\d{1,2})?)$"
    );
    private static final Pattern TRAILING_QTY_ONLY = Pattern.compile(
            "^(.+?)\\s+(?:[xX\\*]\\s*)?(\\d{1,2})$"
    );

    @Value("${app.ocr.enabled:true}")
    private boolean ocrEnabled;

    @Value("${app.ocr.tessdata-path:tessdata}")
    private String tessdataPath;

    public OcrExtractionResult extractFromFile(Path filePath) {
        if (!ocrEnabled) {
            return new OcrExtractionResult(null, null, null, null, null, List.of(), false, "OCR is disabled");
        }

        if (filePath == null || !Files.exists(filePath)) {
            return new OcrExtractionResult(null, null, null, null, null, List.of(), false, "Receipt file not found on disk");
        }

        String lowerName = filePath.getFileName().toString().toLowerCase(Locale.ROOT);
        try {
            String rawText;
            if (lowerName.endsWith(".txt")) {
                rawText = Files.readString(filePath, StandardCharsets.UTF_8);
            } else {
                rawText = runTesseractOcr(filePath);
            }

            if (rawText == null || rawText.isBlank()) {
                return new OcrExtractionResult("", null, null, null, null, List.of(), false, "No readable text found in receipt");
            }

            log.info("OCR extracted raw text from {}:\n{}", filePath.getFileName(), rawText.trim());
            return parseReceiptText(rawText);
        } catch (Exception ex) {
            log.error("OCR extraction failed for {}: {}", filePath, ex.getMessage(), ex);
            return new OcrExtractionResult(null, null, null, null, null, List.of(), false, ex.getMessage());
        }
    }

    private String runTesseractOcr(Path imagePath) throws IOException, TesseractException {
        Path resolvedTessdata = resolveTessdataDirectory();
        if (resolvedTessdata == null) {
            throw new IllegalStateException(
                    "eng.traineddata not found. Expected inside '" + tessdataPath + "' or 'backend/tessdata'.");
        }

        BufferedImage original = ImageIO.read(imagePath.toFile());
        if (original == null) {
            throw new IOException("Unsupported or unreadable image format: " + imagePath.getFileName());
        }

        BufferedImage prepared = preprocessForOcr(original);

        Tesseract tesseract = new Tesseract();
        tesseract.setDatapath(resolvedTessdata.toAbsolutePath().toString());
        tesseract.setLanguage("eng");
        tesseract.setOcrEngineMode(1);
        tesseract.setPageSegMode(6);
        tesseract.setVariable("user_defined_dpi", "300");

        return tesseract.doOCR(prepared);
    }

    private BufferedImage preprocessForOcr(BufferedImage source) {
        int scale = source.getWidth() < 1000 ? 2 : 1;
        int targetWidth = source.getWidth() * scale;
        int targetHeight = source.getHeight() * scale;

        BufferedImage gray = new BufferedImage(targetWidth, targetHeight, BufferedImage.TYPE_BYTE_GRAY);
        Graphics2D g2d = gray.createGraphics();
        g2d.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g2d.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
        g2d.drawImage(source, 0, 0, targetWidth, targetHeight, null);
        g2d.dispose();
        return gray;
    }

    private Path resolveTessdataDirectory() {
        List<Path> candidates = List.of(
                Paths.get(tessdataPath),
                Paths.get("backend", tessdataPath),
                Paths.get("backend", "tessdata"),
                Paths.get("tessdata")
        );

        for (Path dir : candidates) {
            Path engFile = dir.resolve("eng.traineddata").toAbsolutePath().normalize();
            if (Files.exists(engFile)) {
                return dir.toAbsolutePath().normalize();
            }
        }
        return null;
    }

    private OcrExtractionResult parseReceiptText(String rawText) {
        List<String> lines = new ArrayList<>();
        for (String line : rawText.split("\\R")) {
            String cleaned = line.trim().replaceAll("\\s+", " ");
            if (!cleaned.isEmpty()) {
                lines.add(cleaned);
            }
        }

        String merchantName = extractMerchantName(lines);
        BigDecimal total = extractTotalAmount(lines);

        List<ReceiptItemDto> items = new ArrayList<>();
        BigDecimal taxSum = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        BigDecimal discountSum = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);

        for (String line : lines) {
            if (merchantName != null && line.equalsIgnoreCase(merchantName)) {
                continue;
            }
            String lower = line.toLowerCase(Locale.ROOT);

            if (isTaxOrChargeLine(lower)) {
                BigDecimal val = extractLastAmountFromLine(line);
                if (val != null && val.compareTo(BigDecimal.ZERO) > 0) {
                    taxSum = taxSum.add(val);
                }
                continue;
            }

            if (isDiscountLine(lower)) {
                BigDecimal val = extractLastAmountFromLine(line);
                if (val != null && val.compareTo(BigDecimal.ZERO) > 0) {
                    discountSum = discountSum.add(val);
                }
                continue;
            }

            if (isSummaryOrMetadataLine(lower)) {
                continue;
            }

            ReceiptItemDto item = tryParseLineItem(line, total);
            if (item != null) {
                items.add(item);
            }
        }

        BigDecimal itemsSubtotal = items.stream()
                .map(ReceiptItemDto::amount)
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, RoundingMode.HALF_UP);

        // If items already equal the grand total (tax-inclusive bill), clear any false tax sum
        if (total != null && itemsSubtotal.compareTo(BigDecimal.ZERO) > 0 && taxSum.compareTo(BigDecimal.ZERO) > 0) {
            BigDecimal diffWithTotal = total.subtract(itemsSubtotal).add(discountSum);
            if (diffWithTotal.abs().compareTo(new BigDecimal("0.05")) <= 0) {
                taxSum = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
            }
        }

        // If no explicit GST/tax lines were detected, infer tax when total > itemsSubtotal (up to 40%)
        if (taxSum.compareTo(BigDecimal.ZERO) == 0 && !items.isEmpty() && total != null) {
            BigDecimal diff = total.subtract(itemsSubtotal).add(discountSum);
            BigDecimal maxReasonableTax = itemsSubtotal.multiply(new BigDecimal("0.40"));
            if (diff.compareTo(new BigDecimal("0.01")) >= 0 && diff.compareTo(maxReasonableTax) <= 0) {
                taxSum = diff.setScale(2, RoundingMode.HALF_UP);
            }
        }

        // If total was missed on the bill, compute it from parsed items + tax - discount
        if (total == null && itemsSubtotal.compareTo(BigDecimal.ZERO) > 0) {
            BigDecimal computed = itemsSubtotal.add(taxSum).subtract(discountSum);
            if (computed.compareTo(BigDecimal.ZERO) > 0) {
                total = computed.setScale(2, RoundingMode.HALF_UP);
            }
        }

        boolean success = (merchantName != null || total != null || !items.isEmpty());

        return new OcrExtractionResult(
                rawText,
                merchantName,
                total,
                taxSum.compareTo(BigDecimal.ZERO) > 0 ? taxSum : null,
                discountSum.compareTo(BigDecimal.ZERO) > 0 ? discountSum : null,
                items,
                success,
                success ? null : "Could not parse merchant name or total from receipt text"
        );
    }

    private ReceiptItemDto tryParseLineItem(String line, BigDecimal detectedTotal) {
        Matcher matcher = TRAILING_PRICE_LINE.matcher(line);
        if (!matcher.matches()) {
            return null;
        }

        String leftPart = matcher.group(1).trim();
        String rawPrice = matcher.group(2);

        // Skip PIN codes, phone numbers, invoice IDs (large integers without decimals)
        if (!rawPrice.contains(".") && rawPrice.replace(",", "").length() >= 5) {
            return null;
        }

        BigDecimal amount = parseBigDecimal(rawPrice);
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            return null;
        }
        if (detectedTotal != null && amount.compareTo(detectedTotal) > 0) {
            return null;
        }

        // Must have at least 2 letters in the item name
        if (leftPart.replaceAll("[^A-Za-z]", "").length() < 2) {
            return null;
        }

        int quantity = 1;
        String itemName = leftPart;

        Matcher qtyAndRate = TRAILING_QTY_AND_RATE.matcher(itemName);
        if (qtyAndRate.matches()) {
            int parsedQty = Integer.parseInt(qtyAndRate.group(2));
            if (parsedQty >= 1 && parsedQty <= 50) {
                quantity = parsedQty;
                itemName = qtyAndRate.group(1).trim();
            }
        } else {
            Matcher trailingQty = TRAILING_QTY_ONLY.matcher(itemName);
            Matcher leadingQty = LEADING_QTY_PATTERN.matcher(itemName);
            if (leadingQty.matches()) {
                int parsedQty = Integer.parseInt(leadingQty.group(1));
                if (parsedQty >= 1 && parsedQty <= 50) {
                    quantity = parsedQty;
                    itemName = leadingQty.group(2).trim();
                }
            } else if (trailingQty.matches()) {
                int parsedQty = Integer.parseInt(trailingQty.group(2));
                if (parsedQty >= 1 && parsedQty <= 50) {
                    quantity = parsedQty;
                    itemName = trailingQty.group(1).trim();
                }
            }
        }

        itemName = itemName.replaceAll("[.\\-:_\\s]+$", "").trim();
        if (itemName.replaceAll("[^A-Za-z]", "").length() < 2) {
            return null;
        }
        if (itemName.length() > 140) {
            itemName = itemName.substring(0, 140);
        }

        return new ReceiptItemDto(itemName, quantity, amount);
    }

    private boolean isTaxOrChargeLine(String lower) {
        if (lower.contains("gstin")
                || lower.contains("gst no")
                || lower.contains("gst#")
                || lower.contains("subtotal")
                || lower.contains("sub total")
                || lower.contains("sub-total")
                || lower.contains("grand total")
                || lower.contains("net total")
                || lower.contains("incl.")
                || lower.contains("inclusive")
                || lower.contains("included")) {
            return false;
        }
        return lower.contains("cgst")
                || lower.contains("sgst")
                || lower.contains("igst")
                || lower.matches(".*\\bgst\\b.*")
                || lower.matches(".*\\bvat\\b.*")
                || lower.matches(".*\\btax\\b.*")
                || lower.contains("service charge")
                || lower.contains("service chg")
                || lower.contains("s.charge")
                || lower.contains("packaging")
                || lower.contains("delivery fee")
                || lower.contains("delivery charge");
    }

    private boolean isDiscountLine(String lower) {
        return lower.contains("discount")
                || lower.matches(".*\\bdisc\\b.*")
                || lower.contains("coupon")
                || lower.contains("promo")
                || lower.contains("offer");
    }

    private boolean isSummaryOrMetadataLine(String lower) {
        return lower.contains("subtotal")
                || lower.contains("sub total")
                || lower.contains("sub-total")
                || lower.contains("grand total")
                || lower.contains("net total")
                || lower.contains("bill total")
                || lower.contains("total amount")
                || lower.contains("total payable")
                || lower.contains("amount payable")
                || lower.contains("net amount")
                || lower.matches(".*\\btotal\\b.*")
                || lower.contains("round off")
                || lower.contains("rounding")
                || lower.contains("balance")
                || lower.contains("change")
                || lower.contains("gstin")
                || lower.contains("fssai")
                || lower.contains("invoice")
                || lower.contains("receipt")
                || lower.contains("bill no")
                || lower.contains("order no")
                || lower.contains("table")
                || lower.contains("date")
                || lower.contains("time")
                || lower.contains("phone")
                || lower.contains("mobile")
                || lower.contains("tel:")
                || lower.contains("cashier")
                || lower.contains("server")
                || lower.contains("thank")
                || lower.contains("visit again")
                || lower.contains("welcome")
                || lower.contains("paid by")
                || lower.matches(".*\\b(cash|card|upi|gpay|paytm|phonepe)\\b.*")
                || (lower.contains("item") && (lower.contains("qty") || lower.contains("price") || lower.contains("amt") || lower.contains("amount")));
    }

    private String extractMerchantName(List<String> lines) {
        int scanLimit = Math.min(lines.size(), 6);
        for (int i = 0; i < scanLimit; i++) {
            String line = lines.get(i);
            String upper = line.toUpperCase(Locale.ROOT);

            if (line.replaceAll("[^A-Za-z]", "").length() < 3) continue;
            if (upper.startsWith("TAX INVOICE") || upper.startsWith("INVOICE")
                    || upper.startsWith("RECEIPT") || upper.startsWith("CASH MEMO")
                    || upper.startsWith("BILL NO") || upper.startsWith("GSTIN")
                    || upper.startsWith("DATE") || upper.startsWith("TIME")
                    || upper.startsWith("TEL") || upper.startsWith("PHONE")
                    || upper.startsWith("WELCOME TO")) {
                continue;
            }
            if (upper.contains("GSTIN") || upper.contains("FSSAI")) continue;

            return line.length() > 120 ? line.substring(0, 120) : line;
        }
        return null;
    }

    private BigDecimal extractTotalAmount(List<String> lines) {
        for (int i = lines.size() - 1; i >= 0; i--) {
            String line = lines.get(i);
            String lower = line.toLowerCase(Locale.ROOT);
            if (lower.contains("subtotal") || lower.contains("sub total") || lower.contains("sub-total")) {
                continue;
            }
            if (lower.contains("grand total") || lower.contains("net total")
                    || lower.contains("total payable") || lower.contains("amount payable")
                    || lower.contains("balance due") || lower.contains("net amount")
                    || lower.contains("bill total") || lower.contains("total amount")
                    || lower.matches(".*\\btotal\\b.*")) {
                BigDecimal value = extractLastAmountFromLine(line);
                if (value != null && value.compareTo(BigDecimal.ZERO) > 0) {
                    return value;
                }
            }
        }

        for (int i = lines.size() - 1; i >= 0; i--) {
            String line = lines.get(i);
            String lower = line.toLowerCase(Locale.ROOT);
            if (lower.contains("subtotal") || lower.contains("sub total") || lower.contains("amount")) {
                BigDecimal value = extractLastAmountFromLine(line);
                if (value != null && value.compareTo(BigDecimal.ZERO) > 0) {
                    return value;
                }
            }
        }

        BigDecimal maxFound = null;
        for (String line : lines) {
            Matcher matcher = AMOUNT_PATTERN.matcher(line);
            while (matcher.find()) {
                BigDecimal candidate = parseBigDecimal(matcher.group(1));
                if (candidate != null && (maxFound == null || candidate.compareTo(maxFound) > 0)) {
                    maxFound = candidate;
                }
            }
        }
        return maxFound;
    }

    private BigDecimal extractLastAmountFromLine(String line) {
        BigDecimal lastMatch = null;
        Matcher decimalMatcher = AMOUNT_PATTERN.matcher(line);
        while (decimalMatcher.find()) {
            BigDecimal candidate = parseBigDecimal(decimalMatcher.group(1));
            if (candidate != null) {
                lastMatch = candidate;
            }
        }
        if (lastMatch != null) {
            return lastMatch;
        }

        Matcher currencyIntMatcher = INTEGER_AFTER_CURRENCY.matcher(line);
        while (currencyIntMatcher.find()) {
            BigDecimal candidate = parseBigDecimal(currencyIntMatcher.group(1));
            if (candidate != null) {
                lastMatch = candidate;
            }
        }
        if (lastMatch != null) {
            return lastMatch;
        }

        Matcher trailing = TRAILING_PRICE_LINE.matcher(line);
        if (trailing.matches()) {
            return parseBigDecimal(trailing.group(2));
        }
        return null;
    }

    private BigDecimal parseBigDecimal(String raw) {
        try {
            return new BigDecimal(raw.replace(",", "")).setScale(2, RoundingMode.HALF_UP);
        } catch (NumberFormatException ex) {
            return null;
        }
    }
}