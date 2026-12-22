require("dotenv").config();

const path = require("path");
const { timingSafeEqual } = require("crypto");
const cors = require("cors");
const express = require("express");
const mysql = require("mysql2/promise");

const app = express();
const allowedServices = new Set([
    "canteen-setup",
    "modular-kitchen",
    "smart-interiors",
    "carpentry",
    "painting",
    "tiles",
    "electrical"
]);
const allowedStatuses = new Set(["Pending", "Contacted", "Completed"]);
let pool;

app.disable("x-powered-by");
app.use(cors({
    origin: process.env.CORS_ORIGIN || `http://localhost:${process.env.PORT || 3000}`,
    methods: ["GET", "POST", "PATCH"],
    allowedHeaders: ["Content-Type", "Authorization"]
}));
app.use(express.json({ limit: "10kb" }));

function getDatabasePool() {
    if (!pool) {
        pool = mysql.createPool({
            host: process.env.DB_HOST,
            user: process.env.DB_USER,
            password: process.env.DB_PASSWORD || "",
            database: process.env.DB_NAME,
            waitForConnections: true,
            connectionLimit: 10,
            queueLimit: 0
        });
    }

    return pool;
}

function requireConfiguration() {
    const missingValues = ["DB_HOST", "DB_USER", "DB_NAME", "ADMIN_API_KEY"]
        .filter((name) => !process.env[name]);

    if (missingValues.length > 0) {
        throw new Error(`Missing required .env settings: ${missingValues.join(", ")}`);
    }

    if (process.env.ADMIN_API_KEY.length < 32 || process.env.ADMIN_API_KEY.startsWith("replace")) {
        throw new Error("Set ADMIN_API_KEY to a unique value at least 32 characters long.");
    }

    const port = Number(process.env.PORT || 3000);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error("PORT must be a valid port number between 1 and 65535.");
    }

    return port;
}

function requireAdmin(req, res, next) {
    const expectedKey = process.env.ADMIN_API_KEY;
    const authorization = req.get("authorization") || "";
    const suppliedKey = authorization.startsWith("Bearer ")
        ? authorization.slice("Bearer ".length)
        : "";

    if (!expectedKey) {
        return res.status(503).json({ error: "Admin access is not configured on the server." });
    }

    const suppliedBuffer = Buffer.from(suppliedKey);
    const expectedBuffer = Buffer.from(expectedKey);
    const isValid = suppliedBuffer.length === expectedBuffer.length
        && timingSafeEqual(suppliedBuffer, expectedBuffer);

    if (!isValid) {
        return res.status(401).json({ error: "A valid admin API key is required." });
    }

    next();
}

function normalizeIndianPhone(value) {
    let digits = value.trim().replace(/[\s-]/g, "");
    if (digits.startsWith("+91")) {
        digits = digits.slice(3);
    }
    digits = digits.replace(/^0/, "");

    if (!/^[6-9]\d{9}$/.test(digits) || /^(\d)\1{9}$/.test(digits)) {
        return "";
    }

    return `+91${digits}`;
}

function validateInquiry(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return { error: "A valid inquiry object is required." };
    }

    const fields = ["name", "phone", "service", "message", "email", "location"];
    if (fields.some((field) => body[field] !== undefined && typeof body[field] !== "string")) {
        return { error: "Inquiry fields must be text." };
    }

    const inquiry = {
        name: (body.name || "").trim(),
        phone: normalizeIndianPhone(body.phone || ""),
        email: (body.email || "").trim(),
        service: (body.service || "").trim(),
        location: (body.location || "").trim(),
        message: (body.message || "").trim()
    };
    const rawMessageLength = (body.message || "").length;

    if (inquiry.name.length < 2 || inquiry.name.length > 60 || !/^[A-Za-z\s]+$/.test(inquiry.name)) {
        return { error: "Name must contain 2 to 60 letters and spaces only." };
    }
    if (!inquiry.phone) {
        return { error: "Enter a valid Indian phone number." };
    }
    if (inquiry.email && (inquiry.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(inquiry.email))) {
        return { error: "Enter a valid email address." };
    }
    if (!allowedServices.has(inquiry.service)) {
        return { error: "Choose one of the listed services." };
    }
    if (inquiry.location.length < 3 || inquiry.location.length > 120) {
        return { error: "Location must be between 3 and 120 characters." };
    }
    if (rawMessageLength > 500) {
        return { error: "Message must be 500 characters or fewer." };
    }

    return { inquiry };
}

app.post("/api/inquiries", async (req, res) => {
    const validation = validateInquiry(req.body);
    if (validation.error) {
        return res.status(400).json({ error: validation.error });
    }

    try {
        const { inquiry } = validation;
        const [result] = await getDatabasePool().execute(
            `INSERT INTO inquiries (name, phone, email, service, location, message)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
                inquiry.name,
                inquiry.phone,
                inquiry.email || null,
                inquiry.service,
                inquiry.location || null,
                inquiry.message
            ]
        );

        res.status(201).json({ message: "Inquiry received.", id: result.insertId });
    } catch (error) {
        console.error("Could not save inquiry:", error);
        res.status(503).json({ error: "Inquiry service is temporarily unavailable. Please try again later." });
    }
});

app.get("/api/inquiries", requireAdmin, async (req, res) => {
    try {
        const [inquiries] = await getDatabasePool().execute(
            `SELECT id, name, phone, email, service, location, message, status, created_at
             FROM inquiries
             ORDER BY created_at DESC, id DESC`
        );

        res.json({ inquiries });
    } catch (error) {
        console.error("Could not retrieve inquiries:", error);
        res.status(503).json({ error: "Inquiry service is temporarily unavailable." });
    }
});

app.patch("/api/inquiries/:id", requireAdmin, async (req, res) => {
    const id = Number(req.params.id);
    const status = req.body && typeof req.body.status === "string" ? req.body.status : "";

    if (!Number.isSafeInteger(id) || id < 1) {
        return res.status(400).json({ error: "Inquiry ID must be a positive integer." });
    }
    if (!allowedStatuses.has(status)) {
        return res.status(400).json({ error: "Status must be Pending, Contacted, or Completed." });
    }

    try {
        const [result] = await getDatabasePool().execute(
            "UPDATE inquiries SET status = ? WHERE id = ?",
            [status, id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ error: "Inquiry was not found." });
        }

        res.json({ id, status });
    } catch (error) {
        console.error("Could not update inquiry:", error);
        res.status(503).json({ error: "Inquiry service is temporarily unavailable." });
    }
});

app.use("/api", (req, res) => {
    res.status(404).json({ error: "API endpoint was not found." });
});

app.use(express.static(path.join(__dirname, "public")));

app.use((error, req, res, next) => {
    if (res.headersSent) {
        return next(error);
    }

    console.error("Request error:", error);
    if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
        return res.status(400).json({ error: "Request body must contain valid JSON." });
    }

    res.status(500).json({ error: "An unexpected server error occurred." });
});

if (require.main === module) {
    try {
        const port = requireConfiguration();
        getDatabasePool();
        app.listen(port, () => {
            console.log(`Jitendra Interior is running at http://localhost:${port}`);
        });
    } catch (error) {
        console.error(`Server could not start: ${error.message}`);
        process.exitCode = 1;
    }
}

module.exports = { app, validateInquiry };
