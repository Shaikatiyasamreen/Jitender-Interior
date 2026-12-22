const assert = require("node:assert/strict");
const { after, test } = require("node:test");

process.env.ADMIN_API_KEY = "test-key-for-inquiry-api-1234567890";

const { app, validateInquiry } = require("../server");
const server = app.listen(0);
const baseUrl = `http://127.0.0.1:${server.address().port}`;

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
        name: "  Alex Sample  ",
        phone: "+91 98765 43210",
        email: "alex@example.com",
        service: "carpentry",
        location: "Bengaluru",
        message: "  Please call about a wardrobe repair.  "
    });

    assert.equal(result.error, undefined);
    assert.equal(result.inquiry.name, "Alex Sample");
    assert.equal(result.inquiry.message, "Please call about a wardrobe repair.");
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
        const result = validateInquiry({
            name: "Alex Sample",
            phone: "+91 98765 43210",
            service,
            message: "Please contact me about this service."
        });

        assert.equal(result.error, undefined, `${service} should be accepted`);
    }
});

test("rejects invalid contact data and services", () => {
    const result = validateInquiry({
        name: "Alex",
        phone: "call me",
        email: "not-an-email",
        service: "unknown",
        message: "Hello"
    });

    assert.match(result.error, /phone number/i);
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
