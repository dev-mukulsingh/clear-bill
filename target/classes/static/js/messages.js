/**
 * ClearBill Solutions Central Messages Dictionary
 * Clean, Professional English Language Dictionary
 * Tagline: Accurate Accounts, Honest Bills
 */
const MESSAGES = {
    appName: 'ClearBill',
    fullName: 'ClearBill Solutions',
    tagline: 'Accurate Accounts, Honest Bills',
    browserTitle: 'ClearBill Solutions | Smart Invoice and Billing Manager',
    greeting: 'Welcome!',
    welcomeSub: 'Comprehensive billing management and accounting overview',

    // Sidebar & Navigation Groups
    menuGroups: {
        main: 'Main Menu',
        analytics: 'Analytics',
        system: 'System'
    },
    nav: {
        dashboard: 'Dashboard',
        invoices: 'Invoices',
        customers: 'Customers',
        products: 'Products',
        reports: 'Reports',
        settings: 'Settings'
    },

    // Page Headings & Subtitles
    headings: {
        dashboard: 'Dashboard',
        dashboardSub: 'Real-time financial overview and business health',
        invoices: 'Invoice Management',
        invoicesSub: 'Manage, track, download, and send invoices to clients',
        newInvoice: 'Create New Invoice',
        editInvoice: 'Edit Invoice',
        duplicateInvoice: 'Duplicate Invoice',
        customers: 'Customer Directory',
        customersSub: 'Customer profiles, addresses, states, and GSTIN records',
        products: 'Products & Services',
        productsSub: 'Catalog items, services, HSN/SAC codes, and GST rates',
        reports: 'Business Reports',
        reportsSub: 'Tax collection, intra vs inter-state sales, and customer volume',
        settings: 'Business Settings',
        settingsSub: 'Business profile, registered GSTIN, state code, logo, and UPI setup'
    },

    // Action Buttons
    buttons: {
        newInvoice: 'Create Invoice',
        save: 'Save',
        saveAndDownload: 'Save & Download PDF',
        edit: 'Edit',
        delete: 'Delete',
        cancel: 'Cancel',
        duplicate: 'Duplicate',
        markPaid: 'Mark Paid',
        print: 'Print',
        downloadPdf: 'Download PDF',
        sendWhatsApp: 'Send on WhatsApp',
        filter: 'Apply Filter',
        clearFilters: 'Clear Filters',
        newCustomer: 'Add Customer',
        quickAddCustomer: '+ New',
        billCustomer: 'New Invoice',
        newProduct: 'Add Product',
        billProduct: 'Bill Item',
        updateSettings: 'Save Settings',
        downloadCsv: 'Export CSV',
        uploadLogo: 'Upload Logo',
        removeLogo: 'Remove Logo',
        searchPlaceholder: 'Search invoices, customers, products... (Ctrl + /)',
        addItem: '+ Add Line Item',
        pickProduct: 'Select from Catalog:',
        viewAllInvoices: 'View All Invoices'
    },

    // Toast Notifications & Alerts
    toasts: {
        invoiceCreated: 'Invoice created successfully!',
        invoiceUpdated: 'Invoice updated successfully!',
        invoiceDeleted: 'Invoice deleted successfully!',
        statusUpdated: 'Invoice status updated!',
        invoiceDuplicated: 'Draft populated from existing invoice. Review and save when ready.',
        customerSaved: 'Customer saved successfully!',
        customerDeleted: 'Customer deleted successfully!',
        productSaved: 'Product saved successfully!',
        productDeleted: 'Product deleted successfully!',
        settingsSaved: 'Settings updated successfully!',
        logoUploaded: 'Company logo uploaded successfully!',
        logoRemoved: 'Company logo removed.',
        error: 'Something went wrong. Please try again.',
        selectCustomer: 'Please select a customer.',
        itemRequired: 'At least one line item with description is required.',
        invalidDueDate: 'Due date cannot be earlier than the issue date.',
        invalidDiscount: 'Discount percentage must be between 0% and 100%.',
        invalidGstin: 'Please enter a valid 15-character GSTIN (e.g., 29ABCDE1234F1Z5).',
        missingPhone: 'Customer phone number not found. Please check profile.',
        revenueCsvDownloaded: 'Revenue chart CSV exported successfully!',
        taxCsvDownloaded: 'Tax and sales CSV exported successfully!',
        copied: 'Copied to clipboard!'
    },

    // Modal Confirmation Dialogs
    confirmations: {
        deleteTitle: 'Are you sure you want to delete?',
        deleteSubtitle: 'This action cannot be undone. Do you wish to continue?',
        discardChanges: 'You have unsaved invoice changes. Discard them and leave?'
    },

    // Empty States
    empty: {
        invoices: 'No invoices found. Create your first invoice!',
        filteredInvoices: 'No invoices match the selected status or search filter.',
        recentInvoices: 'No recent invoices found.',
        customers: 'No customers found. Add your first customer!',
        filteredCustomers: 'No customers match your search.',
        products: 'No products or services found. Add your first product!',
        filteredProducts: 'No products match the selected filter or search.',
        reports: 'No report data available for the selected filters.',
        noResults: 'No matching records found.'
    },

    // Helper Texts
    helpers: {
        overdueAlert: 'Invoice is overdue! Please follow up for payment settlement.',
        upiNote: 'Customers can scan this QR code using any UPI app to pay instantly.',
        gstIntraNote: 'Intra-state supply: CGST and SGST are divided equally.',
        gstInterNote: 'Inter-state supply: IGST applies to the full tax amount.',
        gstSupplyUnknown: 'Select a customer to automatically determine CGST+SGST vs IGST.'
    },

    // Table Headers
    tables: {
        invoiceNumber: 'Invoice #',
        customer: 'Customer',
        issueDate: 'Issue Date',
        dueDate: 'Due Date',
        status: 'Status',
        total: 'Total Amount',
        actions: 'Actions',
        hsn: 'HSN/SAC',
        unitPrice: 'Unit Price',
        qty: 'Quantity',
        gstRate: 'GST %',
        taxAmount: 'Tax Amount',
        lineTotal: 'Line Total',
        taxableValue: 'Taxable Value',
        cgst: 'CGST',
        sgst: 'SGST',
        igst: 'IGST',
        email: 'Email',
        phone: 'Phone',
        cityState: 'City, State',
        gstin: 'GSTIN'
    },

    // Invoice Status Labels
    status: {
        DRAFT: 'Draft',
        SENT: 'Sent',
        PAID: 'Paid',
        OVERDUE: 'Overdue'
    },

    // Template Display Names
    templates: {
        red: 'Red (Classic)',
        blue: 'Blue (Corporate)',
        green: 'Green (Sidebar)',
        orange: 'Orange (Modern)',
        black: 'Black (Minimal)'
    },

    // PDF Footer
    pdfFooter: 'Thank you for your business — ClearBill Solutions'
};

// Compatibility aliases
MESSAGES.english = MESSAGES;

if (typeof module !== 'undefined' && module.exports) {
    module.exports = MESSAGES;
}
