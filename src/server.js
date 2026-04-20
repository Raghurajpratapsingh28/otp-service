require("dotenv").config();

const express = require("express");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const nodemailer = require("nodemailer");

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "16kb" }));

const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        return cb(null, true);
      }
      return cb(new Error("Not allowed by CORS"));
    },
    methods: ["POST", "GET"],
  })
);

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: Number(process.env.SMTP_PORT) === 465,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

transporter.verify((err) => {
  if (err) {
    console.error("SMTP connection failed:", err.message);
  } else {
    console.log("SMTP ready");
  }
});

function requireApiKey(req, res, next) {
  const expected = process.env.API_KEY;
  if (!expected) {
    return res.status(500).json({ error: "Server misconfigured: API_KEY missing" });
  }
  const provided = req.header("x-api-key");
  if (provided !== expected) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  next();
}

const sendOtpLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests, try again shortly." },
});

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.post("/send-otp", sendOtpLimiter, requireApiKey, async (req, res) => {
  const { email, otp } = req.body || {};

  if (!email || typeof email !== "string") {
    return res.status(400).json({ error: "Email is required" });
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return res.status(400).json({ error: "Invalid email format" });
  }
  if (!otp || !/^\d{6}$/.test(String(otp))) {
    return res.status(400).json({ error: "Valid 6-digit OTP is required" });
  }

  try {
    await transporter.sendMail({
      from: process.env.SMTP_FROM || `"Sidestuff" <${process.env.SMTP_USER}>`,
      to: email,
      subject: "Your Sidestuff Verification Code",
      html: `
        <div style="font-family: 'Helvetica Neue', Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 40px 24px; background: #fafafa; border-radius: 12px;">
          <div style="text-align: center; margin-bottom: 32px;">
            <h1 style="color: #102c26; font-size: 28px; margin: 0;">Sidestuff</h1>
          </div>
          <div style="background: white; border-radius: 8px; padding: 32px; border: 1px solid #e5e5e5;">
            <h2 style="color: #102c26; font-size: 20px; margin: 0 0 12px;">Verify your email</h2>
            <p style="color: #666; font-size: 15px; line-height: 1.5; margin: 0 0 24px;">
              Enter this code in the waitlist form to verify your email address:
            </p>
            <div style="background: #102c26; color: white; text-align: center; padding: 16px; border-radius: 8px; font-size: 32px; letter-spacing: 8px; font-weight: bold;">
              ${otp}
            </div>
            <p style="color: #999; font-size: 13px; margin: 20px 0 0; text-align: center;">
              This code expires in 5 minutes.
            </p>
          </div>
          <p style="color: #999; font-size: 12px; text-align: center; margin-top: 24px;">
            If you didn't request this code, you can safely ignore this email.
          </p>
        </div>
      `,
    });

    return res.json({ success: true, message: "OTP sent" });
  } catch (error) {
    console.error("Send OTP error:", error);
    return res.status(502).json({ error: "Failed to send OTP email" });
  }
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

const port = Number(process.env.PORT) || 4000;
app.listen(port, () => {
  console.log(`OTP service listening on :${port}`);
});
