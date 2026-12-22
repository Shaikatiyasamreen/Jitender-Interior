const assert = require("node:assert/strict");
const { after, test } = require("node:test");

process.env.ADMIN_API_KEY = "test-key-for-inquiry-api-1234567890";

const { app, validateInquiry } = require("../server");
const server = app.listen(0);
const baseUrl = `http://127.0.0.1:${server.address().port}`;

function validInquiry(overrides = {}) {
    return {
        name: "Alex Sample",
        phone: "9876543210",
        email: "alex@example.com",
        service: "carpentry",
        location: "Bengaluru",
        message: "Please call about a wardrobe repair.",
        ...overrides
    };
}

after(() => new Promise((resolve, reject) => {
    server.close((error) => {
        if (error) {
            reject(error);
        } else {
            resolve();
        }
    });
}));

test("validates and trims a new inquiry", () => {
    const result = validateInquiry({
        ...validInquiry(),
        name: "  Alex Sample  ",
        phone: " +91 98765-43210 ",
        location: " Bengaluru ",
        message: "  Please call about a wardrobe repair.  "
    });

    assert.equal(result.error, undefined);
    assert.equal(result.inquiry.name, "Alex Sample");
    assert.equal(result.inquiry.phone, "+919876543210");
    assert.equal(result.inquiry.location, "Bengaluru");
    assert.equal(result.inquiry.message, "Please call about a wardrobe repair.");
});

test("accepts valid Indian phone formats and optional email and message", () => {
    for (const phone of ["9876543210", "+91 98765-43210", "09876543210", "+91-09876543210"]) {
        const result = validateInquiry(validInquiry({ phone }));
        assert.equal(result.error, undefined, `${phone} should be accepted`);
        assert.equal(result.inquiry.phone, "+919876543210");
    }

    const result = validateInquiry(validInquiry({
        phone: "9876543210",
        email: "   ",
        message: "  "
    }));
    assert.equal(result.error, undefined);
    assert.equal(result.inquiry.email, "");
    assert.equal(result.inquiry.message, "");
});

test("accepts every service offered by the website", () => {
    const services = [
        "canteen-setup",
        "modular-kitchen",
        "smart-interiors",
        "carpentry",
        "painting",
        "tiles",
        "electrical"
    ];

    for (const service of services) {
        const result = validateInquiry(validInquiry({ service }));

        assert.equal(result.error, undefined, `${service} should be accepted`);
    }
});

test("rejects names that are blank, too short, too long, or contain other characters", () => {
    for (const name of ["", "  ", "A", "Alex2", "Alex@", "A".repeat(61)]) {
        const result = validateInquiry(validInquiry({ name }));
        assert.match(result.error, /name/i, `${JSON.stringify(name)} should be rejected`);
    }
});

test("rejects invalid and repeated Indian phone numbers", () => {
    const invalidPhones = [
        "",
        "1234567890",
        "5000000000",
        "123456789",
        "19876543210",
        ...Array.from({ length: 10 }, (_, digit) => String(digit).repeat(10))
    ];

    for (const phone of invalidPhones) {
        const result = validateInquiry(validInquiry({ phone }));
        assert.match(result.error, /indian phone/i, `${phone} should be rejected`);
    }
});

test("validates optional email and location fields and message length", () => {
    for (const email of ["person@example.c", "person @example.com", "person@example.com extra"]) {
        const result = validateInquiry(validInquiry({ email }));
        assert.match(result.error, /email/i, `${email} should be rejected`);
    }

    for (const location of ["", "  ", "AB"]) {
        const result = validateInquiry(validInquiry({ location }));
        assert.match(result.error, /location/i, `${JSON.stringify(location)} should be rejected`);
    }

    for (const message of ["x".repeat(501), " ".repeat(501)]) {
        const messageResult = validateInquiry(validInquiry({ message }));
        assert.match(messageResult.error, /500 characters/i);
    }
});

test("rejects services that are not in the inquiry dropdown", () => {
    const result = validateInquiry(validInquiry({ service: "other" }));

    assert.match(result.error, /listed services/i);
});

test("admin inquiry list requires the configured API key", async () => {
    const response = await fetch(`${baseUrl}/api/inquiries`);
    const result = await response.json();

    assert.equal(response.status, 401);
    assert.match(result.error, /admin api key/i);
});

test("invalid inquiry requests are rejected before reaching the database", async () => {
    const response = await fetch(`${baseUrl}/api/inquiries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Alex" })
    });
    const result = await response.json();

    assert.equal(response.status, 400);
    assert.match(result.error, /phone number/i);
});

test("admin cannot set an unsupported inquiry status", async () => {
    const response = await fetch(`${baseUrl}/api/inquiries/1`, {
        method: "PATCH",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${process.env.ADMIN_API_KEY}`
        },
        body: JSON.stringify({ status: "Open" })
    });
    const result = await response.json();

    assert.equal(response.status, 400);
    assert.match(result.error, /status must be/i);
});
