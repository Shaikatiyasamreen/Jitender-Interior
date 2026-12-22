const WHATSAPP_NUMBER = '919620474787';

// Mobile navigation menu
const menuButton = document.querySelector(".menu-toggle");
const siteNav = document.querySelector(".site-nav");

if (menuButton && siteNav) {
    menuButton.addEventListener("click", () => {
        const isOpen = siteNav.classList.toggle("open");
        menuButton.setAttribute("aria-expanded", String(isOpen));
    });

    siteNav.querySelectorAll("a").forEach((link) => {
        link.addEventListener("click", () => {
            siteNav.classList.remove("open");
            menuButton.setAttribute("aria-expanded", "false");
        });
    });
}

// Keep service links on the services page connected to the quote form.
const serviceSelect = document.querySelector("#service");
const requestedService = new URLSearchParams(window.location.search).get("service");

if (serviceSelect && requestedService) {
    const matchingOption = [...serviceSelect.options].find((option) => option.value === requestedService);
    if (matchingOption) {
        serviceSelect.value = requestedService;
    }
}

// Open WhatsApp first, then save the inquiry when the API is available.
const inquiryForm = document.querySelector("#inquiry-form");

if (inquiryForm) {
    const inquiryStatus = document.querySelector("#inquiry-status");
    const whatsappRetry = document.querySelector("#whatsapp-retry");

    inquiryForm.addEventListener("submit", (event) => {
        event.preventDefault();

        const inquiry = Object.fromEntries(new FormData(inquiryForm).entries());
        const serviceLabel = serviceSelect.selectedOptions[0].textContent;
        const whatsappMessage = [
            "Hello! I would like to inquire about a service:",
            `Name: ${inquiry.name}`,
            `Phone: ${inquiry.phone}`,
            `Email: ${inquiry.email || "Not provided"}`,
            `Service: ${serviceLabel}`,
            `Location: ${inquiry.location || "Not provided"}`,
            `Details: ${inquiry.message}`
        ].join("\n");
        const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(whatsappMessage)}`;
        const whatsappWindow = window.open(whatsappUrl, "_blank");

        whatsappRetry.href = whatsappUrl;
        whatsappRetry.hidden = false;
        inquiryStatus.textContent = whatsappWindow
            ? "Your message is ready. WhatsApp should open in a new tab."
            : "Your message is ready. If WhatsApp did not open, use the button below.";
        inquiryStatus.className = "form-status success";

        void (async () => {
            try {
                await fetch("/api/inquiries", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(inquiry)
                });
            } catch (error) {
                // WhatsApp is the primary inquiry channel; saving is best-effort.
            }
        })();
    });
}

// Admin API key stays in memory and is not saved in the browser.
const adminForm = document.querySelector("#admin-access-form");

if (adminForm) {
    const adminKeyInput = document.querySelector("#admin-key");
    const adminStatus = document.querySelector("#admin-status");
    const inquiryList = document.querySelector("#inquiry-list");
    const logoutButton = document.querySelector("#admin-logout");
    const statuses = ["Pending", "Contacted", "Completed"];
    const serviceLabels = {
        "canteen-setup": "Canteen Setup & Interiors",
        "modular-kitchen": "Modular Kitchen",
        "smart-interiors": "Voice Control Smart Interiors",
        carpentry: "Carpenter Works",
        painting: "Painting",
        tiles: "Tiles & Flooring",
        electrical: "Electrical Works",
        other: "Other"
    };
    let adminApiKey = "";

    function setAdminStatus(message, type) {
        adminStatus.textContent = message;
        adminStatus.className = `form-status${type ? ` ${type}` : ""}`;
    }

    function addCell(row, value) {
        const cell = document.createElement("td");
        cell.textContent = value || "—";
        row.appendChild(cell);
        return cell;
    }

    async function loadInquiries() {
        setAdminStatus("Loading inquiries...", "");
        const response = await fetch("/api/inquiries", {
            headers: { Authorization: `Bearer ${adminApiKey}` },
            cache: "no-store"
        });
        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || "Could not load inquiries.");
        }

        inquiryList.replaceChildren();

        if (result.inquiries.length === 0) {
            const row = document.createElement("tr");
            const cell = document.createElement("td");
            cell.colSpan = 8;
            cell.className = "empty-state";
            cell.textContent = "There are no inquiries yet.";
            row.appendChild(cell);
            inquiryList.appendChild(row);
        } else {
            result.inquiries.forEach((inquiry) => {
                const row = document.createElement("tr");
                addCell(row, inquiry.name);
                addCell(row, inquiry.phone);
                addCell(row, inquiry.email);
                addCell(row, serviceLabels[inquiry.service] || inquiry.service);
                addCell(row, inquiry.location);
                addCell(row, inquiry.message);
                addCell(row, new Date(inquiry.created_at).toLocaleString());

                const statusCell = document.createElement("td");
                const controls = document.createElement("div");
                controls.className = "status-controls";

                const statusSelect = document.createElement("select");
                statusSelect.setAttribute("aria-label", `Status for inquiry ${inquiry.id}`);
                statuses.forEach((status) => {
                    const option = document.createElement("option");
                    option.value = status;
                    option.textContent = status;
                    option.selected = status === inquiry.status;
                    statusSelect.appendChild(option);
                });

                const updateButton = document.createElement("button");
                updateButton.type = "button";
                updateButton.textContent = "Update status";
                updateButton.addEventListener("click", async () => {
                    updateButton.disabled = true;

                    try {
                        const response = await fetch(`/api/inquiries/${encodeURIComponent(inquiry.id)}`, {
                            method: "PATCH",
                            headers: {
                                "Content-Type": "application/json",
                                Authorization: `Bearer ${adminApiKey}`
                            },
                            body: JSON.stringify({ status: statusSelect.value })
                        });
                        const result = await response.json();

                        if (!response.ok) {
                            throw new Error(result.error || "Could not update the inquiry.");
                        }

                        setAdminStatus(`Inquiry #${inquiry.id} status updated to ${result.status}.`, "success");
                        await loadInquiries();
                    } catch (error) {
                        setAdminStatus(error.message || "A connection error occurred.", "error");
                    } finally {
                        updateButton.disabled = false;
                    }
                });

                controls.append(statusSelect, updateButton);
                statusCell.appendChild(controls);
                row.appendChild(statusCell);
                inquiryList.appendChild(row);
            });
        }

        logoutButton.hidden = false;
        const inquiryWord = result.inquiries.length === 1 ? "inquiry" : "inquiries";
        setAdminStatus(`${result.inquiries.length} ${inquiryWord} loaded.`, "success");
    }

    adminForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        adminApiKey = adminKeyInput.value.trim();

        try {
            await loadInquiries();
        } catch (error) {
            setAdminStatus(error.message || "A connection error occurred.", "error");
        }
    });

    logoutButton.addEventListener("click", () => {
        adminApiKey = "";
        adminKeyInput.value = "";
        logoutButton.hidden = true;
        inquiryList.replaceChildren();
        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.colSpan = 8;
        cell.className = "empty-state";
        cell.textContent = "Load inquiries to see requests here.";
        row.appendChild(cell);
        inquiryList.appendChild(row);
        setAdminStatus("Admin access cleared. Enter your key to load inquiries.", "");
    });
}
