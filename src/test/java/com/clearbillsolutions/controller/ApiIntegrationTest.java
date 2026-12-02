package com.clearbillsolutions.controller;

import com.clearbillsolutions.dto.CustomerDTO;
import com.clearbillsolutions.dto.InvoiceDTO;
import com.clearbillsolutions.dto.InvoiceItemDTO;
import com.clearbillsolutions.entity.InvoiceStatus;
import com.clearbillsolutions.service.CustomerService;
import com.clearbillsolutions.service.InvoiceService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Base64;
import java.util.List;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("dev")
@Transactional
@DisplayName("REST API Integration Tests")
class ApiIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private CustomerService customerService;

    @Autowired
    private InvoiceService invoiceService;

    @Test
    @DisplayName("GET /api/invoices?status=OVERDUE should return invoices past due date that are unpaid")
    void testOverdueStatusFilteringMatchesEffectiveStatus() throws Exception {
        CustomerDTO customer = customerService.createCustomer(CustomerDTO.builder()
                .name("Overdue Filter Client")
                .email("overdue@client.in")
                .state("Karnataka")
                .build());

        InvoiceItemDTO item = InvoiceItemDTO.builder()
                .description("Consulting")
                .quantity(1)
                .unitPrice(new BigDecimal("500.00"))
                .taxRate(new BigDecimal("18.00"))
                .build();

        InvoiceDTO pastDueSent = invoiceService.createInvoice(InvoiceDTO.builder()
                .invoiceNumber("TEST-OVERDUE-01")
                .customerId(customer.getId())
                .issueDate(LocalDate.now().minusDays(20))
                .dueDate(LocalDate.now().minusDays(5))
                .status(InvoiceStatus.SENT)
                .items(List.of(item))
                .build());

        InvoiceDTO futureSent = invoiceService.createInvoice(InvoiceDTO.builder()
                .invoiceNumber("TEST-SENT-01")
                .customerId(customer.getId())
                .issueDate(LocalDate.now())
                .dueDate(LocalDate.now().plusDays(10))
                .status(InvoiceStatus.SENT)
                .items(List.of(item))
                .build());

        mockMvc.perform(get("/api/invoices").param("status", "OVERDUE"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].invoiceNumber", hasItem(pastDueSent.getInvoiceNumber())))
                .andExpect(jsonPath("$[*].invoiceNumber", not(hasItem(futureSent.getInvoiceNumber()))));

        mockMvc.perform(get("/api/invoices").param("status", "SENT"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].invoiceNumber", hasItem(futureSent.getInvoiceNumber())))
                .andExpect(jsonPath("$[*].invoiceNumber", not(hasItem(pastDueSent.getInvoiceNumber()))));
    }

    @Test
    @DisplayName("POST /api/invoices should reject due date earlier than issue date")
    void testDueDateBeforeIssueDateReturnsBadRequest() throws Exception {
        String body = """
                {
                  "customerId": 1,
                  "issueDate": "2026-12-10",
                  "dueDate": "2026-12-01",
                  "status": "DRAFT",
                  "items": [
                    { "description": "Test Item", "quantity": 1, "unitPrice": 100.00, "taxRate": 18.00 }
                  ]
                }
                """;

        mockMvc.perform(post("/api/invoices")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("Due date cannot be earlier than issue date")));
    }

    @Test
    @DisplayName("DELETE /api/customers/{id} should return 400 when customer has existing invoices")
    void testDeleteCustomerWithInvoicesReturnsBadRequest() throws Exception {
        mockMvc.perform(delete("/api/customers/1"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("existing invoice")));
    }

    @Test
    @DisplayName("POST /api/invoices/preview should render live HTML cleanly")
    void testLivePreviewEndpoint() throws Exception {
        String body = """
                {
                  "invoiceNumber": "INV-PREVIEW-01",
                  "customerId": 2,
                  "discountRate": 5,
                  "items": [
                    { "description": "Software Setup", "hsnCode": "998313", "quantity": 2, "unitPrice": 1000.00, "taxRate": 18.00 }
                  ]
                }
                """;

        mockMvc.perform(post("/api/invoices/preview")
                        .param("template", "green")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("INV-PREVIEW-01")))
                .andExpect(content().string(containsString("Inter-State")));
    }

    @Test
    @DisplayName("GET /api/dashboard/charts should return 6m, 12m, yearly and aligned status colors")
    void testDashboardChartsEndpoint() throws Exception {
        mockMvc.perform(get("/api/dashboard/charts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.monthlyLabels", hasSize(6)))
                .andExpect(jsonPath("$.monthly12Labels", hasSize(12)))
                .andExpect(jsonPath("$.yearlyLabels", hasSize(3)))
                .andExpect(jsonPath("$.statusColors[0]").value("#13DEB9"));
    }

    @Test
    @DisplayName("POST and DELETE /api/settings/logo should upload and clear company logo")
    void testUploadAndRemoveLogo() throws Exception {
        byte[] tinyPng = Base64.getDecoder().decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==");
        MockMultipartFile file = new MockMultipartFile("file", "logo.png", "image/png", tinyPng);

        mockMvc.perform(multipart("/api/settings/logo").file(file))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.logoUrl", startsWith("data:image/png;base64,")));

        mockMvc.perform(delete("/api/settings/logo"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.logoUrl").value(""));
    }
}
