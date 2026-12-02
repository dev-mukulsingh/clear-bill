package com.clearbillsolutions.service;

import com.clearbillsolutions.dto.InvoiceDTO;
import com.clearbillsolutions.dto.InvoiceItemDTO;
import com.clearbillsolutions.dto.TaxSummaryItemDTO;
import com.clearbillsolutions.entity.BusinessSettings;
import com.clearbillsolutions.entity.Customer;
import com.clearbillsolutions.entity.Invoice;
import com.clearbillsolutions.entity.InvoiceItem;
import com.clearbillsolutions.entity.InvoiceStatus;
import com.clearbillsolutions.entity.Product;
import com.clearbillsolutions.exception.BadRequestException;
import com.clearbillsolutions.exception.ResourceNotFoundException;
import com.clearbillsolutions.repository.CustomerRepository;
import com.clearbillsolutions.repository.InvoiceRepository;
import com.clearbillsolutions.repository.ProductRepository;
import com.clearbillsolutions.util.GstUtil;
import com.clearbillsolutions.util.IndianCurrencyUtil;
import com.clearbillsolutions.util.QrCodeUtil;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.Year;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class InvoiceService {

    private static final Set<String> VALID_TEMPLATES = Set.of(
            "red", "blue", "green", "orange", "black"
    );

    private final InvoiceRepository invoiceRepository;
    private final CustomerRepository customerRepository;
    private final ProductRepository productRepository;
    private final BusinessSettingsService settingsService;

    public InvoiceService(InvoiceRepository invoiceRepository,
                          CustomerRepository customerRepository,
                          ProductRepository productRepository,
                          BusinessSettingsService settingsService) {
        this.invoiceRepository = invoiceRepository;
        this.customerRepository = customerRepository;
        this.productRepository = productRepository;
        this.settingsService = settingsService;
    }

    public String sanitizeTemplateName(String templateName) {
        if (templateName == null || templateName.trim().isEmpty()) {
            return "red";
        }
        String clean = templateName.trim().toLowerCase().replace("_", "-");
        return VALID_TEMPLATES.contains(clean) ? clean : "red";
    }

    @Transactional(readOnly = true)
    public List<InvoiceDTO> getAllInvoices() {
        return invoiceRepository.findAllByOrderByCreatedAtDesc()
                .stream()
                .map(this::toDTO)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<InvoiceDTO> getInvoicesByStatus(InvoiceStatus status) {
        LocalDate today = LocalDate.now();
        return invoiceRepository.findAllByOrderByCreatedAtDesc()
                .stream()
                .filter(inv -> computeEffectiveStatus(inv, today) == status)
                .map(this::toDTO)
                .collect(Collectors.toList());
    }

    private InvoiceStatus computeEffectiveStatus(Invoice invoice, LocalDate today) {
        InvoiceStatus effective = invoice.getStatus() != null ? invoice.getStatus() : InvoiceStatus.DRAFT;
        if (effective != InvoiceStatus.PAID && invoice.getDueDate() != null && invoice.getDueDate().isBefore(today)) {
            return InvoiceStatus.OVERDUE;
        }
        return effective;
    }

    @Transactional(readOnly = true)
    public InvoiceDTO getInvoiceById(Long id) {
        Invoice invoice = invoiceRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Invoice not found with id: " + id));
        return toDTO(invoice);
    }

    @Transactional
    public InvoiceDTO createInvoice(InvoiceDTO dto) {
        Customer customer = customerRepository.findById(dto.getCustomerId())
                .orElseThrow(() -> new ResourceNotFoundException("Customer not found with id: " + dto.getCustomerId()));

        if (dto.getItems() == null || dto.getItems().isEmpty()) {
            throw new BadRequestException("Invoice must have at least one line item.");
        }

        LocalDate issueDate = dto.getIssueDate() != null ? dto.getIssueDate() : LocalDate.now();
        LocalDate dueDate = dto.getDueDate() != null ? dto.getDueDate() : LocalDate.now().plusDays(14);
        if (dueDate.isBefore(issueDate)) {
            throw new BadRequestException("Due date cannot be earlier than issue date.");
        }

        BigDecimal discountRate = dto.getDiscountRate() != null ? dto.getDiscountRate() : BigDecimal.ZERO;
        if (discountRate.compareTo(BigDecimal.ZERO) < 0 || discountRate.compareTo(BigDecimal.valueOf(100)) > 0) {
            throw new BadRequestException("Discount rate must be between 0% and 100%.");
        }

        boolean hasExplicitNumber = dto.getInvoiceNumber() != null
                && !dto.getInvoiceNumber().trim().isEmpty()
                && !"undefined".equalsIgnoreCase(dto.getInvoiceNumber().trim());

        String invoiceNumber = hasExplicitNumber
                ? dto.getInvoiceNumber().trim()
                : generateNextInvoiceNumber();

        if (invoiceRepository.existsByInvoiceNumber(invoiceNumber)) {
            if (hasExplicitNumber) {
                throw new BadRequestException("Invoice number already exists: " + invoiceNumber);
            }
            invoiceNumber = generateNextInvoiceNumber();
        }

        Invoice invoice = new Invoice();
        invoice.setInvoiceNumber(invoiceNumber);
        invoice.setCustomer(customer);
        invoice.setIssueDate(issueDate);
        invoice.setDueDate(dueDate);
        invoice.setStatus(dto.getStatus() != null ? dto.getStatus() : InvoiceStatus.DRAFT);
        invoice.setNotes(dto.getNotes());
        invoice.setTemplateName(sanitizeTemplateName(dto.getTemplateName()));
        invoice.setDiscountRate(discountRate);

        BusinessSettings settings = settingsService.getOrCreateSettings();
        populateAndCalculateItems(invoice, customer, settings, dto.getItems(), discountRate);

        Invoice saved = invoiceRepository.save(invoice);
        return toDTO(saved);
    }

    @Transactional
    public InvoiceDTO updateInvoice(Long id, InvoiceDTO dto) {
        Invoice invoice = invoiceRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Invoice not found with id: " + id));

        Customer customer = customerRepository.findById(dto.getCustomerId())
                .orElseThrow(() -> new ResourceNotFoundException("Customer not found with id: " + dto.getCustomerId()));

        if (dto.getItems() == null || dto.getItems().isEmpty()) {
            throw new BadRequestException("Invoice must have at least one line item.");
        }

        if (dto.getIssueDate() != null && dto.getDueDate() != null && dto.getDueDate().isBefore(dto.getIssueDate())) {
            throw new BadRequestException("Due date cannot be earlier than issue date.");
        }

        BigDecimal discountRate = dto.getDiscountRate() != null ? dto.getDiscountRate() : BigDecimal.ZERO;
        if (discountRate.compareTo(BigDecimal.ZERO) < 0 || discountRate.compareTo(BigDecimal.valueOf(100)) > 0) {
            throw new BadRequestException("Discount rate must be between 0% and 100%.");
        }

        if (dto.getInvoiceNumber() != null && !dto.getInvoiceNumber().trim().isEmpty() && !"undefined".equalsIgnoreCase(dto.getInvoiceNumber().trim())) {
            String newNumber = dto.getInvoiceNumber().trim();
            if (!newNumber.equalsIgnoreCase(invoice.getInvoiceNumber()) && invoiceRepository.existsByInvoiceNumber(newNumber)) {
                throw new BadRequestException("Invoice number already in use: " + newNumber);
            }
            invoice.setInvoiceNumber(newNumber);
        }

        invoice.setCustomer(customer);
        invoice.setIssueDate(dto.getIssueDate());
        invoice.setDueDate(dto.getDueDate());
        if (dto.getStatus() != null) {
            invoice.setStatus(dto.getStatus());
        }
        invoice.setNotes(dto.getNotes());
        if (dto.getTemplateName() != null && !dto.getTemplateName().trim().isEmpty()) {
            invoice.setTemplateName(sanitizeTemplateName(dto.getTemplateName()));
        }

        invoice.setDiscountRate(discountRate);

        BusinessSettings settings = settingsService.getOrCreateSettings();
        invoice.getItems().clear();
        populateAndCalculateItems(invoice, customer, settings, dto.getItems(), discountRate);

        Invoice updated = invoiceRepository.save(invoice);
        return toDTO(updated);
    }

    @Transactional
    public InvoiceDTO updateInvoiceStatus(Long id, InvoiceStatus status) {
        Invoice invoice = invoiceRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Invoice not found with id: " + id));
        invoice.setStatus(status);
        Invoice updated = invoiceRepository.save(invoice);
        return toDTO(updated);
    }

    @Transactional
    public void deleteInvoice(Long id) {
        if (!invoiceRepository.existsById(id)) {
            throw new ResourceNotFoundException("Invoice not found with id: " + id);
        }
        invoiceRepository.deleteById(id);
    }

    public synchronized String generateNextInvoiceNumber() {
        int year = Year.now().getValue();
        String prefix = "INV-" + year + "-";
        long maxSeq = invoiceRepository.findAll().stream()
                .map(Invoice::getInvoiceNumber)
                .filter(num -> num != null && num.startsWith(prefix))
                .map(num -> num.substring(prefix.length()))
                .filter(suffix -> suffix.matches("\\d+"))
                .mapToLong(Long::parseLong)
                .max()
                .orElse(0L);

        long nextSeq = Math.max(maxSeq + 1, invoiceRepository.count() + 1);
        String candidate = String.format("INV-%d-%04d", year, nextSeq);
        while (invoiceRepository.existsByInvoiceNumber(candidate)) {
            nextSeq++;
            candidate = String.format("INV-%d-%04d", year, nextSeq);
        }
        return candidate;
    }

    /**
     * Builds an enriched, fully calculated InvoiceDTO for live draft preview without persisting.
     */
    @Transactional(readOnly = true)
    public InvoiceDTO buildPreviewInvoiceDTO(InvoiceDTO dto) {
        return buildPreviewInvoiceDTO(dto, settingsService.getOrCreateSettings());
    }

    /**
     * Builds an enriched, fully calculated InvoiceDTO for live draft preview without persisting.
     */
    @Transactional(readOnly = true)
    public InvoiceDTO buildPreviewInvoiceDTO(InvoiceDTO dto, BusinessSettings settings) {
        if (dto.getCustomerId() != null) {
            customerRepository.findById(dto.getCustomerId()).ifPresent(customer -> {
                if (isBlank(dto.getCustomerName())) dto.setCustomerName(customer.getName());
                if (isBlank(dto.getCustomerEmail())) dto.setCustomerEmail(customer.getEmail());
                if (isBlank(dto.getCustomerPhone())) dto.setCustomerPhone(customer.getPhone());
                if (isBlank(dto.getCustomerAddress())) dto.setCustomerAddress(customer.getAddress());
                if (isBlank(dto.getCustomerCity())) dto.setCustomerCity(customer.getCity());
                if (isBlank(dto.getCustomerState())) dto.setCustomerState(customer.getState());
                if (isBlank(dto.getCustomerPostalCode())) dto.setCustomerPostalCode(customer.getPostalCode());
                if (isBlank(dto.getCustomerCountry())) dto.setCustomerCountry(customer.getCountry());
                if (isBlank(dto.getCustomerGstin())) dto.setCustomerGstin(customer.getGstin());
            });
        } else if (isBlank(dto.getCustomerName())) {
            dto.setCustomerName("Select a Customer");
        }

        if (isBlank(dto.getInvoiceNumber()) || "undefined".equalsIgnoreCase(dto.getInvoiceNumber().trim())) {
            dto.setInvoiceNumber("INV-DRAFT");
        }
        if (dto.getIssueDate() == null) {
            dto.setIssueDate(LocalDate.now());
        }
        if (dto.getDueDate() == null) {
            dto.setDueDate(dto.getIssueDate().plusDays(14));
        }
        if (dto.getStatus() == null) {
            dto.setStatus(InvoiceStatus.DRAFT);
        }

        boolean isIntra = GstUtil.isIntraState(settings.getState(), dto.getCustomerState());
        dto.setIsInterState(!isIntra);

        List<InvoiceItemDTO> items = dto.getItems() != null ? dto.getItems() : new ArrayList<>();
        BigDecimal subtotal = BigDecimal.ZERO;
        BigDecimal totalCgst = BigDecimal.ZERO;
        BigDecimal totalSgst = BigDecimal.ZERO;
        BigDecimal totalIgst = BigDecimal.ZERO;

        for (InvoiceItemDTO item : items) {
            calculateItemAmounts(item, isIntra);
            subtotal = subtotal.add(item.getLineTotal());
            totalCgst = totalCgst.add(item.getCgstAmount());
            totalSgst = totalSgst.add(item.getSgstAmount());
            totalIgst = totalIgst.add(item.getIgstAmount());
        }

        BigDecimal discountRate = dto.getDiscountRate() != null ? dto.getDiscountRate() : BigDecimal.ZERO;
        if (discountRate.compareTo(BigDecimal.ZERO) < 0) discountRate = BigDecimal.ZERO;
        if (discountRate.compareTo(BigDecimal.valueOf(100)) > 0) discountRate = BigDecimal.valueOf(100);

        BigDecimal discountAmount = subtotal.multiply(discountRate).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
        BigDecimal totalTax = totalCgst.add(totalSgst).add(totalIgst);
        BigDecimal totalAmount = subtotal.subtract(discountAmount).add(totalTax);

        dto.setItems(items);
        dto.setSubtotal(subtotal.setScale(2, RoundingMode.HALF_UP));
        dto.setCgstAmount(totalCgst.setScale(2, RoundingMode.HALF_UP));
        dto.setSgstAmount(totalSgst.setScale(2, RoundingMode.HALF_UP));
        dto.setIgstAmount(totalIgst.setScale(2, RoundingMode.HALF_UP));
        dto.setTaxAmount(totalTax.setScale(2, RoundingMode.HALF_UP));
        dto.setDiscountRate(discountRate.setScale(2, RoundingMode.HALF_UP));
        dto.setDiscountAmount(discountAmount.setScale(2, RoundingMode.HALF_UP));
        dto.setTotalAmount(totalAmount.setScale(2, RoundingMode.HALF_UP));
        dto.setTaxSummary(buildTaxSummary(items, !isIntra));
        applyFormattingAndQr(dto, settings);

        return dto;
    }

    private void calculateItemAmounts(InvoiceItemDTO item, boolean isIntra) {
        int qty = item.getQuantity() != null ? Math.max(1, item.getQuantity()) : 1;
        BigDecimal price = item.getUnitPrice() != null && item.getUnitPrice().compareTo(BigDecimal.ZERO) >= 0
                ? item.getUnitPrice().setScale(2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        BigDecimal lineTotal = price.multiply(BigDecimal.valueOf(qty)).setScale(2, RoundingMode.HALF_UP);
        BigDecimal taxRate = item.getTaxRate() != null && item.getTaxRate().compareTo(BigDecimal.ZERO) >= 0
                ? item.getTaxRate()
                : BigDecimal.ZERO;
        BigDecimal itemTax = lineTotal.multiply(taxRate).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);

        BigDecimal cgst = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        BigDecimal sgst = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        BigDecimal igst = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);

        if (isIntra) {
            cgst = itemTax.divide(BigDecimal.valueOf(2), 2, RoundingMode.HALF_UP);
            sgst = itemTax.subtract(cgst);
        } else {
            igst = itemTax;
        }

        item.setQuantity(qty);
        item.setUnitPrice(price);
        item.setTaxRate(taxRate);
        item.setTaxAmount(itemTax);
        item.setCgstAmount(cgst);
        item.setSgstAmount(sgst);
        item.setIgstAmount(igst);
        item.setLineTotal(lineTotal);
    }

    private boolean isBlank(String val) {
        return val == null || val.trim().isEmpty();
    }

    private void populateAndCalculateItems(Invoice invoice, Customer customer, BusinessSettings settings,
                                           List<InvoiceItemDTO> itemDTOs, BigDecimal discountRate) {
        boolean isIntra = GstUtil.isIntraState(settings.getState(), customer.getState());
        invoice.setIsInterState(!isIntra);

        BigDecimal subtotal = BigDecimal.ZERO;
        BigDecimal totalCgst = BigDecimal.ZERO;
        BigDecimal totalSgst = BigDecimal.ZERO;
        BigDecimal totalIgst = BigDecimal.ZERO;

        for (InvoiceItemDTO itemDTO : itemDTOs) {
            calculateItemAmounts(itemDTO, isIntra);

            subtotal = subtotal.add(itemDTO.getLineTotal());
            totalCgst = totalCgst.add(itemDTO.getCgstAmount());
            totalSgst = totalSgst.add(itemDTO.getSgstAmount());
            totalIgst = totalIgst.add(itemDTO.getIgstAmount());

            Product product = null;
            if (itemDTO.getProductId() != null) {
                product = productRepository.findById(itemDTO.getProductId()).orElse(null);
            }

            String hsn = itemDTO.getHsnCode();
            if (isBlank(hsn) && product != null) {
                hsn = product.getHsnCode();
            }

            InvoiceItem item = InvoiceItem.builder()
                    .description(itemDTO.getDescription().trim())
                    .hsnCode(hsn)
                    .quantity(itemDTO.getQuantity())
                    .unitPrice(itemDTO.getUnitPrice())
                    .taxRate(itemDTO.getTaxRate())
                    .taxAmount(itemDTO.getTaxAmount())
                    .cgstAmount(itemDTO.getCgstAmount())
                    .sgstAmount(itemDTO.getSgstAmount())
                    .igstAmount(itemDTO.getIgstAmount())
                    .lineTotal(itemDTO.getLineTotal())
                    .product(product)
                    .build();

            invoice.addItem(item);
        }

        BigDecimal discountAmount = subtotal.multiply(discountRate)
                .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
        BigDecimal taxAmount = totalCgst.add(totalSgst).add(totalIgst);
        BigDecimal totalAmount = subtotal.subtract(discountAmount).add(taxAmount);

        invoice.setSubtotal(subtotal.setScale(2, RoundingMode.HALF_UP));
        invoice.setDiscountAmount(discountAmount.setScale(2, RoundingMode.HALF_UP));
        invoice.setCgstAmount(totalCgst.setScale(2, RoundingMode.HALF_UP));
        invoice.setSgstAmount(totalSgst.setScale(2, RoundingMode.HALF_UP));
        invoice.setIgstAmount(totalIgst.setScale(2, RoundingMode.HALF_UP));
        invoice.setTaxAmount(taxAmount.setScale(2, RoundingMode.HALF_UP));
        invoice.setTotalAmount(totalAmount.setScale(2, RoundingMode.HALF_UP));
    }

    public InvoiceDTO toDTO(Invoice invoice) {
        Customer c = invoice.getCustomer();
        BusinessSettings settings = settingsService.getOrCreateSettings();

        boolean isInter = Boolean.TRUE.equals(invoice.getIsInterState());

        List<InvoiceItemDTO> itemDTOs = invoice.getItems().stream()
                .map(item -> {
                    BigDecimal tax = item.getTaxAmount() != null ? item.getTaxAmount() : BigDecimal.ZERO;
                    BigDecimal cgst = item.getCgstAmount() != null ? item.getCgstAmount() : (isInter ? BigDecimal.ZERO : tax.divide(BigDecimal.valueOf(2), 2, RoundingMode.HALF_UP));
                    BigDecimal sgst = item.getSgstAmount() != null ? item.getSgstAmount() : (isInter ? BigDecimal.ZERO : tax.subtract(cgst));
                    BigDecimal igst = item.getIgstAmount() != null ? item.getIgstAmount() : (isInter ? tax : BigDecimal.ZERO);

                    return InvoiceItemDTO.builder()
                            .id(item.getId())
                            .productId(item.getProduct() != null ? item.getProduct().getId() : null)
                            .description(item.getDescription())
                            .hsnCode(item.getHsnCode())
                            .quantity(item.getQuantity())
                            .unitPrice(item.getUnitPrice())
                            .taxRate(item.getTaxRate())
                            .taxAmount(tax)
                            .cgstAmount(cgst)
                            .sgstAmount(sgst)
                            .igstAmount(igst)
                            .lineTotal(item.getLineTotal())
                            .build();
                })
                .collect(Collectors.toList());

        // Automatically mark as OVERDUE if overdue and not paid
        InvoiceStatus effectiveStatus = computeEffectiveStatus(invoice, LocalDate.now());

        List<TaxSummaryItemDTO> taxSummary = buildTaxSummary(itemDTOs, isInter);

        InvoiceDTO dto = InvoiceDTO.builder()
                .id(invoice.getId())
                .invoiceNumber(invoice.getInvoiceNumber())
                .customerId(c.getId())
                .customerName(c.getName())
                .customerEmail(c.getEmail())
                .customerPhone(c.getPhone())
                .customerAddress(c.getAddress())
                .customerCity(c.getCity())
                .customerState(c.getState())
                .customerPostalCode(c.getPostalCode())
                .customerCountry(c.getCountry())
                .customerGstin(c.getGstin())
                .issueDate(invoice.getIssueDate())
                .dueDate(invoice.getDueDate())
                .status(effectiveStatus)
                .subtotal(invoice.getSubtotal())
                .taxAmount(invoice.getTaxAmount())
                .cgstAmount(invoice.getCgstAmount() != null ? invoice.getCgstAmount() : (isInter ? BigDecimal.ZERO : invoice.getTaxAmount().divide(BigDecimal.valueOf(2), 2, RoundingMode.HALF_UP)))
                .sgstAmount(invoice.getSgstAmount() != null ? invoice.getSgstAmount() : (isInter ? BigDecimal.ZERO : invoice.getTaxAmount().subtract(invoice.getTaxAmount().divide(BigDecimal.valueOf(2), 2, RoundingMode.HALF_UP))))
                .igstAmount(invoice.getIgstAmount() != null ? invoice.getIgstAmount() : (isInter ? invoice.getTaxAmount() : BigDecimal.ZERO))
                .isInterState(isInter)
                .discountRate(invoice.getDiscountRate())
                .discountAmount(invoice.getDiscountAmount())
                .totalAmount(invoice.getTotalAmount())
                .notes(invoice.getNotes())
                .templateName(sanitizeTemplateName(invoice.getTemplateName()))
                .items(itemDTOs)
                .taxSummary(taxSummary)
                .createdAt(invoice.getCreatedAt())
                .updatedAt(invoice.getUpdatedAt())
                .build();

        applyFormattingAndQr(dto, settings);
        return dto;
    }

    private List<TaxSummaryItemDTO> buildTaxSummary(List<InvoiceItemDTO> itemDTOs, boolean isInter) {
        Map<BigDecimal, List<InvoiceItemDTO>> byRate = itemDTOs.stream()
                .collect(Collectors.groupingBy(item -> item.getTaxRate() != null ? item.getTaxRate() : BigDecimal.ZERO));

        List<TaxSummaryItemDTO> taxSummary = new ArrayList<>();
        byRate.entrySet().stream()
                .sorted(Map.Entry.comparingByKey())
                .forEach(entry -> {
                    BigDecimal rate = entry.getKey();
                    BigDecimal taxable = entry.getValue().stream()
                            .map(InvoiceItemDTO::getLineTotal)
                            .reduce(BigDecimal.ZERO, BigDecimal::add);
                    BigDecimal cgst = entry.getValue().stream()
                            .map(InvoiceItemDTO::getCgstAmount)
                            .reduce(BigDecimal.ZERO, BigDecimal::add);
                    BigDecimal sgst = entry.getValue().stream()
                            .map(InvoiceItemDTO::getSgstAmount)
                            .reduce(BigDecimal.ZERO, BigDecimal::add);
                    BigDecimal igst = entry.getValue().stream()
                            .map(InvoiceItemDTO::getIgstAmount)
                            .reduce(BigDecimal.ZERO, BigDecimal::add);
                    BigDecimal totalTax = cgst.add(sgst).add(igst);
                    BigDecimal halfRate = rate.divide(BigDecimal.valueOf(2), 2, RoundingMode.HALF_UP);

                    taxSummary.add(TaxSummaryItemDTO.builder()
                            .gstRate(rate)
                            .taxableAmount(taxable)
                            .cgstRate(isInter ? BigDecimal.ZERO : halfRate)
                            .cgstAmount(cgst)
                            .sgstRate(isInter ? BigDecimal.ZERO : halfRate)
                            .sgstAmount(sgst)
                            .igstRate(isInter ? rate : BigDecimal.ZERO)
                            .igstAmount(igst)
                            .totalTax(totalTax)
                            .build());
                });
        return taxSummary;
    }

    private void applyFormattingAndQr(InvoiceDTO dto, BusinessSettings settings) {
        dto.setAmountInWords(IndianCurrencyUtil.toWords(dto.getTotalAmount()));
        dto.setFormattedTotal(IndianCurrencyUtil.format(dto.getTotalAmount()));
        dto.setFormattedSubtotal(IndianCurrencyUtil.format(dto.getSubtotal()));
        dto.setFormattedTaxAmount(IndianCurrencyUtil.format(dto.getTaxAmount()));
        dto.setFormattedDiscountAmount(IndianCurrencyUtil.format(dto.getDiscountAmount()));

        if (settings.getUpiId() != null && !settings.getUpiId().trim().isEmpty()) {
            String payee = settings.getPayeeName() != null && !settings.getPayeeName().trim().isEmpty()
                    ? settings.getPayeeName()
                    : settings.getCompanyName();
            String upiUrl = QrCodeUtil.buildUpiUrl(settings.getUpiId(), payee, dto.getTotalAmount(), dto.getInvoiceNumber());
            dto.setUpiPaymentUrl(upiUrl);
            dto.setUpiQrCodeBase64(QrCodeUtil.generateQrBase64(upiUrl, 200, 200));
        } else {
            dto.setUpiPaymentUrl(null);
            dto.setUpiQrCodeBase64(null);
        }
    }
}
