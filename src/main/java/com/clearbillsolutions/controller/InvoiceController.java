package com.clearbillsolutions.controller;

import com.clearbillsolutions.dto.BusinessSettingsDTO;
import com.clearbillsolutions.dto.InvoiceDTO;
import com.clearbillsolutions.entity.InvoiceStatus;
import com.clearbillsolutions.service.BusinessSettingsService;
import com.clearbillsolutions.service.InvoiceService;
import com.clearbillsolutions.service.PdfService;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/invoices")
public class InvoiceController {

    private final InvoiceService invoiceService;
    private final BusinessSettingsService settingsService;
    private final PdfService pdfService;

    public InvoiceController(InvoiceService invoiceService,
                             BusinessSettingsService settingsService,
                             PdfService pdfService) {
        this.invoiceService = invoiceService;
        this.settingsService = settingsService;
        this.pdfService = pdfService;
    }

    @GetMapping
    public ResponseEntity<List<InvoiceDTO>> getAllInvoices(
            @RequestParam(value = "status", required = false) InvoiceStatus status) {
        if (status != null) {
            return ResponseEntity.ok(invoiceService.getInvoicesByStatus(status));
        }
        return ResponseEntity.ok(invoiceService.getAllInvoices());
    }

    @GetMapping("/{id}")
    public ResponseEntity<InvoiceDTO> getInvoiceById(@PathVariable Long id) {
        return ResponseEntity.ok(invoiceService.getInvoiceById(id));
    }

    @GetMapping("/next-number")
    public ResponseEntity<Map<String, String>> getNextInvoiceNumber() {
        String nextNumber = invoiceService.generateNextInvoiceNumber();
        return ResponseEntity.ok(Map.of(
                "invoiceNumber", nextNumber,
                "nextInvoiceNumber", nextNumber
        ));
    }

    @PostMapping
    public ResponseEntity<InvoiceDTO> createInvoice(@Valid @RequestBody InvoiceDTO dto) {
        InvoiceDTO created = invoiceService.createInvoice(dto);
        return new ResponseEntity<>(created, HttpStatus.CREATED);
    }

    @PutMapping("/{id}")
    public ResponseEntity<InvoiceDTO> updateInvoice(@PathVariable Long id, @Valid @RequestBody InvoiceDTO dto) {
        return ResponseEntity.ok(invoiceService.updateInvoice(id, dto));
    }

    @PatchMapping("/{id}/status")
    public ResponseEntity<InvoiceDTO> updateInvoiceStatus(
            @PathVariable Long id,
            @RequestParam("status") InvoiceStatus status) {
        return ResponseEntity.ok(invoiceService.updateInvoiceStatus(id, status));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteInvoice(@PathVariable Long id) {
        invoiceService.deleteInvoice(id);
        return ResponseEntity.noContent().build();
    }

    /**
     * Download invoice as PDF formatted according to the specified template.
     */
    @GetMapping("/{id}/pdf")
    public ResponseEntity<byte[]> downloadInvoicePdf(
            @PathVariable Long id,
            @RequestParam(value = "template", required = false) String template) {
        InvoiceDTO invoice = invoiceService.getInvoiceById(id);
        BusinessSettingsDTO settings = settingsService.getSettings();

        String selectedTemplate = (template != null && !template.trim().isEmpty())
                ? template
                : invoice.getTemplateName();

        byte[] pdfBytes = pdfService.generatePdf(invoice, settings, selectedTemplate);

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        String filename = "invoice-" + invoice.getInvoiceNumber() + ".pdf";
        headers.setContentDispositionFormData("attachment", filename);
        headers.setCacheControl("must-revalidate, post-check=0, pre-check=0");

        return new ResponseEntity<>(pdfBytes, headers, HttpStatus.OK);
    }

    /**
     * Preview saved invoice HTML directly in the browser / iframe.
     */
    @GetMapping(value = "/{id}/preview", produces = MediaType.TEXT_HTML_VALUE)
    public ResponseEntity<String> previewSavedInvoice(
            @PathVariable Long id,
            @RequestParam(value = "template", required = false) String template) {
        InvoiceDTO invoice = invoiceService.getInvoiceById(id);
        BusinessSettingsDTO settings = settingsService.getSettings();

        String selectedTemplate = (template != null && !template.trim().isEmpty())
                ? template
                : invoice.getTemplateName();

        String html = pdfService.renderInvoiceHtml(invoice, settings, selectedTemplate);
        return ResponseEntity.ok(html);
    }

    /**
     * Live preview endpoint: renders unsaved/editing invoice data immediately.
     */
    @PostMapping(value = "/preview", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.TEXT_HTML_VALUE)
    public ResponseEntity<String> previewDraftInvoice(
            @RequestBody InvoiceDTO dto,
            @RequestParam(value = "template", required = false) String template) {
        BusinessSettingsDTO settings = settingsService.getSettings();
        InvoiceDTO enriched = invoiceService.buildPreviewInvoiceDTO(dto);

        String selectedTemplate = (template != null && !template.trim().isEmpty())
                ? template
                : (enriched.getTemplateName() != null ? enriched.getTemplateName() : "red");

        String html = pdfService.renderInvoiceHtml(enriched, settings, selectedTemplate);
        return ResponseEntity.ok(html);
    }
}
